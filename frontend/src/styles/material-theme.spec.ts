import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatButton } from '@angular/material/button';
import { expect, it } from 'vitest';

// The unit runner does not load the application's global theme.
@Component({
  imports: [MatButton],
  styleUrl: './material-theme.scss',
  template: '<a matButton="filled">Link</a><button matButton="filled">Action</button>',
})
class ThemeFixture {}

it('keeps filled button state layers translucent on links and native buttons', () => {
  const fixture = TestBed.createComponent(ThemeFixture);
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  for (const selector of ['a', 'button']) {
    const style = getComputedStyle(host.querySelector(selector)!);
    for (const state of ['hover', 'focus', 'pressed']) {
      const token = `--mat-button-filled-${state}-state-layer-opacity`;
      const opacity = Number(style.getPropertyValue(token));
      expect(opacity, token).toBeGreaterThan(0);
      expect(opacity, token).toBeLessThanOrEqual(0.1);
    }
  }
});
