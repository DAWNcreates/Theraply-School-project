import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';

/**
 * The way in.
 *
 * <p>Deliberately plain: an email, a password, and one line about what this is. The two panels are
 * the whole design — the form on the left, and on the right the only two things a person arriving
 * here needs to know before trusting the product with anything.
 */
@Component({
  selector: 'app-sign-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Field, Icon],
  template: `
    <div class="split">
      <div class="panel">
        <div class="form rise">
          <a class="brand" routerLink="/">
            <span class="mark"><app-icon name="Sprout" [size]="18" /></span>
            <span>Theraply</span>
          </a>

          <div class="stack-sm" style="margin: var(--s-8) 0 var(--s-6)">
            <h1>Welcome back</h1>
            <p class="muted">Sign in to continue.</p>
          </div>

          <form class="stack" (ngSubmit)="submit()">
            <app-field label="Email">
              <input
                type="email"
                name="email"
                autocomplete="email"
                [(ngModel)]="email"
                placeholder="you@example.com"
                required
              />
            </app-field>

            <app-field label="Password">
              <input
                type="password"
                name="password"
                autocomplete="current-password"
                [(ngModel)]="password"
                required
              />
            </app-field>

            @if (error()) {
              <div class="notice notice-critical">
                <app-icon name="CircleAlert" [size]="16" />
                <span>{{ error() }}</span>
              </div>
            }

            <app-button type="submit" variant="primary" size="lg" [busy]="busy()" [block]="true">
              Sign in
            </app-button>
          </form>

          <p class="small muted" style="margin-top: var(--s-6)">
            New here? <a routerLink="/create-account">Create an account</a>
          </p>
        </div>
      </div>

      <aside class="aside">
        <div class="aside-inner">
          <h2>A calmer place to do the work.</h2>
          <ul class="points">
            <li>
              <app-icon name="Lock" [size]="18" />
              <div>
                <p class="strong">Your writing is yours</p>
                <p class="small muted">
                  Journal entries are private until you choose to share a specific one. Your
                  therapist's own notes are private from you, and neither is ever used to sell
                  anything.
                </p>
              </div>
            </li>
            <li>
              <app-icon name="Sparkles" [size]="18" />
              <div>
                <p class="strong">AI that stays in its lane</p>
                <p class="small muted">
                  The assistant only reads what you wrote, cites the entries it drew on, and does
                  not diagnose. You can turn it off entirely.
                </p>
              </div>
            </li>
            <li>
              <app-icon name="LifeBuoy" [size]="18" />
              <div>
                <p class="strong">Help is never behind a login</p>
                <p class="small muted">
                  Crisis resources are reachable without signing in, and a message to your
                  therapist is never blocked.
                </p>
              </div>
            </li>
          </ul>
          <a class="crisis" routerLink="/help">
            <app-icon name="LifeBuoy" [size]="16" />
            Need help right now?
          </a>
        </div>
      </aside>
    </div>
  `,
  styles: `
    .split {
      min-height: 100vh;
      display: grid;
      grid-template-columns: 1fr 1fr;
      background: var(--bg);
    }
    .panel {
      display: grid;
      place-items: center;
      padding: var(--s-8);
    }
    .form {
      width: min(380px, 100%);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: var(--s-3);
      color: var(--ink);
      font-size: var(--t-lead);
      font-weight: 600;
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

    .aside {
      background: linear-gradient(170deg, var(--accent-wash), #f3f1fd 70%, #eeebfc);
      border-left: 1px solid var(--accent-line);
      display: grid;
      place-items: center;
      padding: var(--s-10);
    }
    .aside-inner {
      max-width: 400px;
    }
    .aside h2 {
      font-size: var(--t-title);
      letter-spacing: -0.03em;
      margin-bottom: var(--s-8);
    }
    .points {
      display: flex;
      flex-direction: column;
      gap: var(--s-6);
    }
    .points li {
      display: flex;
      gap: var(--s-3);
      color: var(--accent-ink);
    }
    .points p.strong {
      color: var(--ink);
      margin-bottom: 2px;
    }
    .crisis {
      display: inline-flex;
      align-items: center;
      gap: var(--s-2);
      margin-top: var(--s-8);
      font-size: var(--t-small);
      font-weight: 500;
    }

    @media (max-width: 880px) {
      .split {
        grid-template-columns: 1fr;
      }
      .aside {
        display: none;
      }
    }
  `,
})
export class SignIn {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected email = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected submit(): void {
    if (!this.email || !this.password || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.auth.login(this.email.trim(), this.password).subscribe({
      next: () => {
        this.busy.set(false);
        void this.router.navigateByUrl(this.auth.home());
      },
      error: (e) => {
        this.busy.set(false);
        // The backend answers a wrong password and an unknown address identically, on purpose.
        this.error.set(describe(e));
      },
    });
  }
}
