import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { date, dateTime, humanise } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Confirm } from '../../ui/dialog';
import { Field, Toggle } from '../../ui/field';
import { Badge, Card, CardHead } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Consent {
  type: string;
  version?: string;
  grantedAt?: string;
  withdrawnAt?: string;
  active: boolean;
}

interface Preference {
  type: string;
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'PUSH';
  enabled: boolean;
}

interface ExportPayload {
  generatedAt: string;
  sections: Record<string, Record<string, unknown>[]>;
  notIncluded: string[];
}

/** The consents a person actually chooses, with what each one really means. */
const OPTIONAL_CONSENTS: { type: string; title: string; explains: string }[] = [
  {
    type: 'THERAPIST_DATA_ACCESS',
    title: 'Let my therapist see my shared data',
    explains:
      'Your therapist can read what falls inside the scopes you grant them — check-ins, goals, worksheets. Without this, you can still message and book, but they see nothing else.',
  },
  {
    type: 'AI_PROCESSING',
    title: 'AI features',
    explains:
      'Lets the assistant read your own entries to answer your questions, and lets the smart journal label them. Withdrawing this deletes the vectors and insights built from your writing.',
  },
  {
    type: 'JOURNAL_SHARING',
    title: 'Journal sharing',
    explains:
      'Allows you to share individual journal entries with your therapist. Entries stay private until you share one, and you can unshare at any time.',
  },
];

/**
 * Account, consents, notifications and data rights.
 *
 * <p>The consent section is the important one. Each toggle explains what it turns on in the words
 * of the consequence, not the feature name, and withdrawal says what gets deleted — because under
 * this backend withdrawal really does purge derived data, and someone deserves to know that before
 * they flip it.
 */
