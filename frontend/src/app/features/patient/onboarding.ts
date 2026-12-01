import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Toasts } from '../../core/toast';
import type { PatientProfile } from '../../core/models';
import {
  AGE_RANGES,
  APPROACHES,
  COMMUNICATION_STYLES,
  CONCERNS,
  FORMATS,
  FORMAT_HINTS,
  GENDERS,
  LANGUAGES,
  THERAPY_GOALS,
} from '../../core/vocab';
import { Button } from '../../ui/button';
import { Chips, Field } from '../../ui/field';
import { Card } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

type Step =
  | 'ABOUT_YOU'
  | 'CONCERNS'
  | 'GOALS'
  | 'THERAPIST_PREFERENCES'
  | 'SESSION_PREFERENCES'
  | 'CULTURAL_CONTEXT';

const STEPS: { key: Step; title: string; blurb: string }[] = [
  { key: 'ABOUT_YOU', title: 'About you', blurb: 'Just enough to match you sensibly.' },
  {
    key: 'CONCERNS',
    title: "What's going on",
    blurb: 'Pick what fits. You can be as brief or as specific as you like.',
  },
  { key: 'GOALS', title: 'What you want from this', blurb: 'What would make this worth doing?' },
  {
    key: 'THERAPIST_PREFERENCES',
    title: 'Who you want to talk to',
    blurb: 'Tell us what matters and how much it matters.',
  },
  {
    key: 'SESSION_PREFERENCES',
    title: 'How you want to meet',
    blurb: 'You can change this later for any individual session.',
  },
  {
    key: 'CULTURAL_CONTEXT',
    title: 'Anything else',
    blurb: 'Entirely optional, and stored separately with extra protection.',
  },
];

/**
 * Patient onboarding.
 *
 * <p>Each step saves as you go, so closing the tab loses nothing, and the last step is genuinely
 * optional — it asks about cultural and religious context, which is special-category data under
 * the backend's model. That step therefore says what it is for and requires an explicit opt-in
 * before anything is stored, rather than collecting it because a form had room.
 */
