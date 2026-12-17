import { MatButton } from '@angular/material/button';
import { AccountSheet } from '../../shared/account-sheet';
import { UiState } from '../../shared/ui-state/ui-state';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { check, validName, validPassword } from '../auth/auth.validators';
import { PasswordRules } from '../auth/password-rules';

@Component({
  imports: [AccountSheet, UiState, MatButton, ReactiveFormsModule, RouterLink, PasswordRules],
  templateUrl: './profile.html',
})
export class Profile {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly name = new FormControl(this.auth.user()?.fullName ?? '', {
    nonNullable: true, validators: check(validName),
  });
  readonly nameGroup = new FormGroup({ fullName: this.name });
  readonly passwords = new FormGroup({
    currentPassword: new FormControl('', { nonNullable: true, validators: Validators.required }),
    newPassword: new FormControl('', { nonNullable: true, validators: check(validPassword) }),
    confirmation: new FormControl('', { nonNullable: true, validators: Validators.required }),
  }, { validators: group => group.value.newPassword === group.value.confirmation ? null : { mismatch: true } });
  readonly saved = signal(false);
  readonly nameError = signal(false);
  readonly passwordError = signal('');

  async saveName() {
    this.name.markAsTouched();
    this.saved.set(false);
    this.nameError.set(false);
    if (this.name.invalid || this.auth.busy()) return;
    try {
      if (await this.auth.changeName(this.name.value.trim())) {
        this.name.reset(this.auth.user()!.fullName);
        this.saved.set(true);
      }
    } catch {
      this.nameError.set(true);
    }
  }

  async savePassword() {
    this.passwords.markAllAsTouched();
    this.passwordError.set('');
    if (this.passwords.invalid || this.auth.busy()) return;
    const { currentPassword, newPassword } = this.passwords.getRawValue();
    this.passwords.reset();
    try {
      if (await this.auth.changePassword(currentPassword, newPassword)) {
        await this.router.navigateByUrl('/login', { replaceUrl: true, state: { passwordChanged: true } });
      }
    } catch (error) {
      if (this.auth.status() === 'unknown') {
        await this.router.navigateByUrl('/login', { replaceUrl: true, state: { unconfirmed: true } });
      } else if (error instanceof HttpErrorResponse && error.status === 429) {
        this.passwordError.set('יותר מדי ניסיונות. נסו שוב בעוד 15 דקות.');
      } else if (error instanceof HttpErrorResponse && error.status === 400) {
        this.passwordError.set('בדקו את הסיסמה הנוכחית ואת דרישות הסיסמה החדשה.');
      } else {
        this.passwordError.set('לא ניתן לשנות את הסיסמה. רעננו את הדף ונסו שוב.');
      }
    }
  }
}
