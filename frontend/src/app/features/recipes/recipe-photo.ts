import { DestroyRef, effect, inject, Injectable, signal, Signal } from '@angular/core';
import { defer, EMPTY, Observable } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { RecipesService } from './recipes.service';

// One observer and one request budget per mounted catalog.
@Injectable()
export class CatalogPhotos {
  private readonly targets = new Map<Element, (near: boolean) => void>();
  private readonly observer = typeof IntersectionObserver === 'undefined' ? null :
    new IntersectionObserver(entries => {
      for (const entry of entries) this.targets.get(entry.target)?.(entry.isIntersecting);
    }, { rootMargin: '300px 0px' });
  private readonly waiting = new Set<() => void>();
  private active = 0;

  watch(element: Element) {
    const near = signal(!this.observer);
    this.targets.set(element, visible => near.set(visible));
    this.observer?.observe(element);
    inject(DestroyRef).onDestroy(() => {
      this.observer?.unobserve(element);
      this.targets.delete(element);
    });
    return near.asReadonly();
  }

  limit(source: Observable<Blob>) {
    return new Observable<Blob>(subscriber => {
      const start = () => {
        this.waiting.delete(start);
        this.active++;
        source.subscribe(subscriber);
      };
      subscriber.add(() => {
        if (this.waiting.delete(start)) return;
        this.active--;
        queueMicrotask(() => { if (this.active < 4) this.waiting.values().next().value?.(); });
      });
      if (this.active < 4) start();
      else this.waiting.add(start);
    });
  }
}

export function storedPhoto(id: Signal<number | null>) {
  const api = inject(RecipesService);
  const catalog = inject(CatalogPhotos, { optional: true });
  const auth = inject(AuthService);
  const session = auth.csrf;
  const version = signal(0);
  const remote = signal('');
  const loading = signal(false);
  const failed = signal(false);
  function release() {
    const url = remote();
    if (url) URL.revokeObjectURL(url);
    remote.set('');
  }
  function invalid() {
    release();
    failed.set(true);
    loading.set(false);
  }
  effect(onCleanup => {
    const recipe = id();
    version();
    failed.set(false);
    loading.set(false);
    if (!recipe || !session || session !== auth.csrf) return;
    loading.set(true);
    // A queued slot can open between session expiry and Angular's cleanup.
    const source = defer(() => session === auth.csrf ? api.preview(recipe) : EMPTY);
    const request = (catalog ? catalog.limit(source) : source).subscribe({
      next: blob => {
        if (session !== auth.csrf) return;
        if (blob.type !== 'image/webp') return invalid();
        remote.set(URL.createObjectURL(blob));
        loading.set(false);
      },
      error: () => { if (session === auth.csrf) invalid(); },
    });
    onCleanup(() => { request.unsubscribe(); release(); });
  });
  return { remote, loading, failed, invalid, refresh: () => version.update(v => v + 1) };
}
