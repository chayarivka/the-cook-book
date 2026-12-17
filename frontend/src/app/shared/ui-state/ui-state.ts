import { Component, input } from '@angular/core';
import { MatProgressSpinner } from '@angular/material/progress-spinner';

@Component({
  selector: 'app-ui-state',
  imports: [MatProgressSpinner],
  host: {
    '[attr.data-kind]': 'kind()',
    '[attr.role]': "kind() === 'error' ? 'alert' : 'status'",
    'class': 'flex flex-wrap items-center gap-2',
  },
  styles: [`
    :host { margin-top: var(--gap); font-weight: var(--bold); }
    :host::before { border-radius: 50%; background: currentColor; width: var(--space-sm); height: var(--space-sm); }
    :host([data-kind=success])::before { content: ''; }
  `],
  template: `
    @if (kind() === 'loading') {
      <mat-spinner [diameter]="20" aria-hidden="true" />
    }
    <ng-content />
  `,
})
export class UiState {
  readonly kind = input.required<'loading' | 'empty' | 'error' | 'success'>();
}
