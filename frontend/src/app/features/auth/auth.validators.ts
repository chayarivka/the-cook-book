import type { ValidatorFn } from '@angular/forms';

export function check(valid: (value: string) => boolean): ValidatorFn {
  return control => valid(control.value) ? null : { invalid: true };
}

// Match the server's Zod email pattern, including its ASCII and domain rules.
const address = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;

export function validEmail(value: string) {
  const email = value.trim();
  return email.length <= 254 && address.test(email);
}

export function validName(value: string) {
  const name = value.trim();
  return name.length > 0 && name.length <= 100 && !/[\p{Cc}\p{Cs}]/u.test(name);
}

export function passwordSize(value: string) {
  return { points: Array.from(value).length, bytes: new TextEncoder().encode(value).length };
}

export function validPassword(value: string) {
  const { points, bytes } = passwordSize(value);
  return !/[\0\p{Cs}]/u.test(value) && /\S/u.test(value) &&
    points >= 15 && bytes <= 72;
}
