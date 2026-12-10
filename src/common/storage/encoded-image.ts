import { BadRequestException } from '@nestjs/common';
import {
  MAX_IMAGE_BYTES,
  type UploadedImage,
} from './image-storage.service.js';

/**
 * Turns a base64 image (optionally a data URL) into the same shape a multipart
 * upload produces. The MIME type comes from the file bytes, not the client.
 */
export function decodeEncodedImage(data: string): UploadedImage {
  const payload = data.replace(/^data:[^,]*,/, '').replace(/\s/g, '');
  const buffer = Buffer.from(payload, 'base64');

  if (buffer.length === 0 || !payload) {
    throw new BadRequestException(
      'That image could not be read. Choose a JPEG or PNG.',
    );
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new BadRequestException(
      'That image is larger than 5 MB. Choose a smaller photo.',
    );
  }

  const mimetype = sniffImageType(buffer);

  if (!mimetype) {
    throw new BadRequestException(
      'The image must be a JPEG, PNG or WebP file',
    );
  }

  return { buffer, mimetype, size: buffer.length };
}

function sniffImageType(buffer: Buffer): string | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}
