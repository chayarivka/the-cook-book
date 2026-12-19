export function clean(value: string) {
  return value.trim().replace(/\s+/gu, ' ');
}

export function displayNameError(raw: string, max: number, label: string) {
  if (/[\p{Cc}\p{Cs}]/u.test(raw)) return { message: label + ' מכיל תווים לא תקינים.' };
  const value = clean(raw);
  if (!value) return { message: 'יש להזין ' + label + '.' };
  return Array.from(value).length > max ? { message: label + ' יכול להכיל עד ' + max + ' תווים.' } : null;
}
