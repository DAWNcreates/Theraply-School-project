import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError, describe } from '../../core/api';
import { humanise, money } from '../../core/format';
import type { Credential, SessionType, TherapistProfile } from '../../core/models';
import { APPROACHES, CONCERNS, FORMATS, GENDERS, LANGUAGES } from '../../core/vocab';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Chips, Field, Toggle } from '../../ui/field';
import { Badge, Card, CardHead, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface OwnProfile {
  profile: TherapistProfile;
  licenseNumber?: string;
  licenseAuthority?: string;
  licenseExpiresAt?: string;
  verificationStatus: string;
  maxActivePatients?: number;
}

const STATUS_WORDS: Record<
  string,
  { tone: 'positive' | 'caution' | 'critical' | 'neutral' | 'accent'; text: string }
> = {
  PENDING: {
    tone: 'caution',
    text: 'Waiting for review. Patients cannot find you until your licence is checked.',
  },
  IN_REVIEW: { tone: 'accent', text: 'Being reviewed now.' },
  VERIFIED: { tone: 'positive', text: 'Verified. Patients can find and choose you.' },
  REJECTED: {
    tone: 'critical',
    text: 'Not approved. Correct your licence details below to resubmit.',
  },
  EXPIRED: {
    tone: 'critical',
    text: 'Your licence has expired. Update its date to be reviewed again.',
  },
  SUSPENDED: { tone: 'critical', text: 'Suspended. Contact the platform team.' },
};

/**
 * How a therapist is presented, and what they offer.
 *
 * <p>Four separate saves, matching four separate API resources, because they have different
 * consequences: presentation changes are immediate, but changing licence details sends a verified
 * profile back to review. That consequence is stated next to the button that causes it.
 */
@Component({
  selector: 'app-therapist-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Chips, Toggle, Card, CardHead, Badge, Skeleton, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Profile</h1>
          <p>What patients see when they are choosing a therapist.</p>
        </div>
        @if (own(); as o) {
          <app-badge [tone]="statusOf(o.verificationStatus).tone">{{
            humanise(o.verificationStatus)
          }}</app-badge>
        }
      </div>

      @if (loading()) {
        <app-skeleton [height]="400" />
      } @else if (own(); as o) {
        <div
          class="notice"
          [class]="'notice notice-' + noticeTone(o.verificationStatus)"
          style="margin-bottom: var(--s-5)"
        >
          <app-icon name="BadgeCheck" [size]="16" />
          <span>{{ statusOf(o.verificationStatus).text }}</span>
        </div>

        <div class="stack-lg">
          <app-card>
            <app-card-head
              title="About you"
              icon="UserRound"
              subtitle="Changes appear to patients straight away."
            />
            <div class="stack">
              <div class="grid grid-2" style="gap: var(--s-4)">
                <app-field label="Name shown to patients" [error]="errors()['displayName'] ?? ''">
                  <input [(ngModel)]="displayName" name="displayName" maxlength="120" />
                </app-field>
                <app-field label="Years of experience" optional>
                  <input
                    type="number"
                    min="0"
                    max="80"
                    [(ngModel)]="yearsExperience"
                    name="years"
                  />
                </app-field>
              </div>
              <app-field
                label="About"
                optional
                hint="How you work, who you work with. Plain words help."
              >
                <textarea [(ngModel)]="bio" name="bio" rows="6" maxlength="5000"></textarea>
              </app-field>
              <app-field
                label="Gender"
                optional
                hint="Some patients ask for this. It is used for matching only if they do."
              >
                <select [(ngModel)]="gender" name="gender">
                  <option [ngValue]="null">Not stated</option>
                  @for (g of genders; track g.value) {
                    <option [ngValue]="g.value">{{ g.label }}</option>
                  }
                </select>
              </app-field>
              <div>
                <p class="label">What you help with</p>
                <app-chips
                  [options]="concerns"
                  [selected]="specializations()"
                  [changed]="setSpecializations"
                />
              </div>
              <div>
                <p class="label">Approaches</p>
                <app-chips
                  [options]="approaches"
                  [selected]="approachList()"
                  [changed]="setApproaches"
                />
              </div>
              <div>
                <p class="label">Languages you work in</p>
                <app-chips
                  [options]="languages"
                  [selected]="languageList()"
                  [changed]="setLanguages"
                />
              </div>
              <app-field
                label="People you work with"
                optional
                hint="Separate with commas: adults, couples, students."
              >
                <input [(ngModel)]="populations" name="populations" />
              </app-field>
              <div class="row" style="justify-content: flex-end">
                <app-button
                  variant="primary"
                  [busy]="saving() === 'presentation'"
                  (click)="savePresentation()"
                  >Save</app-button
                >
              </div>
            </div>
          </app-card>

          <app-card>
            <app-card-head
              title="Sessions you offer"
              icon="Tags"
              subtitle="Price is per session."
            />
            <div class="stack-sm">
              @for (t of sessionTypes(); track $index) {
                <div class="type-row">
                  <select
                    [ngModel]="t.format"
                    (ngModelChange)="patchType($index, { format: $event })"
                    aria-label="Format"
                  >
                    @for (f of formats; track f.value) {
                      <option [value]="f.value">{{ f.label }}</option>
                    }
                  </select>
                  <label class="num">
                    <input
                      type="number"
                      min="5"
                      max="480"
                      [ngModel]="t.durationMinutes"
                      (ngModelChange)="patchType($index, { durationMinutes: +$event })"
                      aria-label="Minutes"
                    />
                    <span class="caption">min</span>
                  </label>
                  <label class="num">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      [ngModel]="t.priceMinor / 100"
                      (ngModelChange)="patchType($index, { priceMinor: toMinor($event) })"
                      aria-label="Price"
                    />
                    <input
                      class="cur"
                      maxlength="3"
                      [ngModel]="t.currency"
                      (ngModelChange)="patchType($index, { currency: $event.toUpperCase() })"
                      aria-label="Currency"
                    />
                  </label>
                  <span class="caption grow">{{ money(t.priceMinor, t.currency || 'EUR') }}</span>
                  <button
                    type="button"
                    class="remove"
                    (click)="removeType($index)"
                    aria-label="Remove"
                  >
                    <app-icon name="X" [size]="14" />
                  </button>
                </div>
              } @empty {
                <p class="small muted">
                  Nothing offered yet — patients cannot book you until you add a session type.
                </p>
              }
            </div>
            <div class="row-between" style="margin-top: var(--s-4)">
              <app-button size="sm" variant="quiet" icon="Plus" (click)="addType()"
                >Add a session type</app-button
              >
              <app-button variant="primary" [busy]="saving() === 'types'" (click)="saveTypes()"
                >Save</app-button
              >
            </div>
          </app-card>

          <app-card>
            <app-card-head title="New patients" icon="UserPlus" />
            <div class="stack">
              <div class="row-between">
                <div>
                  <p class="small strong">Accepting new patients</p>
                  <p class="caption">
                    Off: you stay visible to current patients but are not recommended to new ones.
                  </p>
                </div>
                <app-toggle
                  [checked]="accepting()"
                  label="Accepting new patients"
                  [changed]="setAccepting"
                />
              </div>
              <app-field
                label="Most patients at once"
                optional
                hint="Recommendations stop when your caseload reaches this."
              >
                <input type="number" min="1" [(ngModel)]="maxActive" name="maxActive" />
              </app-field>
              <div class="row" style="justify-content: flex-end">
                <app-button
                  variant="primary"
                  [busy]="saving() === 'accepting'"
                  (click)="saveAccepting()"
                  >Save</app-button
                >
              </div>
            </div>
          </app-card>

          <app-card>
            <app-card-head
              title="Licence and credentials"
              icon="ScrollText"
              subtitle="Checked by the platform team before you are listed."
            />
            <div class="stack">
              <div class="grid grid-3" style="gap: var(--s-4)">
                <app-field label="Licence number">
                  <input [(ngModel)]="licenseNumber" name="licenseNumber" maxlength="100" />
                </app-field>
                <app-field label="Issued by">
                  <input [(ngModel)]="licenseAuthority" name="licenseAuthority" maxlength="200" />
                </app-field>
                <app-field label="Valid until">
                  <input type="date" [(ngModel)]="licenseExpiresAt" name="licenseExpiresAt" />
                </app-field>
              </div>
              <p class="label">Qualifications</p>
              @for (c of credentials(); track $index) {
                <div class="type-row">
                  <input
                    class="wide"
                    placeholder="Title"
                    [ngModel]="c.title"
                    (ngModelChange)="patchCredential($index, { title: $event })"
                    aria-label="Title"
                  />
                  <input
                    class="wide"
                    placeholder="Institution"
                    [ngModel]="c.institution"
                    (ngModelChange)="patchCredential($index, { institution: $event })"
                    aria-label="Institution"
                  />
                  <input
                    class="year"
                    type="number"
                    placeholder="Year"
                    [ngModel]="c.year"
                    (ngModelChange)="
                      patchCredential($index, { year: $event ? +$event : undefined })
                    "
                    aria-label="Year"
                  />
                  <button
                    type="button"
                    class="remove"
                    (click)="removeCredential($index)"
                    aria-label="Remove"
                  >
                    <app-icon name="X" [size]="14" />
                  </button>
                </div>
              }
              <app-button size="sm" variant="quiet" icon="Plus" (click)="addCredential()"
                >Add a qualification</app-button
              >
              @if (o.verificationStatus === 'VERIFIED') {
                <div class="notice notice-caution">
                  <app-icon name="TriangleAlert" [size]="16" />
                  <span
                    >Saving changes here sends your profile back for review. You stop appearing to
                    new patients until it is checked again.</span
                  >
                </div>
              }
              <div class="row" style="justify-content: flex-end">
                <app-button
                  variant="primary"
                  [busy]="saving() === 'credentials'"
                  (click)="saveCredentials()"
                  >Save and submit</app-button
                >
              </div>
            </div>
          </app-card>
        </div>
      }
    </div>
  `,
  styles: `
    .label {
      font-size: var(--t-small);
      font-weight: 600;
      margin-bottom: var(--s-2);
    }
    .type-row {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      flex-wrap: wrap;
    }
    .type-row input,
    .type-row select {
      height: 36px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-sm);
      padding: 0 var(--s-2);
      background: var(--surface);
      font-size: var(--t-small);
    }
    .num {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .num input {
      width: 80px;
    }
    .num .cur {
      width: 56px;
      text-transform: uppercase;
    }
    .wide {
      flex: 1;
      min-width: 160px;
    }
    .year {
      width: 90px;
    }
    .remove {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 0;
      background: var(--surface-sunken);
      color: var(--ink-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .remove:hover {
      background: var(--critical-tint);
      color: var(--critical-ink);
    }
  `,
})
export class TherapistProfilePage {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly money = money;
  protected readonly concerns = CONCERNS;
  protected readonly approaches = APPROACHES;
  protected readonly languages = LANGUAGES;
  protected readonly genders = GENDERS;
  protected readonly formats = FORMATS;

  protected readonly own = signal<OwnProfile | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal<'presentation' | 'types' | 'accepting' | 'credentials' | null>(
    null,
  );
  protected readonly errors = signal<Record<string, string>>({});

  protected displayName = '';
  protected bio = '';
  protected yearsExperience: number | null = null;
  protected gender: string | null = null;
  protected populations = '';
  protected readonly specializations = signal<string[]>([]);
  protected readonly approachList = signal<string[]>([]);
  protected readonly languageList = signal<string[]>([]);

  protected readonly sessionTypes = signal<SessionType[]>([]);
  protected readonly accepting = signal(true);
  protected maxActive: number | null = null;

  protected licenseNumber = '';
  protected licenseAuthority = '';
  protected licenseExpiresAt = '';
  protected readonly credentials = signal<Credential[]>([]);

  protected readonly setSpecializations = (v: string[]) => this.specializations.set(v);
  protected readonly setApproaches = (v: string[]) => this.approachList.set(v);
  protected readonly setLanguages = (v: string[]) => this.languageList.set(v);
  protected readonly setAccepting = (v: boolean) => this.accepting.set(v);

  constructor() {
    this.api.get<OwnProfile>('/therapists/me/profile').subscribe({
      next: (o) => {
        this.fill(o);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  private fill(o: OwnProfile): void {
    const p = o.profile;
    this.own.set(o);
    this.displayName = p.displayName ?? '';
    this.bio = p.bio ?? '';
    this.yearsExperience = p.yearsExperience ?? null;
    this.gender = p.gender ?? null;
    this.populations = (p.clientPopulations ?? []).join(', ');
    this.specializations.set(p.specializations ?? []);
    this.approachList.set(p.approaches ?? []);
    this.languageList.set(p.languages ?? []);
    this.sessionTypes.set((p.sessionTypes ?? []).map((t) => ({ ...t })));
    this.accepting.set(p.acceptingNewPatients ?? true);
    this.maxActive = o.maxActivePatients ?? null;
    this.licenseNumber = o.licenseNumber ?? '';
    this.licenseAuthority = o.licenseAuthority ?? '';
    this.licenseExpiresAt = o.licenseExpiresAt ?? '';
    this.credentials.set((p.credentials ?? []).map((c) => ({ ...c })));
  }

  protected statusOf(status: string) {
    return STATUS_WORDS[status] ?? { tone: 'neutral' as const, text: humanise(status) };
  }

  protected noticeTone(status: string): string {
    const tone = this.statusOf(status).tone;
    return tone === 'positive' || tone === 'accent' ? 'accent' : tone;
  }

  protected toMinor(value: string | number): number {
    return Math.round(Number(value || 0) * 100);
  }

  protected patchType(index: number, change: Partial<SessionType>): void {
    this.sessionTypes.update((list) => list.map((t, i) => (i === index ? { ...t, ...change } : t)));
  }

  protected addType(): void {
    this.sessionTypes.update((list) => [
      ...list,
      { format: 'VIDEO', durationMinutes: 50, priceMinor: 6000, currency: 'EUR' },
    ]);
  }

  protected removeType(index: number): void {
    this.sessionTypes.update((list) => list.filter((_, i) => i !== index));
  }

  protected patchCredential(index: number, change: Partial<Credential>): void {
    this.credentials.update((list) => list.map((c, i) => (i === index ? { ...c, ...change } : c)));
  }

  protected addCredential(): void {
    this.credentials.update((list) => [...list, { title: '' }]);
  }

  protected removeCredential(index: number): void {
    this.credentials.update((list) => list.filter((_, i) => i !== index));
  }

  protected savePresentation(): void {
    this.save(
      'presentation',
      '/therapists/me/profile',
      {
        displayName: this.displayName.trim(),
        bio: this.bio.trim() || null,
        photoRef: this.own()?.profile.photoRef ?? null,
        yearsExperience:
          this.yearsExperience === null || (this.yearsExperience as unknown) === ''
            ? null
            : Number(this.yearsExperience),
        gender: this.gender,
        specializations: this.specializations(),
        approaches: this.approachList(),
        languages: this.languageList(),
        clientPopulations: this.populations
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
      'Profile saved.',
    );
  }

  protected saveTypes(): void {
    this.save(
      'types',
      '/therapists/me/session-types',
      { sessionTypes: this.sessionTypes() },
      'Session types saved.',
    );
  }

  protected saveAccepting(): void {
    this.save(
      'accepting',
      '/therapists/me/accepting-patients',
      {
        acceptingNewPatients: this.accepting(),
        maxActivePatients:
          this.maxActive === null || (this.maxActive as unknown) === ''
            ? null
            : Number(this.maxActive),
      },
      'Saved.',
    );
  }

  protected saveCredentials(): void {
    this.save(
      'credentials',
      '/therapists/me/credentials',
      {
        licenseNumber: this.licenseNumber.trim() || null,
        licenseAuthority: this.licenseAuthority.trim() || null,
        licenseExpiresAt: this.licenseExpiresAt || null,
        credentials: this.credentials()
          .filter((c) => c.title?.trim())
          .map((c) => ({
            title: c.title.trim(),
            institution: c.institution?.trim() || null,
            year: c.year ?? null,
          })),
      },
      'Submitted for review.',
    );
  }

  private save(
    kind: 'presentation' | 'types' | 'accepting' | 'credentials',
    path: string,
    body: unknown,
    message: string,
  ): void {
    this.saving.set(kind);
    this.errors.set({});
    this.api.put<OwnProfile>(path, body).subscribe({
      next: (o) => {
        this.saving.set(null);
        this.fill(o);
        this.toasts.success(message);
      },
      error: (e) => {
        this.saving.set(null);
        if (e instanceof ApiError) this.errors.set(e.fieldErrors);
        this.toasts.error(describe(e));
      },
    });
  }
}
