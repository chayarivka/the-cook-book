import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { ingredient, syncUnit } from './recipe-form.model';
import { units } from './recipes.service';

@Component({
  selector: 'app-measurement-fields',
  imports: [ReactiveFormsModule],
  // The parent may mark the same controls touched on submission.
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [':host { display: contents; } div { min-width: 0; } small { display: block; } .issue { color: var(--error); }'],
  template: `
    @let c = row().controls;
    @let quantity = 'quantity' + suffix();
    @let unit = 'unit' + suffix();
    <div>
      <label [for]="quantity">כמות</label>
      <input [id]="quantity" dir="ltr" inputmode="decimal" [formControl]="c.quantity" [required]="c.quantity.enabled"
        [attr.aria-invalid]="c.quantity.touched && c.quantity.invalid" [attr.aria-describedby]="quantity + '-error'">
      @if (c.quantity.disabled) { <small>אין צורך בכמות</small> }
      <small class="issue" [id]="quantity + '-error'" aria-live="polite">
        @if (c.quantity.touched) { {{ c.quantity.getError('message') }} }
      </small>
    </div>
    @if (!fixedUnit()) {
      <div>
        <label [for]="unit">יחידת מידה</label>
        <select [id]="unit" [formControl]="c.unit" required (change)="syncUnit(row())"
          [attr.aria-invalid]="c.unit.touched && c.unit.invalid" [attr.aria-describedby]="unit + '-error'">
          <option [ngValue]="null">בחירה</option>
          @for (opt of options; track opt[0]) { <option [value]="opt[0]">{{ opt[1] }}</option> }
        </select>
        <small class="issue" [id]="unit + '-error'" aria-live="polite">
          @if (c.unit.touched) { {{ c.unit.getError('message') }} }
        </small>
      </div>
    }
  `,
})
export class MeasurementFields {
  readonly row = input.required<ReturnType<typeof ingredient>>();
  readonly suffix = input.required<string | number>();
  readonly fixedUnit = input(false);
  readonly options = Object.entries(units);
  readonly syncUnit = syncUnit;
}
