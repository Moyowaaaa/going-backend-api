import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { decodeEncodedImage } from './encoded-image.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

describe('decodeEncodedImage', () => {
  it('reads a base64 JPEG and trusts the bytes for the type', () => {
    const image = decodeEncodedImage(JPEG.toString('base64'));

    expect(image.mimetype).toBe('image/jpeg');
    expect(image.buffer.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(image.size).toBe(JPEG.length);
  });

  it('strips a data-url prefix', () => {
    const image = decodeEncodedImage(
      `data:image/png;base64,${JPEG.toString('base64')}`,
    );

    expect(image.mimetype).toBe('image/jpeg');
  });

  it('rejects a payload that is not an image', () => {
    expect(() => decodeEncodedImage(Buffer.from('hello').toString('base64'))).toThrow(
      BadRequestException,
    );
  });
});
