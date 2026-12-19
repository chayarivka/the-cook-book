import { inject, Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  confirm?: () => boolean | Promise<boolean>;
}

export const leaveEditor = () => inject(UnsavedChanges).confirm?.() ?? true;
