import { ArgumentMetadata, BadRequestException } from '@nestjs/common';
import { RegisterDto } from '../../auth/dto/register.dto';
import { createValidationPipe } from './validation.pipe';

const meta: ArgumentMetadata = { type: 'body', metatype: RegisterDto, data: '' };

async function detailsOf(body: Record<string, unknown>) {
  try {
    await createValidationPipe().transform(body, meta);
  } catch (error) {
    return ((error as BadRequestException).getResponse() as { details: { field: string; message: string }[] }).details;
  }
  throw new Error('expected a 400');
}

describe('createValidationPipe (N3)', () => {
  const valid = { name: 'Ali', email: 'ali@example.com', password: 'Passw0rdOK', acceptTerms: true };

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['blank', '   '],
  ])('gives one clear message for a %s name', async (_label, name) => {
    const details = await detailsOf({ ...valid, name });
    expect(details.filter((d) => d.field === 'name')).toEqual([{ field: 'name', message: expect.any(String) }]);
  });

  it('still reports every field that is wrong, one entry each', async () => {
    const details = await detailsOf({ acceptTerms: true });
    expect(details.map((d) => d.field).sort()).toEqual(['email', 'name', 'password']);
  });
});
