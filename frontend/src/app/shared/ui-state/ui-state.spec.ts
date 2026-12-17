import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { UiState } from './ui-state';

@Component({
  imports: [UiState],
  template: '<app-ui-state [kind]="kind">מצב לדוגמה</app-ui-state>',
})
class Host {
  kind: ReturnType<UiState['kind']> = 'loading';
}

it.each(['loading', 'empty', 'error', 'success'] as const)('renders accessible %s feedback', kind => {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.kind = kind;
  fixture.detectChanges();
  const state: HTMLElement = fixture.nativeElement.querySelector('app-ui-state');
  expect(state.textContent).toContain('מצב לדוגמה');
  expect(state.getAttribute('role')).toBe(kind === 'error' ? 'alert' : 'status');
  expect(state.querySelector('mat-spinner') !== null).toBe(kind === 'loading');
});
