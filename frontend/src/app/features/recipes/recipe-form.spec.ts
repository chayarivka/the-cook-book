import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import { RecipeForm } from './recipe-form';
import { Detail } from './recipes.service';

const api = '/api/recipes';
const categories = [{id:2,name:'כללי',isDefault:true}];
const detail: Detail = {id:5,createdAt:'2026-01-01',updatedAt:'2026-01-01',name:'לחם',description:'טרי',category:categories[0],preparationTime:12,servings:2,
  difficulty:'Easy',foodType:'Pareve',isFavorite: false, hasImage:false,ingredients:[{name:'מלח',unit:'Pinch',quantity:'1'}],
  steps:[{instruction:'ערבוב'}]};
let http: HttpTestingController;
let auth: AuthService;
let harness: RouterTestingHarness;
let page: RecipeForm;
const edit = '/app/recipes/5/edit';
beforeEach(async () => {
  TestBed.configureTestingModule({providers:[...appConfig.providers,provideHttpClientTesting()]});
  http = TestBed.inject(HttpTestingController);
  auth = TestBed.inject(AuthService);
  const restoring = auth.restore();
  http.expectOne('/api/auth/me').flush({id:2,fullName:'A',email:'a'}, {headers:{'X-CSRF-Token':'abc'}});
  await restoring;
  harness = await RouterTestingHarness.create();
});
afterEach(() => { vi.restoreAllMocks(); http.verify(); });

async function open(create = false) {
  page = await harness.navigateByUrl(create ? '/app/recipes/new' : edit, RecipeForm);
  http.expectOne('/api/categories').flush(categories);
  if (!create) http.expectOne(api+'/5').flush(detail);
  harness.detectChanges();
  if (create) {
    page.form.patchValue({...detail,servings:'2',preparationTime:'12'}, {emitEvent:false});
    page.form.markAsDirty();
  }
}

it('does not fetch malformed IDs', async () => {
  page = await harness.navigateByUrl('/app/recipes/01/edit', RecipeForm);
  expect(page.ready()).toBe(false);
  http.verify();
});
it('preserves row identities, order and a minimum of one', async () => {
  await open();
  const rows = page.fields.steps;
  const first = rows.at(0);
  page.add('steps');
  page.move(0,1);
  expect(rows.at(1)).toBe(first);
  page.remove(rows,0,'steps');
  page.remove(rows,0,'steps');
  expect(rows.length).toBe(1);
  expect(rows.dirty).toBe(true);
});
it('sends one strict create and retries only the image even if navigation fails', async () => {
  await open(true);
  const nav = vi.spyOn(TestBed.inject(Router),'navigate').mockResolvedValue(false);
  page.image()!.change.set(new File(['a'],'file',{type:'image/png'}));
  const saving = page.save();
  await page.save();
  const post = http.expectOne({method:'POST',url:api});
  expect(post.request.body).toEqual({name:'לחם',description:'טרי',categoryId:2,servings:2,preparationTime:12,
    difficulty:'Easy',foodType:'Pareve',ingredients:detail.ingredients,steps:detail.steps});
  post.flush(detail,{status:201,statusText:'Created'});
  await vi.waitFor(() => http.expectOne(api+'/5/image').flush({}, {status:415,statusText:'Unsupported'}));
  await saving;
  expect(page.recovery()).toBe(true);
  expect(page.id()).toBe(5);
  const retry = page.save();
  http.expectOne({method:'PUT',url:api+'/5/image'}).flush(null,{status:204,statusText:'OK'});
  await retry;
  expect(nav).toHaveBeenCalledOnce();
  expect(page.existing()).toBe(5);
  await page.save();
  expect(page.id()).toBe(5);
  http.expectNone(api);
});
it('blocks another POST after an ambiguous creation', async () => {
  await open(true);
  const saving = page.save();
  http.expectOne(api).error(new ProgressEvent('error'));
  await saving;
  expect(page.uncertain()).toBe(true);
  await page.save();
  http.verify();
});
it('does not mutate the image when metadata is rejected', async () => {
  await open();
  page.fields.name.setValue('חדש');
  page.image()!.change.set(null);
  const saving = page.save();
  http.expectOne(api+'/5').flush({issues:[{path:['name'],code:'invalid_name'}]}, {status:400,statusText:'Invalid'});
  await saving;
  expect(page.fields.name.invalid).toBe(true);
  http.verify();
});
it('skips unchanged metadata for image removal', async () => {
  await open();
  page.image()!.change.set(null);
  const saving = page.save();
  http.expectOne({method:'DELETE',url:api+'/5/image'}).flush(null,{status:204,statusText:'OK'});
  await saving;
  expect(page.image()!.change()).toBeUndefined();
});
it('clears private values and prevents follow-up upload on expiration', async () => {
  await open(true);
  page.image()!.change.set(new File(['x'],'x'));
  const saving = page.save();
  http.expectOne(api).flush(detail);
  auth.expire('abc');
  harness.detectChanges();
  await saving;
  expect(page.id()).toBeNull();
  expect(page.fields.name.value).toBe('');
  http.verify();
});
it('protects dirty edits during ID changes and browser exit', async () => {
  await open();
  page.fields.name.setValue('שינוי');
  page.form.markAsDirty();
  const event = new Event('beforeunload',{cancelable:true});
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  const nav = TestBed.inject(Router).navigateByUrl('/app/recipes/9/edit');
  await vi.waitFor(() => expect(document.querySelector('#leave-note')).toBeTruthy());
  document.querySelector<HTMLButtonElement>('mat-dialog-container button')!.click();
  expect(await nav).toBe(false);
  expect(page.id()).toBe(5);
});