@Component({
  selector: 'app-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Chips, Card, Icon],
  template: `
    <div class="wrap">
      <div class="progress">
        @for (step of steps; track step.key; let i = $index) {
          <span class="tick" [class.done]="i < index()" [class.on]="i === index()"></span>
        }
      </div>

      <app-card class="rise">
        <p class="eyebrow">Step {{ index() + 1 }} of {{ steps.length }}</p>
        <h1>{{ current().title }}</h1>
        <p class="muted" style="margin-top: var(--s-2)">{{ current().blurb }}</p>

        <div class="body">
          @switch (current().key) {
            @case ('ABOUT_YOU') {
              <app-field label="Your age range" hint="Used for matching, never shown publicly.">
                <select [(ngModel)]="ageRange" name="age">
                  <option value="">Select…</option>
                  @for (option of ageRanges; track option.value) {
                    <option [value]="option.value">{{ option.label }}</option>
                  }
                </select>
              </app-field>
            }

            @case ('CONCERNS') {
              <p class="small strong" style="margin-bottom: var(--s-3)">
                What would you like help with?
              </p>
              <app-chips [options]="concerns" [selected]="selectedConcerns()" [changed]="setConcerns" />
              <div style="margin-top: var(--s-5)">
                <app-field
                  label="In your own words"
                  optional
                  hint="A sentence or two. This is used to find therapists who write about similar things."
                >
                  <textarea
                    [(ngModel)]="goalNotes"
                    name="notes"
                    rows="4"
                    placeholder="What has been going on, and what you hope changes."
                  ></textarea>
                </app-field>
              </div>
            }

            @case ('GOALS') {
              <app-chips [options]="therapyGoals" [selected]="selectedGoals()" [changed]="setGoals" />
            }

            @case ('THERAPIST_PREFERENCES') {
              <div class="stack-lg">
                <div>
                  <p class="small strong" style="margin-bottom: var(--s-3)">Languages</p>
                  <app-chips
                    [options]="languages"
                    [selected]="selectedLanguages()"
                    [changed]="setLanguages"
                  />
                  <div style="margin-top: var(--s-3); max-width: 280px">
                    <app-field label="How important is language?">
                      <select [(ngModel)]="languageStrength" name="langStrength">
                        <option value="MUST">Must speak it</option>
                        <option value="PREFER">Prefer, but flexible</option>
                        <option value="NONE">Does not matter</option>
                      </select>
                    </app-field>
                  </div>
                </div>

                <div>
                  <p class="small strong" style="margin-bottom: var(--s-3)">Therapist's gender</p>
                  <app-chips [options]="genders" [selected]="selectedGender()" [changed]="setGender" single />
                  <div style="margin-top: var(--s-3); max-width: 280px">
                    <app-field label="How important is that?">
                      <select [(ngModel)]="genderStrength" name="genderStrength">
                        <option value="MUST">Must be</option>
                        <option value="PREFER">Prefer</option>
                        <option value="NONE">Does not matter</option>
                      </select>
                    </app-field>
                  </div>
                </div>

                <div>
                  <p class="small strong" style="margin-bottom: var(--s-3)">
                    Ways of working you have found helpful
                  </p>
                  <app-chips
                    [options]="approaches"
                    [selected]="selectedApproaches()"
                    [changed]="setApproaches"
                  />
                  <p class="caption" style="margin-top: var(--s-2)">
                    No idea? Leave it blank — most people do.
                  </p>
                </div>
              </div>
            }

            @case ('SESSION_PREFERENCES') {
              <div class="stack-lg">
                <div>
                  <p class="small strong" style="margin-bottom: var(--s-3)">Session format</p>
                  <div class="formats">
                    @for (option of formats; track option.value) {
                      <button
                        type="button"
                        class="format"
                        [class.on]="selectedFormats().includes(option.value)"
                        (click)="toggleFormat(option.value)"
                      >
                        <app-icon
                          [name]="
                            option.value === 'VIDEO'
                              ? 'Video'
                              : option.value === 'AUDIO'
                                ? 'Phone'
                                : 'MessageCircle'
                          "
                          [size]="20"
                        />
                        <span class="strong small">{{ option.label }}</span>
                        <span class="caption">{{ formatHints[option.value] }}</span>
                      </button>
                    }
                  </div>
                </div>

                <div style="max-width: 320px">
                  <app-field
                    label="How would you like your therapist to communicate?"
                    optional
                  >
                    <select [(ngModel)]="communicationStyle" name="style">
                      <option value="">No preference</option>
                      @for (option of communicationStyles; track option.value) {
                        <option [value]="option.value">{{ option.label }}</option>
                      }
                    </select>
                  </app-field>
                </div>
              </div>
            }

            @case ('CULTURAL_CONTEXT') {
              <div class="notice notice-accent">
                <app-icon name="ShieldCheck" [size]="18" />
                <div>
                  <p class="strong">This step is optional and treated differently.</p>
                  <p>
                    Cultural and religious context counts as special-category data. It is encrypted
                    separately, excluded from analytics, and used for matching only if you tick the
                    box below. Skipping this changes nothing else.
                  </p>
                </div>
              </div>

              <label class="opt-in">
                <input type="checkbox" [(ngModel)]="specialCategoryOptIn" name="optIn" />
                <span class="small">Use this to help match me with a therapist.</span>
              </label>

              @if (specialCategoryOptIn) {
                <div class="stack" style="margin-top: var(--s-4)">
                  <app-field label="Cultural background or context" optional>
                    <textarea [(ngModel)]="culturalPreferences" name="cultural" rows="3"></textarea>
                  </app-field>
                  <app-field label="Religious or spiritual considerations" optional>
                    <textarea
                      [(ngModel)]="religiousConsiderations"
                      name="religious"
                      rows="3"
                    ></textarea>
                  </app-field>
                </div>
              }
            }
          }
        </div>

        <div class="actions">
          @if (index() > 0) {
            <app-button variant="quiet" icon="ArrowLeft" (click)="back()">Back</app-button>
          }
          <span class="grow"></span>
          @if (current().key === 'CULTURAL_CONTEXT') {
            <app-button variant="quiet" (click)="finish(true)">Skip</app-button>
          }
          <app-button
            variant="primary"
            [busy]="busy()"
            [iconTrailing]="last() ? '' : 'ArrowRight'"
            (click)="next()"
          >
            {{ last() ? 'Finish' : 'Continue' }}
          </app-button>
        </div>
      </app-card>
    </div>
  `,
  styles: `
    .wrap {
      max-width: 720px;
      margin: 0 auto;
      padding: var(--s-8) var(--s-5) var(--s-16);
    }
    .progress {
      display: flex;
      gap: var(--s-2);
      margin-bottom: var(--s-5);
    }
    .tick {
      height: 4px;
      flex: 1;
      border-radius: var(--r-pill);
      background: var(--line);
      transition: background var(--base) var(--ease);
    }
    .tick.done {
      background: var(--accent-line);
    }
    .tick.on {
      background: var(--accent);
    }
    .body {
      margin: var(--s-6) 0 var(--s-8);
      min-height: 220px;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      border-top: 1px solid var(--line);
      padding-top: var(--s-5);
    }
    .formats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: var(--s-3);
    }
    .format {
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
    }
    .format app-icon {
      margin-bottom: var(--s-2);
    }
    .format.on {
      border-color: var(--accent);
      background: var(--accent-wash);
      color: var(--accent-ink);
    }
    .opt-in {
      display: flex;
      gap: var(--s-3);
      align-items: center;
      margin-top: var(--s-4);
      cursor: pointer;
    }
    .opt-in input {
      width: 18px;
      height: 18px;
      accent-color: var(--accent);
    }
  `,
})
export class Onboarding {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  protected readonly steps = STEPS;
  protected readonly ageRanges = AGE_RANGES;
  protected readonly concerns = CONCERNS;
  protected readonly therapyGoals = THERAPY_GOALS;
  protected readonly approaches = APPROACHES;
  protected readonly formats = FORMATS;
  protected readonly genders = GENDERS;
  protected readonly languages = LANGUAGES;
  protected readonly communicationStyles = COMMUNICATION_STYLES;
  protected readonly formatHints = FORMAT_HINTS;

