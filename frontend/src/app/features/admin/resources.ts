import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, describe } from '../../core/api';
import { date, humanise } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Resource {
  resourceId: string;
  country: string;
  language: string;
  type: 'HOTLINE' | 'TEXT_LINE' | 'EMERGENCY' | 'WEBSITE';
  name: string;
  contact: string;
  hours?: string;
  verified: boolean;
  placeholder: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
}

const TYPES = ['EMERGENCY', 'HOTLINE', 'TEXT_LINE', 'WEBSITE'];

/**
 * The crisis resources shown on the help page and in every safety response.
 *
 * <p>This is the one list in the product where a wrong entry can hurt someone, so the page leads
 * with what is not yet trustworthy: placeholders and unverified entries first, each with the
 * action that fixes it. Production never serves an unverified resource; verifying one records the
 * name of the person who checked it.
 */
@Component({
  selector: 'app-admin-resources',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, Badge, Empty, Skeleton, Icon, Dialog, Confirm],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Crisis resources</h1>
          <p>
            Shown to anyone who asks for help, signed in or not. Production serves verified entries
            only.
          </p>
        </div>
        <app-button variant="primary" icon="Plus" (click)="creating.set(true)"
          >Add resource</app-button
        >
      </div>

      @if (unsafe() > 0) {
        <div class="notice notice-caution" style="margin-bottom: var(--s-5)">
          <app-icon name="TriangleAlert" [size]="16" />
          <span
            >{{ unsafe() }} resource(s) are placeholders or unverified. Check each number yourself
            before verifying it.</span
          >
        </div>
      }

      <div class="toolbar">
        <select
          class="input-sm"
          [ngModel]="country()"
          (ngModelChange)="country.set($event)"
          aria-label="Country"
        >
          <option value="">Every country</option>
          @for (c of countries(); track c) {
            <option [value]="c">{{ c }}</option>
          }
        </select>
        <span class="caption">{{ visible().length }} active</span>
      </div>

      @if (loading()) {
        <app-skeleton [height]="200" />
      } @else if (!visible().length) {
        <app-card
          ><app-empty
            icon="LifeBuoy"
            title="No resources"
            hint="Add at least an emergency number for every country you serve."
        /></app-card>
      } @else {
        <app-card [pad]="false">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Resource</th>
                  <th>Type</th>
                  <th>Where</th>
                  <th>State</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (r of visible(); track r.resourceId) {
                  <tr>
                    <td>
                      <p class="strong">{{ r.name }}</p>
                      <p class="caption">{{ r.contact }}{{ r.hours ? ' · ' + r.hours : '' }}</p>
                    </td>
                    <td>{{ humanise(r.type) }}</td>
                    <td>{{ r.country.toUpperCase() }} · {{ r.language.toUpperCase() }}</td>
                    <td>
                      @if (r.placeholder) {
                        <app-badge tone="critical">Placeholder</app-badge>
                      } @else if (r.verified) {
                        <app-badge tone="positive">Verified</app-badge>
                        <p class="caption">by {{ r.verifiedBy }}, {{ date(r.verifiedAt) }}</p>
                      } @else {
                        <app-badge tone="caution">Unverified</app-badge>
                      }
                    </td>
                    <td class="num">
                      <div class="row" style="justify-content: flex-end">
                        @if (!r.verified && !r.placeholder) {
                          <app-button size="sm" variant="tinted" (click)="verifying.set(r)"
                            >Verify</app-button
                          >
                        }
                        <app-button size="sm" variant="danger-quiet" (click)="removing.set(r)"
                          >Deactivate</app-button
                        >
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </app-card>
      }

      @if (creating()) {
        <app-dialog
          title="Add a crisis resource"
          subtitle="It stays unverified until someone checks it."
          (dismissed)="creating.set(false)"
        >
          <div class="stack">
            <div class="grid grid-2" style="gap: var(--s-3)">
              <app-field
                label="Country"
                hint="Two letters, e.g. FR"
                [error]="errors()['country'] ?? ''"
              >
                <input
                  [(ngModel)]="form.country"
                  name="country"
                  maxlength="2"
                  style="text-transform: uppercase"
                />
              </app-field>
              <app-field label="Language">
                <select [(ngModel)]="form.language" name="language">
                  <option value="en">English</option>
                  <option value="fr">French</option>
                </select>
              </app-field>
            </div>
            <app-field label="Type">
              <select [(ngModel)]="form.type" name="type">
                @for (t of types; track t) {
                  <option [value]="t">{{ humanise(t) }}</option>
                }
              </select>
            </app-field>
            <app-field label="Name" [error]="errors()['name'] ?? ''">
              <input [(ngModel)]="form.name" name="name" maxlength="200" />
            </app-field>
            <app-field label="Number, address or link" [error]="errors()['contact'] ?? ''">
              <input [(ngModel)]="form.contact" name="contact" maxlength="200" />
            </app-field>
            <app-field label="Hours" optional hint="e.g. 24/7">
              <input [(ngModel)]="form.hours" name="hours" maxlength="200" />
            </app-field>
          </div>
          <div footer>
            <app-button variant="quiet" (click)="creating.set(false)">Cancel</app-button>
            <app-button
              variant="primary"
              [busy]="busy()"
              [disabled]="!form.country || !form.name || !form.contact"
              (click)="create()"
              >Add</app-button
            >
          </div>
        </app-dialog>
      }

      @if (verifying(); as r) {
        <app-dialog
          title="Verify this resource"
          [subtitle]="r.name + ' · ' + r.contact"
          (dismissed)="verifying.set(null)"
        >
          <div class="stack">
            <p class="small muted">
              Only verify a resource you, or a named colleague, have checked directly — by calling
              the number or reading the official source.
            </p>
            <app-field
              label="Checked by"
              hint="A person's name. A verification without a name is none."
            >
              <input [(ngModel)]="verifiedBy" name="verifiedBy" maxlength="200" />
            </app-field>
          </div>
          <div footer>
            <app-button variant="quiet" (click)="verifying.set(null)">Cancel</app-button>
            <app-button
              variant="primary"
              [busy]="busy()"
              [disabled]="!verifiedBy.trim()"
              (click)="verify(r)"
              >Verify</app-button
            >
          </div>
        </app-dialog>
      }

      @if (removing(); as r) {
        <app-confirm
          title="Stop showing this resource?"
          [message]="r.name + ' will no longer appear on the help page or in safety responses.'"
          [consequence]="
            lastEmergency(r)
              ? 'This is the last emergency number for ' +
                r.country.toUpperCase() +
                '. People there would see none.'
              : ''
          "
          confirmLabel="Deactivate"
          [busy]="busy()"
          (confirmed)="deactivate(r)"
          (cancelled)="removing.set(null)"
        />
      }
    </div>
  `,
})
export class AdminResources {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly humanise = humanise;
  protected readonly types = TYPES;

  protected readonly resources = signal<Resource[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly country = signal('');
  protected readonly creating = signal(false);
  protected readonly verifying = signal<Resource | null>(null);
  protected readonly removing = signal<Resource | null>(null);
  protected readonly errors = signal<Record<string, string>>({});
  protected form = {
    country: '',
    language: 'en',
    type: 'EMERGENCY',
    name: '',
    contact: '',
    hours: '',
  };
  protected verifiedBy = '';

  protected readonly countries = computed(() =>
    [...new Set(this.resources().map((r) => r.country.toUpperCase()))].sort(),
  );
  protected readonly unsafe = computed(
    () => this.resources().filter((r) => r.placeholder || !r.verified).length,
  );
  protected readonly visible = computed(() =>
    this.resources()
      .filter((r) => !this.country() || r.country.toUpperCase() === this.country())
      .sort(
        (a, b) =>
          rank(a) - rank(b) || a.country.localeCompare(b.country) || a.name.localeCompare(b.name),
      ),
  );

  constructor() {
    this.api.get<Resource[]>('/admin/safety/resources').subscribe({
      next: (list) => {
        this.resources.set(list);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected lastEmergency(r: Resource): boolean {
    return (
      r.type === 'EMERGENCY' &&
      this.resources().filter(
        (x) => x.type === 'EMERGENCY' && x.country.toUpperCase() === r.country.toUpperCase(),
      ).length === 1
    );
  }

  protected create(): void {
    this.busy.set(true);
    this.errors.set({});
    this.api
      .post<Resource>('/admin/safety/resources', {
        ...this.form,
        country: this.form.country.trim().toUpperCase(),
        name: this.form.name.trim(),
        contact: this.form.contact.trim(),
        hours: this.form.hours.trim() || null,
      })
      .subscribe({
        next: (r) => {
          this.busy.set(false);
          this.creating.set(false);
          this.resources.update((list) => [...list, r]);
          this.form = {
            country: '',
            language: 'en',
            type: 'EMERGENCY',
            name: '',
            contact: '',
            hours: '',
          };
          this.toasts.success('Added. Verify it once you have checked it.');
        },
        error: (e) => {
          this.busy.set(false);
          if (e instanceof ApiError) this.errors.set(e.fieldErrors);
          this.toasts.error(describe(e));
        },
      });
  }

  protected verify(r: Resource): void {
    this.busy.set(true);
    this.api
      .post<Resource>(`/admin/safety/resources/${r.resourceId}/verify`, {
        verifiedBy: this.verifiedBy.trim(),
      })
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.verifying.set(null);
          this.verifiedBy = '';
          this.resources.update((list) =>
            list.map((x) => (x.resourceId === updated.resourceId ? updated : x)),
          );
          this.toasts.success('Verified.');
        },
        error: (e) => {
          this.busy.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected deactivate(r: Resource): void {
    this.busy.set(true);
    this.api.post(`/admin/safety/resources/${r.resourceId}/deactivate`).subscribe({
      next: () => {
        this.busy.set(false);
        this.removing.set(null);
        this.resources.update((list) => list.filter((x) => x.resourceId !== r.resourceId));
        this.toasts.success('Deactivated.');
      },
      error: (e) => {
        this.busy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}

/** Placeholders first, then unverified, then verified. */
function rank(r: Resource): number {
  return r.placeholder ? 0 : r.verified ? 2 : 1;
}