it('rejects excessive PNG dimensions before creating a preview URL', async () => {
  await open();
  const data = new DataView(new ArrayBuffer(24));
  data.setUint32(0,0x89504e47);
  data.setUint32(16,5001);
  data.setUint32(20,5000);
  const file = new File([], 'oversize.png',{type:'image/png'});
  Object.defineProperties(file, {size:{value:24}, arrayBuffer:{value:async () => data.buffer}});
  const image = page.image()!;
  await image.select({files:[file]} as unknown as HTMLInputElement);
  expect(image.error()).toContain('ממדי');
  expect(image.change()).toBeUndefined();
  expect(image.checking()).toBe(false);
});

it('keeps invalid files out of the upload path', async () => {
  await open();
  const image = page.image()!;
  for (const size of [0, 5242881]) {
    const file = new File([], 'bad.jpg',{type:'image/jpeg'});
    Object.defineProperty(file,'size',{value:size});
    await image.select({files:[file]} as unknown as HTMLInputElement);
    expect(image.error()).toContain('5 MiB');
    expect(image.change()).toBeUndefined();
  }
});

it('cancels open details on session change', async () => {
  page = await harness.navigateByUrl(edit, RecipeForm);
  const recipe = http.expectOne(api+'/5');
  const list = http.expectOne('/api/categories');
  auth.expire('abc');
  harness.detectChanges();
  expect(recipe.cancelled && list.cancelled).toBe(true);
  expect(harness.routeNativeElement?.textContent?.trim()).toBe('');
});

it('retains the image draft after a lost response without reissuing the mutation', async () => {
  await open();
  const file = new File(['a'],'draft',{type:'image/png'});
  page.image()!.change.set(file);
  const saving = page.save();
  http.expectOne(api+'/5/image').error(new ProgressEvent('error'));
  await saving;
  expect(page.recovery()).toBe(true);
  expect(page.image()!.change()).toBe(file);
  expect(page.error()).toContain('לא התקבל אישור');
  http.verify();
});

it('keeps metadata intact through a category conflict and refresh', async () => {
  await open();
  page.fields.name.setValue('טיוטה');
  const saving = page.save();
  http.expectOne(api+'/5').flush({}, {status:409,statusText:'Conflict'});
  await saving;
  page.refreshCategories();
  http.expectOne('/api/categories').flush([{...categories[0],id:9}]);
  expect(page.fields.name.value).toBe('טיוטה');
  expect(page.fields.categoryId.value).toBeNull();
});