  protected readonly index = signal(0);
  protected readonly busy = signal(false);

  protected readonly current = computed(() => this.steps[this.index()]);
  protected readonly last = computed(() => this.index() === this.steps.length - 1);

  // --- answers ---
  protected ageRange = '';
  protected goalNotes = '';
  protected languageStrength = 'PREFER';
  protected genderStrength = 'NONE';
  protected communicationStyle = '';
  protected specialCategoryOptIn = false;
  protected culturalPreferences = '';
  protected religiousConsiderations = '';

  protected readonly selectedConcerns = signal<string[]>([]);
  protected readonly selectedGoals = signal<string[]>([]);
  protected readonly selectedApproaches = signal<string[]>([]);
  protected readonly selectedFormats = signal<string[]>(['VIDEO']);
  protected readonly selectedLanguages = signal<string[]>(['en']);
  protected readonly selectedGender = signal<string[]>([]);

  protected readonly setConcerns = (v: string[]) => this.selectedConcerns.set(v);
  protected readonly setGoals = (v: string[]) => this.selectedGoals.set(v);
  protected readonly setApproaches = (v: string[]) => this.selectedApproaches.set(v);
  protected readonly setLanguages = (v: string[]) => this.selectedLanguages.set(v);
  protected readonly setGender = (v: string[]) => this.selectedGender.set(v);

