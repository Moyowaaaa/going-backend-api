import { IsEmail } from 'class-validator';

export class ForgotPasswordDto {
  /**
   * Email address of the account to recover.
   * @example ada@going.example
   */
  @IsEmail()
  email: string;
}
