import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { Observable, Subscription } from 'rxjs';
import { CatalogPhotos } from './recipe-photo';

it('admits four requests and releases slots on failure, completion and cancellation', async () => {
  TestBed.configureTestingModule({providers:[CatalogPhotos]});
  const queue = TestBed.inject(CatalogPhotos);
  let active = 0;
  let peak = 0;
  const starts: number[] = [];
  const finish: (() => void)[] = [];
  const subscriptions: Subscription[] = [];
  for (let i = 0; i < 8; i++) {
    subscriptions.push(queue.limit(new Observable<Blob>(subscriber => {
      starts.push(i);
      peak = Math.max(peak, ++active);
      finish[i] = () => i !== 1 ? subscriber.complete() : subscriber.error(new Error());
      return () => { active--; };
    })).subscribe({error: () => {}}));
  }
  expect(starts).toEqual([0,1,2,3]);
  subscriptions[4].unsubscribe();
  subscriptions[0].unsubscribe();
  finish[1]();
  await Promise.resolve();
  expect(starts).toEqual([0,1,2,3,5,6]);
  finish[2]();
  subscriptions.forEach(s => s.unsubscribe());
  await Promise.resolve();
  expect(starts).not.toContain(7);
  expect(peak).toBe(4);
  expect(active).toBe(0);
});
