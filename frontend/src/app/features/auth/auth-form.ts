import { MatButton } from '@angular/material/button';
import { AccountSheet } from '../../shared/account-sheet';
import { UiState } from '../../shared/ui-state/ui-state';
import { PasswordRules } from './password-rules';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, NavigationSkipped, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { check, validEmail, validName, validPassword } from './auth.validators';

function message(error: unknown) {
  switch (error instanceof HttpErrorResponse ? error.status : -1) {
    case 400: return 'חלק מהפרטים אינם תקינים. בדקו את השדות ונסו שוב.';
    case 401: return 'כתובת האימייל או הסיסמה שגויים.';
    case 409: return 'כתובת האימייל כבר רשומה במערכת. אפשר לעבור להתחברות.';
    case 429: return 'בוצעו ניסיונות התחברות רבים מדי. נסו שוב מאוחר יותר.';
    case 0: case 503: return 'אין חיבור לשירות כרגע. נסו שוב בעוד רגע.';
    default: return 'לא ניתן להשלים את הפעולה כרגע. נסו שוב מאוחר יותר.';
  }
}

@Component({
  imports: [AccountSheet, UiState, MatButton, PasswordRules, ReactiveFormsModule, RouterLink],
  templateUrl: './auth-form.html',
})
export class AuthForm {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  readonly registration = this.route.data['registration'] === true;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly form = new FormGroup({
    fullName: new FormControl('', { nonNullable: true, validators: this.registration ? check(validName) : [] }),
    email: new FormControl('', { nonNullable: true, validators: check(validEmail) }),
    password: new FormControl('', {
      nonNullable: true, validators: this.registration ? check(validPassword) : Validators.required,
    }),
  });

  constructor() {
    // Angular can reuse this form or skip navigation when logout targets /login.
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (!(event instanceof NavigationEnd || event instanceof NavigationSkipped)) return;
      const state = this.router.currentNavigation()?.extras.state;
      if (state?.['loggedOut']) {
        this.form.reset();
        this.error.set('');
      }
      if (state) this.notice.set(this.successMessage(state));
    });
  }

  private successMessage(state: Record<string, unknown>) {
    if (state['passwordChanged']) return 'הסיסמה שונתה בהצלחה. כל ההתחברויות נותקו. התחברו מחדש.';
    if (state['unconfirmed']) return 'לא ניתן לאשר אם הסיסמה שונתה. התחברו מחדש כדי לבדוק.';
    if (state['registered']) return 'החשבון נוצר בהצלחה. כעת אפשר להתחבר.';
    if (state['expired']) return 'תוקף ההתחברות פג. יש להתחבר מחדש.';
    if (state['loggedOut']) return 'התנתקתם בהצלחה.';
    return '';
  }

  invalid(field: keyof typeof this.form.controls) {
    const control = this.form.controls[field];
    return control.touched && control.invalid;
  }

  async submit() {
    if (this.busy()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set('');
    const { fullName, email, password } = this.form.getRawValue();
    const credentials = { email: email.trim().toLowerCase(), password };
    try {
      if (this.registration) {
        await this.auth.register({ ...credentials, fullName: fullName.trim() });
        if (!this.destroy.destroyed) {
          this.form.reset();
          await this.router.navigateByUrl('/login', { state: { registered: true }, replaceUrl: true });
        }
      } else if (await this.auth.login(credentials) && !this.destroy.destroyed) {
        await this.router.navigateByUrl('/app', { replaceUrl: true });
      }
    } catch (error) {
      this.error.set(message(error));
    } finally {
      this.busy.set(false);
    }
  }
}
