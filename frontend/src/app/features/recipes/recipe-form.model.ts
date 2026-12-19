import { AbstractControl, FormArray, FormControl, FormGroup, ValidatorFn } from '@angular/forms';
import { clean, displayNameError } from '../../shared/display-name';
import { Detail, difficulties, foods, Line, RecipeInput, units } from './recipes.service';

export function positive(value: string) {
  return /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647;
}
const integer: ValidatorFn = c => positive(String(c.value)) ? null : { message: 'יש להזין מספר שלם חיובי עד 2147483647.' };
const text = (value: string) => value.replace(/\r\n?/g, '\n').trim();
function multiline(max: number): ValidatorFn {
  return c => {
    const raw: string = c.value;
    const value = text(raw);
    return !/[\p{Cc}\p{Cs}]/u.test(raw.replace(/[\r\n]/g, '')) && value && Array.from(value).length <= max
      ? null : { message: 'יש להזין טקסט תקין באורך של עד ' + max + ' תווים.' };
  };
}
function choice<T extends Record<string, string>>(options: T, value?: keyof T) {
  return new FormControl<keyof T | null>(value ?? null, c =>
    Object.hasOwn(options, c.value) ? null : { message: 'יש לבחור אפשרות.' });
}
const amount: ValidatorFn = c => /^(?:0|[1-9]\d{0,7})(?:\.\d{1,4})?$/.test(c.value) && /[1-9]/.test(c.value)
  ? null : { message: 'יש להזין כמות חיובית עד 99999999.9999 עם עד ארבע ספרות אחרי הנקודה, למשל 1.5.' };
export function syncUnit(row: ReturnType<typeof ingredient>) {
  const { unit, quantity } = row.controls;
  if (unit.value === 'AsNeeded' || unit.value === 'ToTaste') {
    quantity.reset({ value: null, disabled: true });
  } else if (quantity.disabled) quantity.enable();
}
export function ingredient(line?: Line) {
  const row = new FormGroup({
    name: new FormControl(line?.name ?? '', { nonNullable: true, validators: c => displayNameError(c.value, 120, 'שם המרכיב') }),
    quantity: new FormControl<string | null>(line?.quantity ?? null, amount),
    unit: choice(units, line?.unit),
  });
  syncUnit(row);
  return row;
}
export function step(item?: { instruction: string }) {
  return new FormGroup({
    instruction: new FormControl(item?.instruction ?? '', { nonNullable: true, validators: multiline(3000) }),
  });
}
export const maxRows = 100;
const count: ValidatorFn = c => c.value.length >= 1 && c.value.length <= maxRows ? null : { message: 'נדרשות 1 עד 100 שורות.' };
export function editor(recipe?: Detail, category?: number) {
  return new FormGroup({
    name: new FormControl(recipe?.name ?? '', { nonNullable: true, validators: c => displayNameError(c.value, 150, 'שם המתכון') }),
    description: new FormControl(recipe?.description ?? '', { nonNullable: true, validators: multiline(1000) }),
    categoryId: new FormControl<number | null>(recipe?.category.id ?? category ?? null,
      c => positive(String(c.value)) ? null : { message: 'יש לבחור קטגוריה.' }),
    preparationTime: new FormControl(recipe?.preparationTime.toString() ?? '', { nonNullable: true, validators: integer }),
    servings: new FormControl(recipe?.servings.toString() ?? '', { nonNullable: true, validators: integer }),
    difficulty: choice(difficulties, recipe?.difficulty),
    foodType: choice(foods, recipe?.foodType),
    ingredients: new FormArray(recipe?.ingredients.map(ingredient) ?? [ingredient()], count),
    steps: new FormArray(recipe?.steps.map(step) ?? [step()], count),
  });
}

// Build from editable controls only. Disabled special-unit amounts must still be sent.
export function payload(form: ReturnType<typeof editor>): RecipeInput {
  const v = form.getRawValue();
  return {
    ...v, name: clean(v.name), description: text(v.description), categoryId: v.categoryId!,
    preparationTime: Number(v.preparationTime), servings: Number(v.servings),
    difficulty: v.difficulty!, foodType: v.foodType!,
    ingredients: v.ingredients.map(i => ({ ...i, name: clean(i.name), unit: i.unit! })),
    steps: v.steps.map(s => ({ instruction: text(s.instruction) })),
  };
}

export function fieldErrors(form: ReturnType<typeof editor>, issues: unknown) {
  if (!Array.isArray(issues)) return;
  for (const issue of issues.slice(0, 20)) {
    const path = issue?.path;
    if (!Array.isArray(path) || !path.length || path.length > 3) continue;
    const [field, index, sub] = path;
    if (typeof field !== 'string' || !Object.hasOwn(form.controls, field)) continue;
    let target: AbstractControl = form.get([field])!;
    if (path.length > 1) {
      if (!(target instanceof FormArray) || !Number.isInteger(index) || index < 0 || index >= target.length) continue;
      const row = target.at(index);
      if (!(row instanceof FormGroup)) continue;
      if (path.length === 3 && (typeof sub !== 'string' || !Object.hasOwn(row.controls, sub))) continue;
      target = path.length === 3 ? row.controls[sub] : row;
    }
    const key = path.at(-1);
    if (issue.code !== 'unexpected_fields' && issue.code !== (typeof key === 'string' ? 'invalid_' + key : 'invalid_input')) continue;
    target.setErrors({ ...target.errors, message: 'יש לבדוק ולתקן את הנתונים המסומנים.' });
    target.markAsTouched();
  }
}
