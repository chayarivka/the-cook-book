import { expect, it } from 'vitest';
import { validEmail, validName, validPassword } from './auth.validators';

it('validates trimmed names and emails with server limits', () => {
  expect(validName(' א '.trim().repeat(100))).toBe(true);
  for (const name of ['  ', 'א'.repeat(101), 'a\tb', '\ud800']) expect(validName(name)).toBe(false);
  expect(validEmail('  A+B@example.test ')).toBe(true);
  for (const email of ['x@y', '.x@y.co', 'a..b@y.co', 'a'.repeat(250) + '@y.co']) {
    expect(validEmail(email)).toBe(false);
  }
});

it('counts code points and UTF-8 bytes without trimming', () => {
  expect(validPassword('🙂'.repeat(14))).toBe(false);
  expect(validPassword('🙂'.repeat(15))).toBe(true);
  expect(validPassword('א'.repeat(36))).toBe(true);
  expect(validPassword('א'.repeat(36) + 'a')).toBe(false);
  expect(validPassword(' ' + 'a'.repeat(14))).toBe(true);
  for (const suffix of [' ', 'x\0', 'x\ud800']) expect(validPassword(' '.repeat(15) + suffix)).toBe(false);
});
