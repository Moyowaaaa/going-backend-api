import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Mailer } from '@nestjs/mail';
import { AuthTokenType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { hashPassword, verifyPassword } from './utils/password-util.js';
import { LoginDto } from './dto/login.dto.js';
import { signToken } from './utils/jwt.util.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_TTL_MS,
} from './utils/refresh-token.util.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { appLink, escapeHtml } from '../mail/mail.transport.js';

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  isEmailVerified: true,
} as const;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: Mailer,
  ) {}

  //Register user
  async register(registerDto: RegisterDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: {
        email: registerDto.email,
      },
    });

    if (existingUser)
      throw new ConflictException(
        'Email already in use, please try something else',
      );

    const password = await hashPassword(registerDto.password);

    const user = await this.prisma.user.create({
      data: {
        email: registerDto.email,
        passwordHash: password,
        firstName: registerDto.firstName,
        lastName: registerDto.lastName,
      },
      select: {
        ...PUBLIC_USER_SELECT,
        createdAt: true,
      },
    });

    await this.sendVerificationEmail(user.id, user.email, user.firstName);

    return user;
  }

  //Login user
  async login(loginDto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: {
        email: loginDto.email,
      },
    });

    if (!user)
      throw new UnauthorizedException(
        "User doesn't exist, please check details and try again",
      );
    const isPasswordValid = await verifyPassword(
      loginDto.password,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const refreshToken = await this.createRefreshToken(user.id);

    return {
      message: 'Login successful',
      ...this.issueAccessToken(user.id, user.email),
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        isEmailVerified: user.isEmailVerified,
      },
    };
  }

  /**
   * Updates the editable part of the signed-in user's profile. Omitted fields
   * keep their stored value, so a client can send only what changed.
   */
  async updateProfile(userId: string, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
      },
      select: PUBLIC_USER_SELECT,
    });
  }

  /**
   * Exchange a refresh token for a new access token.
   * The presented token is revoked and a replacement is issued (rotation).
   * Presenting an already-revoked token means it was copied: every live
   * session of that user is revoked before the request is rejected.
   */
  async refresh(dto: RefreshDto) {
    const tokenHash = hashRefreshToken(dto.refreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!existing) throw new UnauthorizedException('Invalid refresh token');

    if (existing.revokedAt) {
      await this.revokeAllRefreshTokens(existing.userId);
      this.logger.warn(
        `Refresh token reuse detected for user ${existing.userId}; all sessions revoked`,
      );
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: existing.userId },
      select: PUBLIC_USER_SELECT,
    });
    if (!user) throw new UnauthorizedException('Invalid refresh token');

    const newToken = generateRefreshToken();

    const rotated = await this.prisma.$transaction(async (tx) => {
      // Claim the token: only one concurrent refresh may win.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (claimed.count === 0) return false;

      const replacement = await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: hashRefreshToken(newToken),
          expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
        },
        select: { id: true },
      });

      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedById: replacement.id },
      });

      return true;
    });

    if (!rotated) throw new UnauthorizedException('Invalid refresh token');

    return {
      ...this.issueAccessToken(user.id, user.email),
      refreshToken: newToken,
      user,
    };
  }

  /**
   * Revoke one session. With no refresh token, every session of the caller
   * is revoked instead.
   */
  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: {
          userId,
          tokenHash: hashRefreshToken(refreshToken),
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      return { message: 'Logged out' };
    }

    await this.revokeAllRefreshTokens(userId);
    return { message: 'Logged out of all sessions' };
  }

  /** Revoke every live session of the caller. */
  async logoutAll(userId: string) {
    await this.revokeAllRefreshTokens(userId);
    return { message: 'Logged out of all sessions' };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, firstName: true },
    });

    if (user) {
      const token = await this.issueAuthToken(
        user.id,
        AuthTokenType.PASSWORD_RESET,
        PASSWORD_RESET_TTL_MS,
      );
      await this.sendMail({
        to: user.email,
        subject: 'Reset your Going password',
        heading: `Hi ${user.firstName},`,
        body: 'Use this link to choose a new password. It expires in 1 hour.',
        actionUrl: appLink('reset-password', token),
        token,
      });
    }

    return {
      message:
        'If that email is registered, we sent a reset link.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const record = await this.consumeAuthToken(
      dto.token,
      AuthTokenType.PASSWORD_RESET,
    );
    const passwordHash = await hashPassword(dto.password);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { message: 'Password updated. Sign in with your new password.' };
  }

  async verifyEmail(dto: VerifyEmailDto) {
    const record = await this.consumeAuthToken(
      dto.token,
      AuthTokenType.EMAIL_VERIFY,
    );

    const user = await this.prisma.user.update({
      where: { id: record.userId },
      data: { isEmailVerified: true },
      select: PUBLIC_USER_SELECT,
    });

    return { message: 'Email verified.', user };
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, firstName: true, isEmailVerified: true },
    });

    if (!user) throw new UnauthorizedException('Invalid session');

    if (user.isEmailVerified) {
      return { message: 'Email already verified.' };
    }

    await this.sendVerificationEmail(user.id, user.email, user.firstName);
    return { message: 'Verification email sent.' };
  }

  /**
   * Delete expired tokens and revoked tokens older than the refresh lifetime,
   * so the table stays bounded.
   */
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async cleanupRefreshTokens() {
    const now = new Date();
    const revokedCutoff = new Date(now.getTime() - REFRESH_TOKEN_TTL_MS);

    await this.prisma.refreshToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { revokedAt: { lt: revokedCutoff } },
        ],
      },
    });

    await this.prisma.authToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }],
      },
    });
  }

  private async sendVerificationEmail(
    userId: string,
    email: string,
    firstName: string,
  ) {
    const token = await this.issueAuthToken(
      userId,
      AuthTokenType.EMAIL_VERIFY,
      EMAIL_VERIFY_TTL_MS,
    );
    await this.sendMail({
      to: email,
      subject: 'Verify your Going email',
      heading: `Hi ${firstName},`,
      body: 'Confirm this email so we can reach you about tickets and orders. The link expires in 24 hours.',
      actionUrl: appLink('verify-email', token),
      token,
    });
  }

  private async issueAuthToken(
    userId: string,
    type: AuthTokenType,
    ttlMs: number,
  ) {
    const token = generateRefreshToken();

    await this.prisma.authToken.updateMany({
      where: { userId, type, usedAt: null },
      data: { usedAt: new Date() },
    });

    await this.prisma.authToken.create({
      data: {
        userId,
        type,
        tokenHash: hashRefreshToken(token),
        expiresAt: new Date(Date.now() + ttlMs),
      },
    });

    return token;
  }

  private async consumeAuthToken(token: string, type: AuthTokenType) {
    const record = await this.prisma.authToken.findUnique({
      where: { tokenHash: hashRefreshToken(token) },
    });

    if (
      !record ||
      record.type !== type ||
      record.usedAt ||
      record.expiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException('This link is invalid or has expired.');
    }

    const claimed = await this.prisma.authToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    if (claimed.count === 0) {
      throw new BadRequestException('This link is invalid or has expired.');
    }

    return record;
  }

  private async sendMail(input: {
    to: string;
    subject: string;
    heading: string;
    body: string;
    actionUrl: string;
    token: string;
  }) {
    try {
      await this.mailer.send({
        to: input.to,
        subject: input.subject,
        html: `<p>${escapeHtml(input.heading)}</p><p>${escapeHtml(input.body)}</p><p><a href="${escapeHtml(input.actionUrl)}">Open Going</a></p><p>Or paste this code: ${escapeHtml(input.token)}</p>`,
        text: `${input.heading}\n\n${input.body}\n\n${input.actionUrl}\n\nCode: ${input.token}`,
      });
    } catch (error) {
      this.logger.warn(`Mail delivery failed: ${String(error)}`);
    }
  }

  private issueAccessToken(userId: string, email: string) {
    return {
      accessToken: signToken({ sub: userId, email }),
      tokenType: 'Bearer',
      expiresIn: 900,
    };
  }

  private async createRefreshToken(userId: string): Promise<string> {
    const token = generateRefreshToken();

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashRefreshToken(token),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    });

    return token;
  }

  private async revokeAllRefreshTokens(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
