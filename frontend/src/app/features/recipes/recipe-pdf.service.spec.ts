import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RecipePdfService } from './recipe-pdf.service';
import type { Detail } from './recipes.service';

const output = vi.hoisted(() => vi.fn(() => new Blob()));
vi.mock('jspdf', () => ({
  jsPDF: class {
    addImage() {}
    addPage() {}
    output = output;
  },
}));

const recipe: Detail = {
  id: 1, name: 'מרק', description: 'טעים', category: { id: 1, name: 'מרקים' },
  servings: 2, preparationTime: 15, difficulty: 'Easy', foodType: 'Pareve',
  createdAt: '', updatedAt: '', hasImage: false, isFavorite: false,
  ingredients: [{ name: 'מלח', quantity: null, unit: 'ToTaste' }],
  steps: [{ instruction: 'לבשל' }],
};
const pages: string[][] = [];
const service = new RecipePdfService();
const create = vi.fn(() => 'blob:test');
const click = vi.fn();

beforeEach(() => {
  pages.length = 0;
  vi.clearAllMocks();
  vi.stubGlobal('URL', class extends URL {
    static override createObjectURL = create;
    static override revokeObjectURL = vi.fn();
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click);
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } });
  const context = {
    fillRect() {},
    measureText: () => ({ width: 100 }),
    fillText(text: string) {
      if (text === 'THE COOK BOOK') pages.push([]);
      pages.at(-1)!.push(text);
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done =>
    done(new Blob(['jpeg'], { type: 'image/jpeg' })));
});

afterEach(() => {
  Reflect.deleteProperty(document, 'fonts');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['serialization', 'URL creation'])('stops a stale download after %s', async phase => {
  let active = true;
  if (phase === 'serialization') output.mockImplementationOnce(() => { active = false; return new Blob(); });
  else create.mockImplementationOnce(() => { active = false; return 'blob:test'; });
  await expect(service.download(recipe, undefined, () => active)).rejects.toMatchObject({ name: 'AbortError' });
  expect(create).toHaveBeenCalledTimes(phase === 'serialization' ? 0 : 1);
  expect(click).not.toHaveBeenCalled();
});

it('keeps the preparation heading with its first line and repeats the step on each continuation', async () => {
  // Leave 136 pixels, enough for the title and line only if the gap is forgotten.
  const ingredients = Array(22).fill(recipe.ingredients[0]);
  const lines = Array.from({ length: 80 }, (_, i) => 'שורה' + String.fromCharCode(1000 + i));
  await service.download({ ...recipe, description: 'א\nב\nג', ingredients,
    steps: [{ instruction: lines.join('\n') }] }, undefined, () => true);
  expect(pages).toHaveLength(4);
  expect(pages[0]).not.toContain('אופן ההכנה');
  expect(pages[1].slice(2, 5)).toEqual(['אופן ההכנה', '1', lines[0]]);
  for (const page of pages.slice(2)) expect(page[2]).toBe('1');
  expect(pages.flat().filter(line => line.startsWith('שורה'))).toEqual(lines);
  expect(click).toHaveBeenCalledOnce();
});
