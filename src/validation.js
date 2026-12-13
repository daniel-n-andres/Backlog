import { ValidationError } from './errors.js';

export const MAX_TITLE_LENGTH = 200;
export const MAX_TEXT_LENGTH = 2000;
export const MAX_DETAILS_LENGTH = 10_000;

/** A trimmed string of at most `max` characters; may be empty. */
export function text(value, label, max = MAX_TEXT_LENGTH) {
  if (typeof value !== 'string') throw new ValidationError(`${label} must be a string`);
  return value.trim().slice(0, max);
}

export function boolean(value, label) {
  if (typeof value !== 'boolean') throw new ValidationError(`${label} must be true or false`);
  return value;
}

/** Like `text`, but an empty result is refused. */
export function requiredText(value, label) {
  const result = text(value, label);
  if (!result) throw new ValidationError(`${label} is required`);
  return result;
}
