import { IsString, MaxLength } from 'class-validator';

/** One photo as base64. The phone cannot attach the picker file as multipart. */
export class EncodedImageDto {
  /**
   * Base64 image bytes, with or without a data-url prefix.
   * A 5 MB file is about 7 million characters once encoded.
   */
  @IsString()
  @MaxLength(8_000_000)
  data: string;
}
