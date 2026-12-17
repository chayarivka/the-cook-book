import { Component, computed, input } from '@angular/core';
import { passwordSize } from './auth.validators';

@Component({
  selector: 'app-password-rules',
  styles: ['small { display: block; margin-top: .3rem; font-size: .92rem; }'],
  template: `<small id="rules">לפחות 15 תווים (נקודות קוד ביוניקוד) ועד 72 בתים בקידוד UTF-8.
          אין להשתמש ברווחים בלבד או בתו NUL. רווחים בתחילת הסיסמה ובסופה נשמרים.
          @if (size(); as count) {
            <br>הוזנו {{ count.points }} תווים, {{ count.bytes }} מתוך 72 בתים.
          }
        </small>`,
})
export class PasswordRules {
  readonly value = input.required<string>();
  readonly size = computed(() => passwordSize(this.value()));
}
