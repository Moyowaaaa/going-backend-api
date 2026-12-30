import { IsString, MaxLength, MinLength } from 'class-validator';

export class ResetPasswordDto {
  /**
   * One-time token from the reset email.
   */
  @IsString()
  @MinLength(16)
  token: string;

  /**
   * New password. 8 to 72 characters.
   * @example correct-horse-battery
   */
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}