it('does not abandon partial image recovery on route changes', async () => {
  await open(true);
  const file = new File(['x'],'photo',{type:'image/png'});
  page.image()!.change.set(file);
  const saving = page.save();
  http.expectOne(api).flush(detail,{status:201,statusText:'Created'});
  await vi.waitFor(() => http.expectOne(api+'/5/image').flush({}, {status:413,statusText:'Large'}));
  await saving;
  const nav = TestBed.inject(Router).navigateByUrl('/app');
  await vi.waitFor(() => expect(document.querySelector('#leave-note')).toBeTruthy());
  document.querySelector<HTMLButtonElement>('mat-dialog-container button')!.click();
  expect(await nav).toBe(false);
  expect(page.id()).toBe(5);
  expect(page.image()!.change()).toBe(file);
});

it('reconciles an uncertain metadata PUT with a read before allowing another save', async () => {
  await open();
  page.fields.description.setValue('חדש');
  const saving = page.save();
  http.expectOne(api+'/5').error(new ProgressEvent('error'));
  await saving;
  expect(page.uncertain()).toBe(true);
  await page.save();
  http.verify();
  page.checkSaved();
  http.expectOne(api+'/5').flush({...detail,description:'חדש'});
  expect(page.uncertain()).toBe(false);
  await page.save();
  http.verify();
});

it('redirects a confirmed creation once and marks the returned ID even with duplicate names', async () => {
  await open(true);
  const saving = page.save();
  http.expectOne(api).flush(detail);
  await saving;
  harness.detectChanges();
  expect(TestBed.inject(Router).url).toBe('/app/recipes');
  http.expectOne(api).flush([{...detail,id:6}, detail]);
  harness.detectChanges();
  http.expectOne('/api/categories').flush(categories);
  expect(harness.routeNativeElement?.querySelector('.recent a.action-link')?.getAttribute('href')).toBe(edit);
  expect(harness.routeNativeElement?.querySelector('[data-kind=success]')).toBeTruthy();
  expect(history.state?.createdRecipeId).toBeUndefined();
});

it('keeps successful edits in place and returns to the catalog on cancel', async () => {
  await open();
  page.fields.description.setValue('תיאור');
  const saving = page.save();
  http.expectOne({method:'PUT',url:api+'/5'}).flush({...detail,description:'תיאור'});
  await saving;
  expect(TestBed.inject(Router).url).toBe(edit);
  expect(harness.routeNativeElement?.querySelector('form a.action-link')?.getAttribute('href')).toBe('/app/recipes');
});

it('retries only navigation after a rejected redirect', async () => {
  await open(true);
  const nav = vi.spyOn(TestBed.inject(Router),'navigate').mockRejectedValue(new Error());
  const saving = page.save();
  http.expectOne(api).flush(detail);
  await saving;
  expect(page.error()).toContain('נכשל');
  await page.save();
  expect(nav).toHaveBeenCalledTimes(2);
  expect(nav).toHaveBeenLastCalledWith(['/app/recipes'],{replaceUrl:true,info:{createdRecipeId:5}});
});

it('waits for image confirmation before redirecting and retries only the list on a catalog failure', async () => {
  await open(true);
  page.image()!.change.set(new File(['x'],'food',{type:'image/png'}));
  const saving = page.save();
  http.expectOne(api).flush(detail);
  await vi.waitFor(() => expect(page.pending()).toContain('התמונה'));
  expect(TestBed.inject(Router).url).toBe('/app/recipes/new');
  http.expectOne({method:'PUT',url:api+'/5/image'}).flush(null,{status:204,statusText:'OK'});
  await saving;
  harness.detectChanges();
  http.expectOne({method:'GET',url:api}).error(new ProgressEvent('error'));
  harness.detectChanges();
  const root = harness.routeNativeElement!;
  expect(root.querySelector('[data-kind=success]')).toBeTruthy();
  root.querySelector('button')!.click();
  harness.detectChanges();
  http.expectOne({method:'GET',url:api}).flush([detail]);
  harness.detectChanges();
  http.expectOne('/api/categories').flush(categories);
  expect(root.querySelector('.recent')).toBeTruthy();
});
