import { BrandLogo } from '../../shared/brand-logo';
import { PublicActions } from '../../shared/public-actions';
import { AuthService } from '../../core/auth/auth.service';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Component, inject } from '@angular/core';

@Component({
  imports: [RouterLink, MatButton, BrandLogo, PublicActions],
  selector: 'app-welcome',
  templateUrl: './welcome.html',
  styleUrl: './welcome.css',
})
export class Welcome {
  readonly auth = inject(AuthService);
}
