import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Both fields are optional; whatever is sent replaces the stored value. The
 * email is intentionally not editable here — changing it needs a verification
 * flow, and the access token carries it as a claim.
 */
export class UpdateProfileDto {
  /**
   * Given name.
   * @example Ada
   */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  firstName?: string;

  /**
   * Family name.
   * @example Lovelace
   */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  lastName?: string;
}
