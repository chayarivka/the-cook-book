import { Component, effect, inject, input, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RecipesService } from './recipes.service';
import { UiState } from '../../shared/ui-state/ui-state';

// Bound the declared canvas before asking the browser to decode a preview.
// Only inspect dimensions. Sharp still validates the entire file on upload.
function dimensions(data: DataView, type: string) {
  const byte = (i: number) => data.getUint8(i);
  const little24 = (i: number) => data.getUint16(i, true) + byte(i + 2) * 65536;
  if (type === 'image/png' && data.getUint32(0) === 0x89504e47) {
    return [data.getUint32(16), data.getUint32(20)];
  }
  if (type === 'image/webp' && data.getUint32(8) === 0x57454250) {
    switch (data.getUint32(12)) {
      case 0x56503858: return [little24(24) + 1, little24(27) + 1];
      case 0x56503820: return [data.getUint16(26, true) & 16383, data.getUint16(28, true) & 16383];
      case 0x5650384c: return [(little24(21) & 16383) + 1, ((data.getUint32(21, true) >>> 14) & 16383) + 1];
    }
  }
  if (type === 'image/jpeg' && data.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i < data.byteLength && byte(i) === 255) {
      while (byte(i) === 255) i++;
      const marker = byte(i++);
      if (marker >= 192 && marker <= 195) return [data.getUint16(i + 5), data.getUint16(i + 3)];
      const length = data.getUint16(i);
      if (length < 2 || marker === 218) break;
      i += length;
    }
  }
  throw new Error();
}

@Component({
  selector: 'app-recipe-image',
  imports: [MatButton, UiState],
  template: `
    <h2>תמונת המתכון</h2>
    <div class="photo">
      @if (local() || (change() === undefined && remote())) {
        <img [src]="local() || remote()" [alt]="local() ? 'תצוגה מקדימה של התמונה שנבחרה' : 'תמונת המתכון השמורה'">
      } @else if (change() === null) { התמונה תוסר בשמירה. }
      @else if (loading()) { טוענים תמונה… }
      @else if (existing()) { התמונה אינה זמינה לתצוגה. }
      @else { <img class="book" src="/book.svg" alt=""> עדיין לא נבחרה תמונה }
    </div>
    @if (showStored() && change() !== undefined && !loading() && !failed()) {
      <p>המצב השמור כעת</p>
      @if (remote()) { <img [src]="remote()" alt="התמונה השמורה בשרת"> }
      @else { <small>אין תמונה שמורה.</small> }
    }
    <small id="formats">לא חובה · JPG, PNG או WebP ללא הנפשה, עד 5 MiB, עד 25 מיליון פיקסלים ו־10,000 בכל צד.</small>
    <input hidden #file type="file" accept="image/jpeg,image/png,image/webp" (change)="select(file)">
    <div class="flex flex-wrap gap-2">
      <button matButton="filled" type="button" aria-describedby="formats" (click)="file.click()">
        {{ existing() || local() ? 'החלפת תמונה' : 'בחירת תמונה' }}
      </button>
      @if (change() !== undefined) {
        <button matButton="filled" type="button" (click)="reset()">ביטול שינוי התמונה</button>
      } @else if (existing()) {
        <button matButton="filled" type="button" (click)="change.set(null)">הסרת תמונה</button>
      }
    </div>
    @if (error()) { <app-ui-state kind="error">{{ error() }}
      <button matButton="filled" type="button" (click)="error.set('')">ויתור על הבחירה האחרונה</button>
    </app-ui-state> }
    @if (failed() && (!local() || showStored())) {
      <app-ui-state kind="error">לא ניתן לטעון את התמונה.
        <button type="button" matButton="filled" (click)="refresh()">ניסיון נוסף</button>
      </app-ui-state>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--gap); background:var(--paper); border-radius:var(--panel-radius); }
    .photo { aspect-ratio: 4/3; background:var(--field); border:var(--line); display:flex; flex-direction:column;
      align-items:center; justify-content:center; margin-block:var(--gap); border-radius:var(--radius); overflow:hidden; }
    img { width:100%; height:100%; object-fit:contain; }
    .book { height:4rem; margin-bottom:var(--gap); }
    .flex { margin-top:var(--gap); }
  `],
})
export class RecipeImage {
  readonly showStored = signal(false);
  readonly existing = input.required<number | null>();
  readonly change = signal<File | null | undefined>(undefined);
  readonly local = signal('');
  readonly remote = signal('');
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly checking = signal(false);
  readonly error = signal('');
  private readonly version = signal(0);
  private readonly api = inject(RecipesService);
  private generation = 0;
  private decoding?: HTMLImageElement;

  constructor() {
    effect(onCleanup => {
      const id = this.existing();
      this.version();
      this.failed.set(false);
      this.loading.set(!!id);
      this.remote.set('');
      if (!id) return;
      let url = '';
      const request = this.api.preview(id).subscribe({
        next: blob => {
          this.loading.set(false);
          if (blob.type !== 'image/webp') return this.failed.set(true);
          this.remote.set(url = URL.createObjectURL(blob));
        },
        error: () => { this.failed.set(true); this.loading.set(false); },
      });
      onCleanup(() => { request.unsubscribe(); if (url) URL.revokeObjectURL(url); });
    });
  }

  refresh() { this.version.update(v => v + 1); }

  reset() {
    this.generation++;
    this.showStored.set(false);
    if (this.decoding) {
      URL.revokeObjectURL(this.decoding.src);
      this.decoding.removeAttribute('src');
      this.decoding = undefined;
    }
    if (this.local()) URL.revokeObjectURL(this.local());
    this.local.set('');
    this.change.set(undefined);
    this.error.set('');
    this.checking.set(false);
  }
  ngOnDestroy() { this.reset(); }

  async select(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.checking()) return;
    const generation = ++this.generation;
    this.error.set('');
    this.showStored.set(false);
    this.checking.set(true);
    let url = '';
    try {
      if (!file.size || file.size > 5 * 1024 * 1024) return this.error.set('יש לבחור קובץ עד 5 MiB שאינו ריק.');
      const data = await file.arrayBuffer();
      if (generation !== this.generation) return;
      const [w, h] = dimensions(new DataView(data), file.type);
      if (!w || !h || w > 10000 || h > 10000 || w * h > 25000000) return this.error.set('ממדי התמונה חורגים מהמותר.');
      const preview = this.decoding = new Image();
      preview.src = url = URL.createObjectURL(file);
      await preview.decode();
      if (generation !== this.generation) return;
      if (this.local()) URL.revokeObjectURL(this.local());
      this.local.set(url);
      url = '';
      this.change.set(file);
    } catch {
      if (generation === this.generation) this.error.set('התמונה אינה תקינה. יש לבחור קובץ JPG, PNG או WebP.');
    } finally {
      if (generation === this.generation) {
        if (url) URL.revokeObjectURL(url);
        this.decoding = undefined;
        this.checking.set(false);
      }
    }
  }
}
