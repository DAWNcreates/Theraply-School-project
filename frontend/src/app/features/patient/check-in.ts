import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { friendlyDay } from '../../core/format';
import { Toasts } from '../../core/toast';
import type { CheckIn } from '../../core/models';
import { Button } from '../../ui/button';
import { Field } from '../../ui/field';
import { Card, CardHead, Empty } from '../../ui/surfaces';

interface Scale {
  key: 'mood' | 'anxiety' | 'stress' | 'energy' | 'socialActivity';
  label: string;
  low: string;
  high: string;
  /** True when a high number is a good thing, which decides the colour of the trend. */
  higherIsBetter: boolean;
}

const SCALES: Scale[] = [
  { key: 'mood', label: 'Mood', low: 'Low', high: 'Good', higherIsBetter: true },
  { key: 'anxiety', label: 'Anxiety', low: 'Calm', high: 'Anxious', higherIsBetter: false },
  { key: 'stress', label: 'Stress', low: 'Relaxed', high: 'Stressed', higherIsBetter: false },
  { key: 'energy', label: 'Energy', low: 'Drained', high: 'Energetic', higherIsBetter: true },
  {
    key: 'socialActivity',
    label: 'Time with people',
    low: 'Alone',
    high: 'Sociable',
    higherIsBetter: true,
  },
];

/**
 * The daily check-in.
 *
 * <p>Sliders rather than numbers, and every scale is labelled at both ends — "7" means nothing on
 * its own, and a scale where high is good sits next to one where high is bad. The whole form is
 * optional: a partial check-in is better than a skipped one.
 */
@Component({
  selector: 'app-check-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, CardHead, Empty],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Check in</h1>
          <p>Fifteen seconds. Only what you want to answer.</p>
        </div>
      </div>

      <div class="layout">
        <app-card>
          <app-card-head
            title="How are things right now?"
            icon="Activity"
            subtitle="Your therapist sees this only if you granted them the mood scope."
          />

          <div class="stack-lg">
            @for (scale of scales; track scale.key) {
              <div class="scale">
                <div class="row-between">
                  <span class="strong small">{{ scale.label }}</span>
                  <span class="value">{{ values[scale.key] }}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="10"
                  [(ngModel)]="values[scale.key]"
                  [name]="scale.key"
                />
                <div class="row-between caption">
                  <span>{{ scale.low }}</span>
                  <span>{{ scale.high }}</span>
                </div>
              </div>
            }

            <div class="grid grid-2">
              <app-field label="Hours slept" optional>
                <input type="number" min="0" max="24" step="0.5" [(ngModel)]="sleepHours" name="sleep" />
              </app-field>
              <app-field label="Minutes of exercise" optional>
                <input type="number" min="0" max="600" [(ngModel)]="exerciseMinutes" name="exercise" />
              </app-field>
            </div>

            <app-field label="Anything to add?" optional>
              <textarea
                [(ngModel)]="note"
                name="note"
                rows="3"
                placeholder="A sentence about the day, if you want one."
              ></textarea>
            </app-field>

            <app-button variant="primary" size="lg" [busy]="saving()" (click)="save()">
              Record check-in
            </app-button>
          </div>
        </app-card>

        <app-card [pad]="false">
          <div style="padding: var(--s-5) var(--s-5) var(--s-3)">
            <h3>Recent</h3>
          </div>
          @if (!checkIns().length) {
            <app-empty icon="Activity" title="No check-ins yet" hint="The first one starts the picture." />
          } @else {
            <ul class="history">
              @for (item of checkIns().slice(0, 12); track item.checkInId) {
                <li>
                  <span class="caption day">{{ friendlyDay(item.occurredAt) }}</span>
                  <div class="bars">
                    @for (scale of scales; track scale.key) {
                      <span class="track" [title]="scale.label + ': ' + (item[scale.key] ?? '—')">
                        <span
                          class="fill"
                          [class.inverse]="!scale.higherIsBetter"
                          [style.height.%]="($any(item)[scale.key] ?? 0) * 10"
                        ></span>
                      </span>
                    }
                  </div>
                </li>
              }
            </ul>
            <p class="caption" style="padding: var(--s-3) var(--s-5) var(--s-5)">
              Bars in order: {{ scaleNames() }}.
            </p>
          }
        </app-card>
      </div>
    </div>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: 1fr 320px;
      gap: var(--s-5);
      align-items: start;
    }
    @media (max-width: 960px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    .scale input[type='range'] {
      width: 100%;
      accent-color: var(--accent);
      margin: var(--s-2) 0 2px;
    }
    .value {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      color: var(--accent-ink);
    }
    .history li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-2) var(--s-5);
      border-top: 1px solid var(--line);
    }
    .day {
      width: 74px;
      flex: none;
    }
    .bars {
      display: flex;
      gap: 4px;
      align-items: flex-end;
      height: 26px;
    }
    .track {
      width: 8px;
      height: 100%;
      background: var(--surface-sunken);
      border-radius: 2px;
      display: flex;
      align-items: flex-end;
      overflow: hidden;
    }
    .fill {
      width: 100%;
      background: var(--accent);
      border-radius: 2px;
    }
    .fill.inverse {
      background: var(--accent-line);
    }
  `,
})
export class CheckInPage {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly toasts = inject(Toasts);

  protected readonly scales = SCALES;
  protected readonly friendlyDay = friendlyDay;

  protected values: Record<Scale['key'], number> = {
    mood: 5,
    anxiety: 5,
    stress: 5,
    energy: 5,
    socialActivity: 5,
  };
  protected sleepHours: number | null = null;
  protected exerciseMinutes: number | null = null;
  protected note = '';

  protected readonly saving = signal(false);
  protected readonly checkIns = signal<CheckIn[]>([]);

  protected readonly scaleNames = computed(() => SCALES.map((s) => s.label.toLowerCase()).join(', '));

  constructor() {
    this.load();
  }

  private load(): void {
    const patientId = this.auth.me()?.id;
    if (!patientId) {
      return;
    }
    this.api.get<CheckIn[]>(`/patients/${patientId}/checkins`).subscribe({
      next: (list) =>
        this.checkIns.set([...list].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))),
      error: () => {},
    });
  }

  protected save(): void {
    this.saving.set(true);
    this.api
      .post<CheckIn>('/checkins', {
        mood: Number(this.values.mood),
        anxiety: Number(this.values.anxiety),
        stress: Number(this.values.stress),
        energy: Number(this.values.energy),
        socialActivity: Number(this.values.socialActivity),
        sleepHours: this.sleepHours ?? undefined,
        exerciseMinutes: this.exerciseMinutes ?? undefined,
        note: this.note.trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.note = '';
          this.toasts.success('Check-in recorded.');
          this.load();
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}
