import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/**
 * m1: a path id that cannot be a MongoDB id is a 400 with a field-level detail, as Swagger documents, instead of
 * the "not found" a service would give after its own `isValid` check. Use it as `@Param('id', ParseObjectIdPipe)`.
 */
@Injectable()
export class ParseObjectIdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown, metadata: ArgumentMetadata): string {
    if (typeof value === 'string' && OBJECT_ID.test(value)) return value;
    const field = metadata.data ?? 'id';
    throw new BadRequestException({
      message: 'Validation failed',
      details: [{ field, message: `${field} must be a valid id (24 hexadecimal characters)` }],
    });
  }
}
