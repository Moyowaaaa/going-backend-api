import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { MulterError } from 'multer';

/**
 * Multer aborts an oversize upload by killing the request. The phone then
 * reports that it could not reach the API. Answer with the size limit instead.
 */
@Catch(MulterError)
export class ImageUploadFilter implements ExceptionFilter {
  catch(exception: MulterError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const tooBig = exception.code === 'LIMIT_FILE_SIZE';

    response.status(tooBig ? HttpStatus.PAYLOAD_TOO_LARGE : HttpStatus.BAD_REQUEST).json({
      statusCode: tooBig ? HttpStatus.PAYLOAD_TOO_LARGE : HttpStatus.BAD_REQUEST,
      message: tooBig
        ? 'That image is larger than 5 MB. Choose a smaller photo.'
        : 'The image upload could not be read. Try a JPEG or PNG.',
    });
  }
}
