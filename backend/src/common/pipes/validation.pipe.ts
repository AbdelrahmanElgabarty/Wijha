import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';
import { ErrorDetailDto } from '../filters/error-response.dto';

/**
 * Presence and type rules, most basic first. When one of them fails, the value is missing or of the wrong kind, so the
 * other rules of that field (length, format, ...) say nothing useful: only this one message is reported (N3).
 */
const PRESENCE_AND_TYPE_RULES = ['isDefined', 'isNotEmpty', 'isString', 'isInt', 'isNumber', 'isBoolean', 'isArray', 'isObject'];

/**
 * The messages of one field: the single presence/type message when one failed; for a missing value with several other
 * rules, one "should not be empty"; otherwise every rule that failed.
 */
function messagesOf(field: string, error: ValidationError): string[] {
  const constraints = error.constraints ?? {};
  const all = Object.values(constraints);
  if (all.length === 0) return [];
  const basic = PRESENCE_AND_TYPE_RULES.find((rule) => rule in constraints);
  if (basic) return [constraints[basic]];
  // A missing value with several rules (a missing email is not "too long"): one plain message. One rule keeps its own.
  if ((error.value === undefined || error.value === null) && all.length > 1) return [`${field.split('.').pop()} should not be empty`];
  return all;
}

/** Flatten nested class-validator errors into `[{ field: 'passengers.0.name', message: '...' }]`. */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): ErrorDetailDto[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = messagesOf(field, error).map((message) => ({ field, message }));
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}

/** The global ValidationPipe from docs/contracts.md section 3, reporting errors in the contract shape. */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) =>
      new BadRequestException({ message: 'Validation failed', details: flattenValidationErrors(errors) }),
  });
}
