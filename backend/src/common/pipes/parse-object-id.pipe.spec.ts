import { BadRequestException } from '@nestjs/common';
import { ParseObjectIdPipe } from './parse-object-id.pipe';

describe('ParseObjectIdPipe (m1)', () => {
  const pipe = new ParseObjectIdPipe();
  const meta = (data?: string) => ({ type: 'param' as const, data });

  it('passes a 24-character hexadecimal id through unchanged', () => {
    expect(pipe.transform('674a1b2c3d4e5f6a7b8c9d0e', meta('id'))).toBe('674a1b2c3d4e5f6a7b8c9d0e');
    expect(pipe.transform('674A1B2C3D4E5F6A7B8C9D0E', meta('id'))).toBe('674A1B2C3D4E5F6A7B8C9D0E');
  });

  it.each(['abc', '123', 'zzzzzzzzzzzzzzzzzzzzzzzz', '674a1b2c3d4e5f6a7b8c9d0e0', ''])('answers 400 naming the param for %p', (value) => {
    try {
      pipe.transform(value, meta('roomId'));
      throw new Error('expected a 400');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: 'Validation failed',
        details: [{ field: 'roomId', message: 'roomId must be a valid id (24 hexadecimal characters)' }],
      });
    }
  });
});