  constructor() {
    // Resume where they left off rather than starting again.
    this.api.get<PatientProfile>('/patients/me/profile').subscribe({
      next: (profile) => {
        this.hydrate(profile);
        const remaining = profile.remainingSteps ?? [];
        const firstUnfinished = this.steps.findIndex((s) => remaining.includes(s.key));
        this.index.set(firstUnfinished === -1 ? 0 : firstUnfinished);
      },
      error: () => {},
    });
  }

  private hydrate(profile: PatientProfile): void {
    this.ageRange = profile.ageRange ?? '';
    this.goalNotes = profile.goalNotes ?? '';
    this.languageStrength = profile.languageStrength ?? 'PREFER';
    this.genderStrength = profile.genderStrength ?? 'NONE';
    this.communicationStyle = profile.communicationStyle ?? '';
    this.specialCategoryOptIn = profile.specialCategoryOptIn ?? false;
    this.culturalPreferences = profile.culturalPreferences ?? '';
    this.religiousConsiderations = profile.religiousConsiderations ?? '';
    this.selectedConcerns.set(profile.concerns ?? []);
    this.selectedGoals.set(profile.goals ?? []);
    this.selectedApproaches.set(profile.preferredApproaches ?? []);
    this.selectedFormats.set(profile.preferredFormats ?? ['VIDEO']);
    this.selectedLanguages.set(profile.preferredLanguages ?? ['en']);
    this.selectedGender.set(profile.preferredTherapistGender ? [profile.preferredTherapistGender] : []);
  }

  protected toggleFormat(value: string): void {
    const current = this.selectedFormats();
    this.selectedFormats.set(
      current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
    );
  }

  protected back(): void {
    this.index.update((i) => Math.max(0, i - 1));
  }

  protected next(): void {
    this.busy.set(true);
    this.api
      .patch<PatientProfile>(`/patients/me/onboarding/${this.current().key}`, this.payload())
      .subscribe({
        next: () => {
          this.busy.set(false);
          if (this.last()) {
            this.finish(false);
          } else {
            this.index.update((i) => i + 1);
          }
        },
        error: (e) => {
          this.busy.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected finish(skipped: boolean): void {
    this.busy.set(true);
    this.api.post<PatientProfile>('/patients/me/onboarding/complete').subscribe({
      next: () => {
        this.busy.set(false);
        this.toasts.success(skipped ? 'All set.' : 'Thanks — that is everything.');
        void this.router.navigate(['/app/care']);
      },
      error: (e) => {
        this.busy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  /** Only the fields belonging to the current step; the backend reads nothing else. */
  private payload(): Record<string, unknown> {
    switch (this.current().key) {
      case 'ABOUT_YOU':
        return { ageRange: this.ageRange || undefined };
      case 'CONCERNS':
        return {
          concerns: this.selectedConcerns(),
          goalNotes: this.goalNotes.trim() || undefined,
        };
      case 'GOALS':
        return { goals: this.selectedGoals() };
      case 'THERAPIST_PREFERENCES':
        return {
          languages: this.selectedLanguages(),
          languageStrength: this.languageStrength,
          preferredGender: this.selectedGender()[0],
          genderStrength: this.selectedGender().length ? this.genderStrength : 'NONE',
          approaches: this.selectedApproaches(),
        };
      case 'SESSION_PREFERENCES':
        return {
          formats: this.selectedFormats(),
          communicationStyle: this.communicationStyle || undefined,
        };
      case 'CULTURAL_CONTEXT':
        return {
          specialCategoryOptIn: this.specialCategoryOptIn,
          culturalPreferences: this.specialCategoryOptIn
            ? this.culturalPreferences.trim() || undefined
            : undefined,
          religiousConsiderations: this.specialCategoryOptIn
            ? this.religiousConsiderations.trim() || undefined
            : undefined,
        };
    }
  }
}