@Component({
  selector: 'app-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Toggle, Card, CardHead, Badge, Icon, Confirm],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Account</h1>
          <p>Your details, what you have agreed to, and what we hold about you.</p>
        </div>
      </div>

      <div class="stack-lg">
        <!-- identity -->
        <app-card>
          <app-card-head title="Profile" icon="User" subtitle="Used for scheduling and language." />
          <div class="grid grid-2">
            <app-field label="Email" hint="Changing this is not supported yet.">
              <input type="email" [value]="auth.me()?.email ?? ''" disabled />
            </app-field>
            <app-field label="Role">
              <input [value]="humanise(auth.me()?.role ?? '')" disabled />
            </app-field>
            <app-field label="Time zone" hint="Appointment times are shown in this zone.">
              <input [(ngModel)]="timeZone" name="tz" />
            </app-field>
            <app-field label="Country">
              <input [(ngModel)]="country" name="country" maxlength="2" />
            </app-field>
            <app-field label="Phone" optional hint="Used for reminders if you enable SMS.">
              <input [(ngModel)]="phoneNumber" name="phone" placeholder="+33…" />
            </app-field>
            <app-field label="Date of birth">
              <input [value]="date(auth.me()?.dateOfBirth)" disabled />
            </app-field>
          </div>
          <div class="row" style="margin-top: var(--s-4)">
            <app-button variant="primary" [busy]="savingProfile()" (click)="saveProfile()">
              Save changes
            </app-button>
            @if (auth.me()?.phoneNumber && !auth.me()?.phoneVerified) {
              <app-button icon="ShieldCheck" (click)="requestOtp()">Verify phone</app-button>
            }
            @if (auth.me()?.phoneVerified) {
              <app-badge tone="positive">Phone verified</app-badge>
            }
          </div>

          @if (otpSent()) {
            <div class="notice notice-accent" style="margin-top: var(--s-4)">
              <app-icon name="MessageSquare" [size]="16" />
              <div class="grow">
                <p class="strong">Enter the code we sent.</p>
                <p class="caption">
                  In this demo nothing is sent by SMS — the code is written to the demo outbox.
                </p>
                <div class="row" style="margin-top: var(--s-3)">
                  <input [(ngModel)]="otp" name="otp" placeholder="123456" style="max-width:140px" />
                  <app-button variant="primary" size="sm" (click)="verifyOtp()">Verify</app-button>
                </div>
              </div>
            </div>
          }
        </app-card>

        <!-- consents -->
        <app-card>
          <app-card-head
            title="What you have agreed to"
            icon="FileCheck"
            subtitle="Each of these can be withdrawn, and withdrawal takes effect immediately."
          />
          <div class="stack">
            @for (item of optionalConsents; track item.type) {
              <div class="consent">
                <div class="grow">
                  <p class="strong">{{ item.title }}</p>
                  <p class="small muted">{{ item.explains }}</p>
                  @if (granted(item.type)) {
                    <p class="caption">Granted {{ date(grantedAt(item.type)) }}</p>
                  }
                </div>
                <app-toggle
                  [checked]="granted(item.type)"
                  [label]="item.title"
                  [changed]="consentChanged(item.type)"
                />
              </div>
            }
          </div>

          <div class="divider"></div>
          <p class="eyebrow">Required</p>
          <div class="row wrap" style="margin-top: var(--s-2)">
            @for (consent of requiredConsents(); track consent.type) {
              <app-badge tone="neutral">
                <app-icon name="Check" [size]="13" />
                {{ humanise(consent.type) }} · {{ consent.version }}
              </app-badge>
            }
          </div>
          <p class="caption" style="margin-top: var(--s-3)">
            These cannot be withdrawn while the account exists — erasing the account is the way to
            withdraw them.
          </p>
        </app-card>

        <!-- notifications -->
        <app-card>
          <app-card-head
            title="Notifications"
            icon="Bell"
            subtitle="In-app notifications for safety matters cannot be switched off."
          />
          @if (preferences().length) {
            <table class="prefs">
              <thead>
                <tr>
                  <th>Type</th>
                  @for (channel of channels; track channel) {
                    <th>{{ humanise(channel) }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (type of preferenceTypes(); track type) {
                  <tr>
                    <td class="small strong">{{ humanise(type) }}</td>
                    @for (channel of channels; track channel) {
                      <td>
                        <app-toggle
                          [checked]="enabled(type, channel)"
                          [label]="type + ' ' + channel"
                          [changed]="preferenceChanged(type, channel)"
                        />
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          } @else {
            <p class="muted small">No preferences set — everything is on by default.</p>
          }
        </app-card>

        <!-- data rights -->
        <app-card>
          <app-card-head
            title="Your data"
            icon="Download"
            subtitle="Export everything, or close the account for good."
          />

          <div class="row-between">
            <div>
              <p class="strong">Export my data</p>
              <p class="small muted">
                Everything the platform holds about you, including a log of who has accessed it.
                Built when you ask and never stored.
              </p>
            </div>
            <app-button icon="Download" [busy]="exporting()" (click)="exportData()">
              Export
            </app-button>
          </div>

          @if (exported(); as payload) {
            <div class="notice notice-accent" style="margin-top: var(--s-4)">
              <app-icon name="FileText" [size]="18" />
              <div class="grow">
                <p class="strong">Export ready — {{ dateTime(payload.generatedAt) }}</p>
                <p class="small">
                  {{ sectionSummary(payload) }}
                </p>
                <ul class="excluded">
                  @for (line of payload.notIncluded; track line) {
                    <li class="caption">{{ line }}</li>
                  }
                </ul>
                <app-button
                  size="sm"
                  variant="tinted"
                  icon="Download"
                  (click)="download(payload)"
                  style="margin-top: var(--s-3)"
                >
                  Download JSON
                </app-button>
              </div>
            </div>
          }

          <div class="divider"></div>

          <div class="row-between">
            <div>
              <p class="strong">Close my account</p>
              <p class="small muted">
                Your writing, your AI data and your uploads are deleted, and your account is
                anonymised. Some records are kept — you will be told exactly which.
              </p>
            </div>
            <app-button variant="danger-quiet" icon="Trash2" (click)="confirmErase.set(true)">
              Erase account
            </app-button>
          </div>

          @if (erasureResult(); as result) {
            <div class="notice" style="margin-top: var(--s-4)">
              <div>
                <p class="strong">Account erased.</p>
                <p class="small">Kept, and why:</p>
                <ul class="excluded">
                  @for (line of result.retained; track line) {
                    <li class="caption">{{ line }}</li>
                  }
                </ul>
              </div>
            </div>
          }
        </app-card>
      </div>
    </div>

    @if (confirmErase()) {
      <app-confirm
        title="Erase this account?"
        message="Your journal, check-ins, goals, uploads and everything the AI built from them are deleted. Your account is anonymised and you will be signed out."
        consequence="This cannot be undone. Export your data first if you want a copy."
        confirmLabel="Erase everything"
        [busy]="erasing()"
        (confirmed)="erase()"
        (cancelled)="confirmErase.set(false)"
      />
    }
  `,
  styles: `
    .consent {
      display: flex;
      align-items: flex-start;
      gap: var(--s-5);
      padding: var(--s-4);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .prefs {
      width: 100%;
      border-collapse: collapse;
    }
    .prefs th {
      text-align: left;
      font-size: var(--t-caption);
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ink-tertiary);
      font-weight: 600;
      padding-bottom: var(--s-2);
    }
    .prefs td {
      padding: var(--s-2) var(--s-3) var(--s-2) 0;
      border-top: 1px solid var(--line);
    }
    .excluded {
      margin-top: var(--s-2);
      display: flex;
      flex-direction: column;
      gap: var(--s-1);
      list-style: disc;
      padding-left: var(--s-4);
    }
  `,
})
export class Account {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  protected readonly auth = inject(Auth);

  protected readonly humanise = humanise;
  protected readonly date = date;
  protected readonly dateTime = dateTime;
  protected readonly optionalConsents = OPTIONAL_CONSENTS;
  protected readonly channels: Preference['channel'][] = ['IN_APP', 'EMAIL', 'SMS'];

  protected timeZone = '';
  protected country = '';
  protected phoneNumber = '';
  protected otp = '';

  protected readonly consents = signal<Consent[]>([]);
  protected readonly preferences = signal<Preference[]>([]);
  protected readonly savingProfile = signal(false);
  protected readonly otpSent = signal(false);
  protected readonly exporting = signal(false);
  protected readonly exported = signal<ExportPayload | null>(null);
  protected readonly confirmErase = signal(false);
  protected readonly erasing = signal(false);
  protected readonly erasureResult = signal<{ retained: string[] } | null>(null);

  protected readonly requiredConsents = computed(() =>
    this.consents().filter((c) => c.type === 'TERMS' || c.type === 'PRIVACY'),
  );

  protected readonly preferenceTypes = computed(() => [
    ...new Set(this.preferences().map((p) => p.type)),
  ]);

  constructor() {
    const me = this.auth.me();
    this.timeZone = me?.timeZone ?? '';
    this.country = me?.country ?? '';
    this.phoneNumber = me?.phoneNumber ?? '';
    this.loadConsents();
    this.api.get<Preference[]>('/me/preferences').subscribe({
      next: (list) => this.preferences.set(list),
      error: () => {},
    });
  }

  private loadConsents(): void {
    this.api.get<Consent[]>('/me/consents').subscribe({
      next: (list) => this.consents.set(list),
      error: () => {},
    });
  }

  protected granted(type: string): boolean {
    return this.consents().some((c) => c.type === type && c.active);
  }

  protected grantedAt(type: string): string | undefined {
    return this.consents().find((c) => c.type === type && c.active)?.grantedAt;
  }

  protected consentChanged(type: string): (value: boolean) => void {
    return (value) => {
      const call = value
        ? this.api.post('/me/consents', { type })
        : this.api.delete(`/me/consents/${type}`);
      call.subscribe({
        next: () => {
          this.loadConsents();
          this.toasts.success(value ? 'Consent granted.' : 'Consent withdrawn.');
        },
        error: (e) => this.toasts.error(describe(e)),
      });
    };
  }

  protected enabled(type: string, channel: string): boolean {
    return this.preferences().find((p) => p.type === type && p.channel === channel)?.enabled ?? true;
  }

  protected preferenceChanged(type: string, channel: string): (value: boolean) => void {
    return (value) => {
      const updated = this.preferences().map((p) =>
        p.type === type && p.channel === channel ? { ...p, enabled: value } : p,
      );
      this.preferences.set(updated);
      this.api.put<Preference[]>('/me/preferences', { preferences: updated }).subscribe({
        next: (list) => this.preferences.set(list),
        error: (e) => {
          this.toasts.error(describe(e));
          this.api
            .get<Preference[]>('/me/preferences')
            .subscribe({ next: (list) => this.preferences.set(list), error: () => {} });
        },
      });
    };
  }

  protected saveProfile(): void {
    this.savingProfile.set(true);
    this.api
      .patch('/me', {
        timeZone: this.timeZone,
        country: this.country,
        phoneNumber: this.phoneNumber || undefined,
      })
      .subscribe({
        next: () => {
          this.savingProfile.set(false);
          this.toasts.success('Saved.');
          this.auth.restore().subscribe();
        },
        error: (e) => {
          this.savingProfile.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected requestOtp(): void {
    this.api.post('/me/phone/otp/request').subscribe({
      next: () => {
        this.otpSent.set(true);
        this.toasts.info('Code sent to the demo outbox.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected verifyOtp(): void {
    this.api.post('/me/phone/otp/verify', { code: this.otp }).subscribe({
      next: () => {
        this.otpSent.set(false);
        this.otp = '';
        this.toasts.success('Phone verified.');
        this.auth.restore().subscribe();
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected exportData(): void {
    this.exporting.set(true);
    this.api.get<ExportPayload>('/me/export').subscribe({
      next: (payload) => {
        this.exported.set(payload);
        this.exporting.set(false);
      },
      error: (e) => {
        this.exporting.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected sectionSummary(payload: ExportPayload): string {
    const parts = Object.entries(payload.sections ?? {}).map(
      ([name, rows]) => `${rows.length} ${humanise(name).toLowerCase()}`,
    );
    return parts.length ? `Includes ${parts.join(', ')}.` : 'Nothing is held for this account yet.';
  }

  /** Handing the file over in the browser: the export is never written to a server. */
  protected download(payload: ExportPayload): void {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `theraply-export-${payload.generatedAt.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  protected erase(): void {
    this.erasing.set(true);
    this.api
      .delete<{ retained: string[] }>('/me/account', { confirmation: 'ERASE MY ACCOUNT' })
      .subscribe({
        next: (result) => {
          this.erasing.set(false);
          this.confirmErase.set(false);
          this.erasureResult.set(result);
          setTimeout(() => this.auth.logout(), 6000);
        },
        error: (e) => {
          this.erasing.set(false);
          this.confirmErase.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}
