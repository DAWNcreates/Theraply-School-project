import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiError, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';

/**
 * Creating an account.
 *
 * <p>The consent checkboxes are not decoration and are not pre-ticked: the backend refuses a
 * registration without both required consents, and the versions accepted are recorded against the
 * account. The date of birth is required because the platform has a minimum age it enforces
 * server-side; the form says so rather than letting someone find out by being rejected.
 */
@Component({
  selector: 'app-create-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Field, Icon],
  template: `
    <div class="wrap">
      <div class="card rise">
        <a class="brand" routerLink="/">
          <span class="mark"><app-icon name="Sprout" [size]="18" /></span>
          <span>Theraply</span>
        </a>

        <div class="stack-sm" style="margin: var(--s-6) 0">
          <h1>Create your account</h1>
          <p class="muted">This takes a minute. You can set up the rest later.</p>
        </div>

        <div class="roles">
          @for (option of roles; track option.value) {
            <button
              type="button"
              class="role"
              [class.on]="role === option.value"
              (click)="role = option.value"
            >
              <app-icon [name]="option.icon" [size]="19" />
              <span class="strong">{{ option.label }}</span>
              <span class="caption">{{ option.hint }}</span>
            </button>
          }
        </div>

        <form class="stack" (ngSubmit)="submit()" style="margin-top: var(--s-5)">
          <app-field label="Email" [error]="fieldError('email')">
            <input type="email" name="email" autocomplete="email" [(ngModel)]="email" required />
          </app-field>

          <app-field
            label="Password"
            hint="At least 12 characters. A passphrase is easier to remember and harder to guess."
            [error]="fieldError('password')"
          >
            <input
              type="password"
              name="password"
              autocomplete="new-password"
              [(ngModel)]="password"
              required
            />
          </app-field>

          <div class="grid grid-2">
            <app-field
              label="Date of birth"
              hint="This platform has a minimum age."
              [error]="fieldError('dateOfBirth')"
            >
              <input type="date" name="dob" [(ngModel)]="dateOfBirth" required />
            </app-field>

            <app-field label="Country" [error]="fieldError('country')">
              <select name="country" [(ngModel)]="country">
                @for (c of countries; track c.code) {
                  <option [value]="c.code">{{ c.name }}</option>
                }
              </select>
            </app-field>
          </div>

          <div class="consents">
            <label class="consent">
              <input type="checkbox" [(ngModel)]="acceptTerms" name="terms" />
              <span class="small">
                I accept the <a href="#" (click)="$event.preventDefault()">terms of service</a>.
              </span>
            </label>
            <label class="consent">
              <input type="checkbox" [(ngModel)]="acceptPrivacy" name="privacy" />
              <span class="small">
                I have read the <a href="#" (click)="$event.preventDefault()">privacy notice</a>,
                including what is stored and for how long.
              </span>
            </label>
            <p class="caption">
              Optional consents — AI features, therapist access, journal sharing — are asked for
              later, where you can see what each one does.
            </p>
          </div>

          @if (error()) {
            <div class="notice notice-critical">
              <app-icon name="CircleAlert" [size]="16" />
              <span>{{ error() }}</span>
            </div>
          }

          <app-button
            type="submit"
            variant="primary"
            size="lg"
            [busy]="busy()"
            [block]="true"
            [disabled]="!acceptTerms || !acceptPrivacy"
          >
            Create account
          </app-button>
        </form>

        <p class="small muted center" style="margin-top: var(--s-5)">
          Already have an account? <a routerLink="/sign-in">Sign in</a>
        </p>
      </div>
    </div>
  `,
  styles: `
    .wrap {
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: var(--s-8) var(--s-4);
      background: var(--bg-sunken);
    }
    .card {
      width: min(520px, 100%);
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--r-xl);
      box-shadow: var(--shadow-md);
      padding: var(--s-8);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: var(--s-3);
      color: var(--ink);
      font-weight: 600;
      font-size: var(--t-lead);
      letter-spacing: -0.02em;
      text-decoration: none;
    }
    .mark {
      width: 32px;
      height: 32px;
      border-radius: var(--r-sm);
      background: var(--accent);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .roles {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--s-3);
    }
    .role {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: var(--s-4);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--surface);
      color: var(--ink-secondary);
      cursor: pointer;
      text-align: left;
      transition:
        border-color var(--fast) var(--ease),
        background var(--fast) var(--ease);
    }
    .role app-icon {
      margin-bottom: var(--s-1);
    }
    .role:hover {
      border-color: var(--ink-tertiary);
    }
    .role.on {
      border-color: var(--accent);
      background: var(--accent-wash);
      color: var(--accent-ink);
    }
    .role.on .strong {
      color: var(--accent-ink);
    }
    .consents {
      display: flex;
      flex-direction: column;
      gap: var(--s-3);
      padding: var(--s-4);
      background: var(--bg-sunken);
      border-radius: var(--r-md);
      border: 1px solid var(--line);
    }
    .consent {
      display: flex;
      gap: var(--s-3);
      align-items: flex-start;
      cursor: pointer;
    }
    .consent input {
      width: 18px;
      height: 18px;
      margin-top: 1px;
      accent-color: var(--accent);
      flex: none;
    }
  `,
})
export class CreateAccount {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected readonly roles = [
    { value: 'PATIENT' as const, label: 'For myself', hint: 'Find support', icon: 'User' },
    {
      value: 'THERAPIST' as const,
      label: "I'm a therapist",
      hint: 'Practise here',
      icon: 'Stethoscope',
    },
  ];

  protected readonly countries = [
    { code: 'FR', name: 'France' },
    { code: 'GB', name: 'United Kingdom' },
    { code: 'BE', name: 'Belgium' },
    { code: 'CH', name: 'Switzerland' },
    { code: 'IE', name: 'Ireland' },
    { code: 'CA', name: 'Canada' },
    { code: 'US', name: 'United States' },
  ];

  protected role: 'PATIENT' | 'THERAPIST' = 'PATIENT';
  protected email = '';
  protected password = '';
  protected dateOfBirth = '';
  protected country = 'FR';
  protected acceptTerms = false;
  protected acceptPrivacy = false;

  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly fields = signal<Record<string, string>>({});

  protected fieldError(name: string): string {
    return this.fields()[name] ?? '';
  }

  protected submit(): void {
    if (this.busy() || !this.acceptTerms || !this.acceptPrivacy) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.fields.set({});

    this.auth
      .register({
        email: this.email.trim(),
        password: this.password,
        role: this.role,
        locale: 'en',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris',
        country: this.country,
        dateOfBirth: this.dateOfBirth,
        acceptedConsents: ['TERMS', 'PRIVACY'],
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          void this.router.navigateByUrl(this.auth.home());
        },
        error: (e) => {
          this.busy.set(false);
          if (e instanceof ApiError) {
            this.fields.set(e.fieldErrors);
          }
          this.error.set(describe(e));
        },
      });
  }
}
