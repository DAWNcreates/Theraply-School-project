import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { dateTime, fromLocalInput, humanise } from '../../core/format';
import { FORMATS } from '../../core/vocab';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Field, Toggle } from '../../ui/field';
import { Badge, Card, CardHead, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

type Day = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

interface Rule {
  dayOfWeek: Day;
  startLocalTime: string;
  endLocalTime: string;
  slotMinutes: number;
  bufferMinutes: number;
  formats: string[];
  validFrom?: string | null;
  validTo?: string | null;
}

interface Exception {
  id: string;
  startsAt: string;
  endsAt: string;
  kind: 'BLOCK' | 'EXTRA';
  note?: string;
}

interface Policy {
  autoConfirm: boolean;
  minNoticeMinutes?: number | null;
  cancellationWindowMinutes?: number | null;
  maxReschedules?: number | null;
}

const DAYS: Day[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

/**
 * When patients can book.
 *
 * <p>The weekly pattern is written in the therapist's own local time and resolved per date in
 * their zone, so "Tuesdays 9 to 12" stays 9 to 12 across a daylight-saving change. It is saved as
 * a whole — the API replaces the pattern rather than patching it — so the page edits a draft and
 * says when there are unsaved changes.
 */
@Component({
  selector: 'app-availability',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Toggle, Card, CardHead, Badge, Skeleton, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Availability</h1>
          <p>Your weekly pattern, in your own time zone{{ zone() ? ' (' + zone() + ')' : '' }}.</p>
        </div>
      </div>

      @if (loading()) {
        <app-skeleton [height]="320" />
      } @else {
        <div class="stack-lg">
          <app-card>
            <app-card-head
              title="Weekly pattern"
              icon="CalendarRange"
              subtitle="Patients see openings cut from these windows."
            >
              @if (dirty()) {
                <app-badge tone="caution">Unsaved</app-badge>
              }
              <app-button
                size="sm"
                variant="primary"
                [busy]="saving() === 'rules'"
                [disabled]="!dirty()"
                (click)="saveRules()"
              >
                Save pattern
              </app-button>
            </app-card-head>

            <div class="week">
              @for (day of days; track day) {
                <div class="day">
                  <div class="day-name">
                    <span class="strong small">{{ humanise(day) }}</span>
                    <button
                      type="button"
                      class="add"
                      (click)="addRule(day)"
                      [attr.aria-label]="'Add a window on ' + humanise(day)"
                    >
                      <app-icon name="Plus" [size]="14" />
                    </button>
                  </div>
                  <div class="windows">
                    @for (rule of rulesFor(day); track $index) {
                      <div class="window">
                        <input
                          type="time"
                          [ngModel]="hhmm(rule.startLocalTime)"
                          (ngModelChange)="patch(rule, { startLocalTime: $event })"
                          aria-label="Start"
                        />
                        <span class="muted">–</span>
                        <input
                          type="time"
                          [ngModel]="hhmm(rule.endLocalTime)"
                          (ngModelChange)="patch(rule, { endLocalTime: $event })"
                          aria-label="End"
                        />
                        <label class="num">
                          <input
                            type="number"
                            min="5"
                            max="480"
                            [ngModel]="rule.slotMinutes"
                            (ngModelChange)="patch(rule, { slotMinutes: +$event })"
                          />
                          <span class="caption">min</span>
                        </label>
                        <label class="num">
                          <input
                            type="number"
                            min="0"
                            max="240"
                            [ngModel]="rule.bufferMinutes"
                            (ngModelChange)="patch(rule, { bufferMinutes: +$event })"
                          />
                          <span class="caption">gap</span>
                        </label>
                        <div class="formats">
                          @for (f of formats; track f.value) {
                            <button
                              type="button"
                              class="fmt"
                              [class.on]="rule.formats.includes(f.value)"
                              (click)="toggleFormat(rule, f.value)"
                            >
                              {{ f.label }}
                            </button>
                          }
                        </div>
                        <button
                          type="button"
                          class="remove"
                          (click)="removeRule(rule)"
                          aria-label="Remove window"
                        >
                          <app-icon name="X" [size]="14" />
                        </button>
                      </div>
                    } @empty {
                      <span class="caption">Not working</span>
                    }
                  </div>
                </div>
              }
            </div>
            @if (problem()) {
              <p class="notice notice-caution" style="margin-top: var(--s-4)">{{ problem() }}</p>
            }
          </app-card>

          <div class="grid grid-2">
            <app-card>
              <app-card-head
                title="Time off and extra time"
                icon="CalendarX2"
                subtitle="Overrides the weekly pattern."
              />
              <div class="stack-sm">
                @for (e of exceptions(); track e.id) {
                  <div class="exception">
                    <app-badge [tone]="e.kind === 'BLOCK' ? 'neutral' : 'accent'">{{
                      e.kind === 'BLOCK' ? 'Blocked' : 'Extra'
                    }}</app-badge>
                    <div class="grow">
                      <p class="small">{{ dateTime(e.startsAt) }} → {{ dateTime(e.endsAt) }}</p>
                      @if (e.note) {
                        <p class="caption">{{ e.note }}</p>
                      }
                    </div>
                    <button
                      type="button"
                      class="remove"
                      (click)="removeException(e)"
                      aria-label="Remove"
                    >
                      <app-icon name="Trash2" [size]="14" />
                    </button>
                  </div>
                } @empty {
                  <p class="small muted">None.</p>
                }
              </div>
              <hr class="divider" />
              <div class="stack">
                <div class="grid grid-2" style="gap: var(--s-3)">
                  <app-field label="From">
                    <input type="datetime-local" [(ngModel)]="exStart" name="exStart" />
                  </app-field>
                  <app-field label="Until">
                    <input type="datetime-local" [(ngModel)]="exEnd" name="exEnd" />
                  </app-field>
                </div>
                <app-field label="Kind">
                  <select [(ngModel)]="exKind" name="exKind">
                    <option value="BLOCK">Block out — not available</option>
                    <option value="EXTRA">Extra — available outside the pattern</option>
                  </select>
                </app-field>
                <app-field label="Note" optional hint="For you only; patients never see it.">
                  <input [(ngModel)]="exNote" name="exNote" maxlength="500" />
                </app-field>
                <div class="row" style="justify-content: flex-end">
                  <app-button
                    size="sm"
                    variant="tinted"
                    [busy]="saving() === 'exception'"
                    [disabled]="!exStart || !exEnd"
                    (click)="addException()"
                  >
                    Add
                  </app-button>
                </div>
              </div>
            </app-card>

            <app-card>
              <app-card-head
                title="Booking rules"
                icon="Settings2"
                subtitle="Leave a limit empty to use the platform default."
              />
              <div class="stack">
                <div class="row-between">
                  <div>
                    <p class="small strong">Confirm bookings automatically</p>
                    <p class="caption">Off: each request waits for you to accept it.</p>
                  </div>
                  <app-toggle
                    [checked]="policy().autoConfirm"
                    label="Confirm automatically"
                    [changed]="setAutoConfirm"
                  />
                </div>
                <app-field
                  label="Minimum notice"
                  hint="Hours before a session that it can still be booked."
                  optional
                >
                  <input type="number" min="0" max="336" [(ngModel)]="noticeHours" name="notice" />
                </app-field>
                <app-field
                  label="Cancellation window"
                  hint="Hours before a session after which a patient can no longer cancel."
                  optional
                >
                  <input type="number" min="0" max="336" [(ngModel)]="cancelHours" name="cancel" />
                </app-field>
                <app-field label="Moves allowed per session" optional>
                  <input type="number" min="0" max="20" [(ngModel)]="maxMoves" name="moves" />
                </app-field>
                <div class="row" style="justify-content: flex-end">
                  <app-button
                    size="sm"
                    variant="primary"
                    [busy]="saving() === 'policy'"
                    (click)="savePolicy()"
                    >Save rules</app-button
                  >
                </div>
              </div>
            </app-card>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .week {
      display: flex;
      flex-direction: column;
    }
    .day {
      display: grid;
      grid-template-columns: 140px 1fr;
      gap: var(--s-3);
      padding: var(--s-3) 0;
      border-top: 1px solid var(--line);
      align-items: start;
    }
    @media (max-width: 720px) {
      .day {
        grid-template-columns: 1fr;
      }
    }
    .day-name {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 6px;
    }
    .add,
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
      flex: none;
    }
    .add:hover {
      background: var(--accent-tint);
      color: var(--accent-ink);
    }
    .remove:hover {
      background: var(--critical-tint);
      color: var(--critical-ink);
    }
    .windows {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
      padding-top: 6px;
    }
    .window {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      flex-wrap: wrap;
    }
    .window input {
      height: 32px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-sm);
      padding: 0 var(--s-2);
      background: var(--surface);
      font-size: var(--t-small);
      font-variant-numeric: tabular-nums;
    }
    .num {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .num input {
      width: 62px;
    }
    .formats {
      display: inline-flex;
      gap: 4px;
    }
    .fmt {
      height: 28px;
      padding: 0 var(--s-2);
      border-radius: var(--r-pill);
      border: 1px solid var(--line-strong);
      background: var(--surface);
      font-size: var(--t-caption);
      color: var(--ink-secondary);
      cursor: pointer;
    }
    .fmt.on {
      background: var(--accent-tint);
      border-color: var(--accent-line);
      color: var(--accent-ink);
    }
    .exception {
      display: flex;
      align-items: center;
      gap: var(--s-3);
    }
  `,
})
export class Availability {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly days = DAYS;
  protected readonly formats = FORMATS;
  protected readonly humanise = humanise;
  protected readonly dateTime = dateTime;
  private readonly auth = inject(Auth);
  protected readonly zone = computed(() => this.auth.me()?.timeZone ?? '');

  protected readonly rules = signal<Rule[]>([]);
  protected readonly exceptions = signal<Exception[]>([]);
  protected readonly policy = signal<Policy>({ autoConfirm: true });
  protected readonly loading = signal(true);
  protected readonly dirty = signal(false);
  protected readonly saving = signal<'rules' | 'exception' | 'policy' | null>(null);

  protected exStart = '';
  protected exEnd = '';
  protected exKind: 'BLOCK' | 'EXTRA' = 'BLOCK';
  protected exNote = '';
  protected noticeHours: number | null = null;
  protected cancelHours: number | null = null;
  protected maxMoves: number | null = null;

  /** Obvious mistakes, caught before the round trip. */
  protected readonly problem = computed(() => {
    for (const r of this.rules()) {
      if (this.hhmm(r.endLocalTime) <= this.hhmm(r.startLocalTime)) {
        return `A ${humanise(r.dayOfWeek)} window ends before it starts.`;
      }
      if (!r.formats.length) {
        return `A ${humanise(r.dayOfWeek)} window offers no format.`;
      }
    }
    return '';
  });

  constructor() {
    let pending = 3;
    const done = () => {
      if (--pending === 0) this.loading.set(false);
    };
    this.api.get<Rule[]>('/therapists/me/availability').subscribe({
      next: (list) => {
        this.rules.set(list);
        done();
      },
      error: done,
    });
    this.api.get<Exception[]>('/therapists/me/availability/exceptions').subscribe({
      next: (list) => {
        this.exceptions.set(sortExceptions(list));
        done();
      },
      error: done,
    });
    this.api.get<Policy>('/therapists/me/booking-policy').subscribe({
      next: (p) => {
        this.policy.set(p);
        this.noticeHours = toHours(p.minNoticeMinutes);
        this.cancelHours = toHours(p.cancellationWindowMinutes);
        this.maxMoves = p.maxReschedules ?? null;
        done();
      },
      error: done,
    });
  }

  protected rulesFor(day: Day): Rule[] {
    return this.rules()
      .filter((r) => r.dayOfWeek === day)
      .sort((a, b) => this.hhmm(a.startLocalTime).localeCompare(this.hhmm(b.startLocalTime)));
  }

  protected hhmm(value: string): string {
    return (value ?? '').slice(0, 5);
  }

  protected addRule(day: Day): void {
    const existing = this.rulesFor(day);
    const start = existing.length ? this.hhmm(existing[existing.length - 1].endLocalTime) : '09:00';
    const [h, m] = start.split(':').map(Number);
    const end = `${String(Math.min(h + 3, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    this.rules.update((list) => [
      ...list,
      {
        dayOfWeek: day,
        startLocalTime: start,
        endLocalTime: end,
        slotMinutes: 50,
        bufferMinutes: 10,
        formats: ['VIDEO'],
      },
    ]);
    this.dirty.set(true);
  }

  protected patch(rule: Rule, change: Partial<Rule>): void {
    this.rules.update((list) => list.map((r) => (r === rule ? { ...r, ...change } : r)));
    this.dirty.set(true);
  }

  protected toggleFormat(rule: Rule, format: string): void {
    const formats = rule.formats.includes(format)
      ? rule.formats.filter((f) => f !== format)
      : [...rule.formats, format];
    this.patch(rule, { formats });
  }

  protected removeRule(rule: Rule): void {
    this.rules.update((list) => list.filter((r) => r !== rule));
    this.dirty.set(true);
  }

  protected saveRules(): void {
    if (this.problem()) {
      this.toasts.error(this.problem());
      return;
    }
    this.saving.set('rules');
    const rules = this.rules().map((r) => ({
      ...r,
      startLocalTime: this.hhmm(r.startLocalTime),
      endLocalTime: this.hhmm(r.endLocalTime),
    }));
    this.api.put<Rule[]>('/therapists/me/availability', { rules }).subscribe({
      next: (saved) => {
        this.saving.set(null);
        this.rules.set(saved);
        this.dirty.set(false);
        this.toasts.success('Weekly pattern saved.');
      },
      error: (e) => {
        this.saving.set(null);
        this.toasts.error(describe(e));
      },
    });
  }

  protected addException(): void {
    this.saving.set('exception');
    this.api
      .post<Exception>('/therapists/me/availability/exceptions', {
        startsAt: fromLocalInput(this.exStart),
        endsAt: fromLocalInput(this.exEnd),
        kind: this.exKind,
        note: this.exNote.trim() || null,
      })
      .subscribe({
        next: (e) => {
          this.saving.set(null);
          this.exceptions.update((list) => sortExceptions([...list, e]));
          this.exStart = this.exEnd = this.exNote = '';
          this.toasts.success(e.kind === 'BLOCK' ? 'Time blocked out.' : 'Extra time added.');
        },
        error: (err) => {
          this.saving.set(null);
          this.toasts.error(describe(err));
        },
      });
  }

  protected removeException(e: Exception): void {
    this.api.delete(`/therapists/me/availability/exceptions/${e.id}`).subscribe({
      next: () => this.exceptions.update((list) => list.filter((x) => x.id !== e.id)),
      error: (err) => this.toasts.error(describe(err)),
    });
  }

  protected readonly setAutoConfirm = (value: boolean) =>
    this.policy.update((p) => ({ ...p, autoConfirm: value }));

  protected savePolicy(): void {
    this.saving.set('policy');
    this.api
      .put<Policy>('/therapists/me/booking-policy', {
        autoConfirm: this.policy().autoConfirm,
        minNoticeMinutes: toMinutes(this.noticeHours),
        cancellationWindowMinutes: toMinutes(this.cancelHours),
        maxReschedules:
          this.maxMoves === null || (this.maxMoves as unknown) === ''
            ? null
            : Number(this.maxMoves),
      })
      .subscribe({
        next: (p) => {
          this.saving.set(null);
          this.policy.set(p);
          this.toasts.success('Booking rules saved.');
        },
        error: (e) => {
          this.saving.set(null);
          this.toasts.error(describe(e));
        },
      });
  }
}

function toHours(minutes: number | null | undefined): number | null {
  return minutes === null || minutes === undefined ? null : Math.round((minutes / 60) * 10) / 10;
}

function toMinutes(hours: number | null | string): number | null {
  return hours === null || hours === '' ? null : Math.round(Number(hours) * 60);
}

function sortExceptions(list: Exception[]): Exception[] {
  return [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
