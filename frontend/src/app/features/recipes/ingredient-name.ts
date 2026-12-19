import { Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { catchError, EMPTY, Subject, switchMap, takeUntil, timer } from 'rxjs';
import { clean } from '../../shared/display-name';
import { RecipesService, Suggestion } from './recipes.service';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-ingredient-name',
  imports: [MatAutocompleteModule, ReactiveFormsModule],
  template: `
    <label [for]="id()">שם המרכיב {{ position() }}</label>
    <input [id]="id()" dir="auto" (blur)="blurred.next()" required [formControl]="control()" [matAutocomplete]="choices"
      [attr.aria-invalid]="control().touched && control().invalid" [attr.aria-describedby]="id() + '-hint'">
    <mat-autocomplete #choices="matAutocomplete" class="recipe-options" [autoActiveFirstOption]="false">
      @for (item of suggestions(); track item.id) {
        <mat-option [value]="item.name"><bdi>{{ item.name }}</bdi></mat-option>
      }
    </mat-autocomplete>
    <small [id]="id() + '-hint'" aria-live="polite">@if (control().touched && control().invalid) {
      <span role="alert">{{ control().getError('message') }}</span>
    } @else if (failed()) { אין הצעות כרגע. אפשר להקליד שם באופן ידני. }</small>
  `,
})
export class IngredientName implements OnInit {
  readonly control = input.required<FormControl<string>>();
  readonly position = input.required<number>();
  readonly id = input.required<string>();
  private readonly api = inject(RecipesService);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  readonly suggestions = signal<Suggestion[]>([]);
  readonly blurred = new Subject<void>();
  readonly failed = signal(false);

  ngOnInit() {
    const session = this.auth.csrf;
    this.control().valueChanges.pipe(
      switchMap(value => {
        const selected = this.suggestions().some(item => item.name === value);
        this.suggestions.set([]);
        this.failed.set(false);
        if (selected || !this.control().valid || !clean(value)) return EMPTY;
        return timer(300).pipe(
          switchMap(() => session && session === this.auth.csrf ? this.api.suggestions(clean(value)) : EMPTY),
          takeUntil(this.blurred),
          catchError(() => {
            if (session === this.auth.csrf) this.failed.set(true);
            return EMPTY;
          }),
        );
      }),
      takeUntilDestroyed(this.destroy),
    ).subscribe(items => {
      if (session === this.auth.csrf) this.suggestions.set(items);
    });
  }
}
