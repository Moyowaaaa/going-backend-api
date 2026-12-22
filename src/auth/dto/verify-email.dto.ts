import { IsString, MinLength } from 'class-validator';

export class VerifyEmailDto {
  /**
   * One-time token from the verification email.
   */
  @IsString()
  @MinLength(16)
  token: string;
}
