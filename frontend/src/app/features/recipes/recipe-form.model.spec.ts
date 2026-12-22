import { expect, it } from 'vitest';
import { editor, fieldErrors, ingredient, payload, step, syncUnit } from './recipe-form.model';
import { positive } from './positive';
import { units } from './recipes.service';

it.each(Object.keys(units) as (keyof typeof units)[])('serializes %s exactly', unit => {
  const form = editor();
  const row = form.controls.ingredients.at(0);
  row.setValue({ name: '  קמח  לבן ', quantity: '1.5000', unit });
  syncUnit(row);
  const special = ['ToTaste','AsNeeded'].includes(unit);
  expect(payload(form).ingredients).toEqual([{ name:'קמח לבן', quantity: special ? null : '1.5000', unit }]);
  expect(row.controls.quantity.disabled).toBe(special);
  if (special) {
    row.controls.unit.setValue('Pinch');
    syncUnit(row);
    expect(row.invalid).toBe(true);
  }
});

it.each(['0','0.0000','0.00001','1.00001','-1','+1','01','1e3','.5','100000000','1,5','NaN'])('rejects %s', quantity => {
  expect(ingredient({name:'a', unit:'Cup',quantity}).invalid).toBe(true);
});
it.each(['0.0001','99999999.9999','1.5000'])('preserves %s', quantity => {
  const row = ingredient({name:'a',unit:'Pinch',quantity});
  expect(row.valid).toBe(true);
  expect(row.value.quantity).toBe(quantity);
});
it('accepts only positive canonical Int32 values', () => {
  expect(['0','01','-2','2.3','2147483648','1e3','2147483647'].map(positive)).toEqual([false,false,false,false,false,false,true]);
});
it('counts code points after normalization and rejects controls', () => {
  const fields = editor().controls;
  for (const [field, max] of [[fields.name,150],[fields.description,1000],[fields.ingredients.at(0).controls.name,120],
    [fields.steps.at(0).controls.instruction,3000]] as const) {
    field.setValue(' '+ '🍋'.repeat(max)+' ');
    expect(field.valid).toBe(true);
    for (const invalid of ['🍋'.repeat(max+1), 'a\t', 'a\ud800', '   ']) {
      field.setValue(invalid);
      expect(field.invalid).toBe(true);
    }
  }
});
it('normalizes line endings without flattening instructions', () => {
  const form = editor();
  form.controls.steps.at(0).controls.instruction.setValue(' a\r\nb\rc ');
  expect(payload(form).steps).toEqual([{instruction:'a\nb\nc'}]);
});
it('bounds issues and ignores unknown keys, codes and out-of-bounds indexes', () => {
  const form = editor();
  fieldErrors(form, [
    {path:['ingredients',0,'quantity'],code:'invalid_quantity'},
    {path:['steps',0,'instruction'],code:'invalid_instruction'},
    {path:['name'],code:'private content'}, {path:['__proto__'],code:'unexpected_fields'},
    {path:['ingredients',-1,'name'],code:'invalid_name'}, ...Array(15).fill(null),
    {path:['name'],code:'invalid_name'},
  ]);
  expect(form.controls.name.touched).toBe(false);
  expect(form.get(['ingredients',0,'quantity'])?.touched).toBe(true);
  expect(form.get(['steps',0,'instruction'])?.touched).toBe(true);
});
it('fits the largest literal Unicode payload under 2 MiB and limits both arrays', () => {
  const form = editor(undefined, 1);
  const c = form.controls;
  const full = (n:number) => '🍋'.repeat(n);
  c.ingredients.clear();
  c.steps.clear();
  for (let i=0;i<100;i++) {
    c.ingredients.push(ingredient({ name:full(120), quantity:'99999999.9999',unit:'Milliliter' }));
    c.steps.push(step({instruction:full(3000)}));
  }
  form.patchValue({name:full(150),description:full(1000),difficulty:'Medium',foodType:'Pareve',servings:'2147483647',preparationTime:'2147483647'});
  expect(form.valid).toBe(true);
  expect(new TextEncoder().encode(JSON.stringify(payload(form))).length).toBeLessThan(2*1024*1024);
  c.steps.push(step({instruction:'a'}));
  c.ingredients.push(ingredient({name:'a',quantity:null,unit:'AsNeeded'}));
  expect(c.steps.errors && c.ingredients.errors).toBeTruthy();
});
