import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { humanise } from '../../core/format';
import { Badge, Card } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

export interface CrisisResource {
  resourceId: string;
  country: string;
  language: string;
  type: string;
  name: string;
  contact: string;
  hours?: string;
  verified: boolean;
  placeholder: boolean;
}

/**
 * Crisis resources, reachable without an account.
 *
 * <p>This page is deliberately the only one in the product that needs nothing: no sign-in, no
 * consent, no loading gate in front of the contacts. Someone arriving here may be having the worst
 * hour of their year.
 *
 * <p>When a resource is a placeholder, the page says so in plain words rather than dressing it up.
 * A number presented as a lifeline that is not one would be worse than showing nothing.
 */
@Component({
  selector: 'app-help',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Badge, Icon, RouterLink],
  template: `
    <div class="help">
      <div class="inner">
        <a class="back" routerLink="/">
          <app-icon name="ArrowLeft" [size]="16" />
          Back
        </a>

        <h1>If you need help now</h1>
        <p class="lead muted">
          If you are in immediate danger, contact your local emergency number. The services below
          are listed for your region.
        </p>

        <div class="picker">
          <label class="small strong" for="country">Region</label>
          <select id="country" [value]="country()" (change)="pick($any($event.target).value)">
            @for (option of countries; track option.code) {
              <option [value]="option.code">{{ option.name }}</option>
            }
          </select>
        </div>

        @if (unverifiedPresent()) {
          <div class="notice notice-caution" style="margin-bottom: var(--s-5)">
            <app-icon name="TriangleAlert" [size]="18" />
            <div>
              <p class="strong">These are placeholder entries, not real services.</p>
              <p>
                This deployment has not had its crisis resources reviewed and verified by a
                qualified professional yet. Do not rely on the contacts below — use your local
                emergency number.
              </p>
            </div>
          </div>
        }

        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (!resources().length) {
          <app-card>
            <p class="strong">No verified services are listed for this region.</p>
            <p class="small muted" style="margin-top: var(--s-2)">
              That means none have been checked, not that none exist. Please use your local
              emergency number or search for a national helpline.
            </p>
          </app-card>
        } @else {
          <div class="stack">
            @for (resource of resources(); track resource.resourceId) {
              <app-card>
                <div class="row-between">
                  <div>
                    <p class="strong">{{ resource.name }}</p>
                    <p class="contact">{{ resource.contact }}</p>
                    <p class="caption">
                      {{ humanise(resource.type) }}
                      @if (resource.hours) {
                        · {{ resource.hours }}
                      }
                      · {{ resource.language.toUpperCase() }}
                    </p>
                  </div>
                  @if (resource.placeholder) {
                    <app-badge tone="caution">Placeholder</app-badge>
                  } @else if (resource.verified) {
                    <app-badge tone="positive">Verified</app-badge>
                  } @else {
                    <app-badge tone="neutral">Unverified</app-badge>
                  }
                </div>
              </app-card>
            }
          </div>
        }

        <p class="caption" style="margin-top: var(--s-8)">
          Theraply is not an emergency service and does not monitor messages in real time.
        </p>
      </div>
    </div>
  `,
  styles: `
    .help {
      min-height: 100vh;
      background: var(--bg);
      padding: var(--s-10) var(--s-4) var(--s-16);
    }
    .inner {
      max-width: 620px;
      margin: 0 auto;
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--s-2);
      font-size: var(--t-small);
      color: var(--ink-secondary);
      margin-bottom: var(--s-6);
    }
    h1 {
      margin-bottom: var(--s-3);
    }
    .lead {
      margin-bottom: var(--s-6);
    }
    .picker {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      margin-bottom: var(--s-5);
    }
    select {
      height: 38px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-sm);
      background: var(--surface);
      padding: 0 var(--s-3);
      cursor: pointer;
    }
    .contact {
      font-size: var(--t-lead);
      font-weight: 600;
      letter-spacing: -0.01em;
      margin: 2px 0;
    }
  `,
})
export class Help {
  private readonly api = inject(Api);
  protected readonly humanise = humanise;

  protected readonly countries = [
    { code: 'FR', name: 'France' },
    { code: 'GB', name: 'United Kingdom' },
    { code: 'BE', name: 'Belgium' },
    { code: 'CH', name: 'Switzerland' },
    { code: 'IE', name: 'Ireland' },
  ];

  protected readonly country = signal('FR');
  protected readonly resources = signal<CrisisResource[]>([]);
  protected readonly loading = signal(true);

  constructor() {
    this.load();
  }

  protected pick(code: string): void {
    this.country.set(code);
    this.load();
  }

  protected unverifiedPresent(): boolean {
    return this.resources().some((r) => r.placeholder || !r.verified);
  }

  private load(): void {
    this.loading.set(true);
    this.api
      .get<CrisisResource[]>('/safety/resources', { country: this.country(), lang: 'en' })
      .subscribe({
        next: (list) => {
          this.resources.set(list);
          this.loading.set(false);
        },
        error: () => {
          this.resources.set([]);
          this.loading.set(false);
        },
      });
  }
}
