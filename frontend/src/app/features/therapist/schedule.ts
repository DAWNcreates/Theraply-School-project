import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import {
  date,
  friendlyDay,
  humanise,
  isoDayOffset,
  money,
  patientLabel,
  time,
} from '../../core/format';
import type { Appointment, Slot } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

type View = 'upcoming' | 'requests' | 'past';

/** Statuses that still hold a place in the diary. */
const LIVE = new Set(['REQUESTED', 'CONFIRMED']);

/**
 * The diary.
 *
 * <p>Requests wait for a decision; confirmed sessions are grouped by day; past sessions that were
 * never marked as held or missed ask for an outcome, because billing and the patient's own record
 * both depend on it. A therapist can always cancel — the page states that the patient is told.
 */
@Component({
  selector: 'app-schedule',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Card, Badge, Empty, Skeleton, Icon, Dialog, Field],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Schedule</h1>
          <p>Your sessions, requests waiting on you, and what still needs an outcome.</p>
        </div>
        <div class="row">
          <app-button size="sm" icon="CalendarPlus" (click)="issueFeed()" [busy]="feedBusy()"
            >Calendar feed</app-button
          >
          <app-button size="sm" variant="quiet" icon="Clock" routerLink="/therapist/availability"
            >Availability</app-button
          >
        </div>
      </div>

      @if (feedUrl()) {
        <div class="notice notice-accent" style="margin-bottom: var(--s-5)">
          <app-icon name="Link" [size]="16" />
          <div class="grow">
            <p class="strong small">Subscribe from your calendar app</p>
            <p class="small">
              This address is shown once. It lists times and formats only — never names.
            </p>
            <code class="mono feed">{{ feedUrl() }}</code>
            <div class="row" style="margin-top: var(--s-2)">
              <app-button size="sm" variant="tinted" icon="Copy" (click)="copyFeed()"
                >Copy</app-button
              >
              <app-button size="sm" variant="danger-quiet" (click)="revokeFeed()"
                >Revoke all feeds</app-button
              >
            </div>
          </div>
        </div>
      }

      <div class="segmented" role="tablist">
        <button role="tab" [class.on]="view() === 'upcoming'" (click)="view.set('upcoming')">
          Upcoming <span class="count">{{ upcoming().length }}</span>
        </button>
        <button role="tab" [class.on]="view() === 'requests'" (click)="view.set('requests')">
          Requests <span class="count">{{ requests().length }}</span>
        </button>
        <button role="tab" [class.on]="view() === 'past'" (click)="view.set('past')">
          Past
          @if (needsOutcome().length) {
            <span class="dot" aria-label="needs an outcome"></span>
          }
        </button>
      </div>

      @if (loading()) {
        <div class="stack">
          <app-skeleton [height]="80" />
          <app-skeleton [height]="80" />
        </div>
      } @else {
        @switch (view()) {
          @case ('upcoming') {
            @if (!days().length) {
              <app-card
                ><app-empty
                  icon="CalendarCheck"
                  title="Nothing booked"
                  hint="Confirmed sessions will appear here, grouped by day."
              /></app-card>
            }
            @for (day of days(); track day.key) {
              <section class="day">
                <p class="eyebrow">{{ day.label }}</p>
                <app-card [pad]="false">
                  <ul class="list">
                    @for (a of day.items; track a.appointmentId) {
                      <li>
                        <span class="hour">{{ time(a.startsAt) }}</span>
                        <div class="grow">
                          <a
                            class="strong small"
                            [routerLink]="['/therapist/patients', a.patientId]"
                            >{{ label(a.patientId) }}</a
                          >
                          <p class="caption">
                            {{ humanise(a.format) }} · until {{ time(a.endsAt) }}
                            @if (a.seriesId) {
                              · repeating
                            }
                            @if (a.rescheduleCount) {
                              · moved {{ a.rescheduleCount }}×
                            }
                          </p>
                        </div>
                        <app-badge [tone]="a.status === 'CONFIRMED' ? 'positive' : 'caution'">{{
                          humanise(a.status)
                        }}</app-badge>
                        <app-button size="sm" variant="quiet" (click)="startReschedule(a)"
                          >Move</app-button
                        >
                        <app-button size="sm" variant="danger-quiet" (click)="cancelling.set(a)"
                          >Cancel</app-button
                        >
                      </li>
                    }
                  </ul>
                </app-card>
              </section>
            }
          }

          @case ('requests') {
            @if (!requests().length) {
              <app-card>
                <app-empty
                  icon="Inbox"
                  title="No requests waiting"
                  hint="If you accept bookings manually, new requests wait here for you."
                />
              </app-card>
            } @else {
              <app-card [pad]="false">
                <ul class="list">
                  @for (a of requests(); track a.appointmentId) {
                    <li>
                      <div class="grow">
                        <p class="strong small">
                          {{ friendlyDay(a.startsAt) }}, {{ time(a.startsAt) }}
                        </p>
                        <p class="caption">
                          {{ label(a.patientId) }} · {{ humanise(a.format) }} ·
                          {{ money(a.priceMinor, a.currency) }}
                        </p>
                      </div>
                      <app-button size="sm" variant="quiet" (click)="cancelling.set(a)"
                        >Decline</app-button
                      >
                      <app-button
                        size="sm"
                        variant="primary"
                        [busy]="busyId() === a.appointmentId"
                        (click)="confirm(a)"
                        >Accept</app-button
                      >
                    </li>
                  }
                </ul>
              </app-card>
            }
          }

          @case ('past') {
            @if (needsOutcome().length) {
              <app-card accent style="margin-bottom: var(--s-4)" [pad]="false">
                <div class="pad-head">
                  <p class="strong small">Did these happen?</p>
                  <p class="caption">Billing and the patient's record wait on your answer.</p>
                </div>
                <ul class="list">
                  @for (a of needsOutcome(); track a.appointmentId) {
                    <li>
                      <div class="grow">
                        <p class="strong small">{{ date(a.startsAt) }}, {{ time(a.startsAt) }}</p>
                        <p class="caption">{{ label(a.patientId) }} · {{ humanise(a.format) }}</p>
                      </div>
                      <app-button
                        size="sm"
                        variant="quiet"
                        [disabled]="busyId() === a.appointmentId"
                        (click)="outcome(a, 'NO_SHOW')"
                        >Did not attend</app-button
                      >
                      <app-button
                        size="sm"
                        variant="tinted"
                        [busy]="busyId() === a.appointmentId"
                        (click)="outcome(a, 'COMPLETED')"
                        >Held</app-button
                      >
                    </li>
                  }
                </ul>
              </app-card>
            }
            @if (!past().length) {
              <app-card><app-empty icon="History" title="No past sessions" /></app-card>
            } @else {
              <app-card [pad]="false">
                <ul class="list">
                  @for (a of past(); track a.appointmentId) {
                    <li>
                      <div class="grow">
                        <p class="small strong">{{ date(a.startsAt) }}, {{ time(a.startsAt) }}</p>
                        <p class="caption">{{ label(a.patientId) }} · {{ humanise(a.format) }}</p>
                      </div>
                      <app-badge [tone]="tone(a.status)">{{ humanise(a.status) }}</app-badge>
                    </li>
                  }
                </ul>
              </app-card>
            }
          }
        }
      }

      @if (cancelling(); as a) {
        <app-dialog
          [title]="a.status === 'REQUESTED' ? 'Decline this request' : 'Cancel this session'"
          (dismissed)="cancelling.set(null)"
        >
          <div class="stack">
            <p class="small muted">
              {{ label(a.patientId) }}, {{ friendlyDay(a.startsAt) }} at {{ time(a.startsAt) }}. The
              patient is notified, and any payment is handled by the refund policy.
            </p>
            <app-field label="Reason" optional hint="Shared with the patient.">
              <textarea [(ngModel)]="reason" name="reason" rows="3" maxlength="500"></textarea>
            </app-field>
          </div>
          <div footer>
            <app-button variant="quiet" (click)="cancelling.set(null)">Keep it</app-button>
            <app-button variant="danger" [busy]="busyId() === a.appointmentId" (click)="cancel(a)">
              {{ a.status === 'REQUESTED' ? 'Decline' : 'Cancel session' }}
            </app-button>
          </div>
        </app-dialog>
      }

      @if (moving(); as a) {
        <app-dialog
          title="Move this session"
          [subtitle]="label(a.patientId) + ' · ' + humanise(a.format)"
          (dismissed)="moving.set(null)"
        >
          @if (slotsLoading()) {
            <p class="muted">Finding open times…</p>
          } @else if (!slotDays().length) {
            <p class="muted">No open times in the next two weeks. Add availability first.</p>
          } @else {
            <div class="stack">
              @for (day of slotDays(); track day.key) {
                <div>
                  <p class="eyebrow">{{ day.label }}</p>
                  <div class="slots">
                    @for (slot of day.items; track slot.startsAt) {
                      <button
                        type="button"
                        class="slot"
                        [class.on]="chosenSlot() === slot.startsAt"
                        (click)="chosenSlot.set(slot.startsAt)"
                      >
                        {{ time(slot.startsAt) }}
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          }
          <div footer>
            <app-button variant="quiet" (click)="moving.set(null)">Cancel</app-button>
            <app-button
              variant="primary"
              [disabled]="!chosenSlot()"
              [busy]="busyId() === a.appointmentId"
              (click)="reschedule(a)"
              >Move</app-button
            >
          </div>
        </app-dialog>
      }
    </div>
  `,
  styles: `
    .segmented {
      display: inline-flex;
      padding: 3px;
      background: var(--surface-sunken);
      border-radius: var(--r-pill);
      margin-bottom: var(--s-5);
    }
    .segmented button {
      border: 0;
      background: transparent;
      padding: 6px var(--s-4);
      border-radius: var(--r-pill);
      font-size: var(--t-small);
      font-weight: 500;
      color: var(--ink-secondary);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: var(--s-1);
    }
    .segmented button.on {
      background: var(--surface);
      color: var(--ink);
      box-shadow: var(--shadow-sm);
    }
    .count {
      color: var(--ink-tertiary);
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--caution);
    }
    .day {
      margin-bottom: var(--s-5);
    }
    .day .eyebrow {
      margin-bottom: var(--s-2);
    }
    .list li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
      flex-wrap: wrap;
    }
    .list li + li {
      border-top: 1px solid var(--line);
    }
    .hour {
      width: 54px;
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      color: var(--accent-ink);
    }
    .pad-head {
      padding: var(--s-4) var(--s-5) var(--s-2);
    }
    .feed {
      display: block;
      margin-top: var(--s-2);
      word-break: break-all;
      color: var(--ink);
    }
    .slots {
      display: flex;
      flex-wrap: wrap;
      gap: var(--s-2);
      margin-top: var(--s-2);
    }
    .slot {
      height: 34px;
      padding: 0 var(--s-3);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-pill);
      background: var(--surface);
      font-variant-numeric: tabular-nums;
      cursor: pointer;
    }
    .slot.on {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--ink-inverse);
    }
  `,
})
export class Schedule {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly toasts = inject(Toasts);

  protected readonly date = date;
  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;
  protected readonly humanise = humanise;
  protected readonly money = money;
  protected readonly label = patientLabel;

  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly loading = signal(true);
  protected readonly view = signal<View>('upcoming');
  protected readonly busyId = signal<string | null>(null);
  protected readonly cancelling = signal<Appointment | null>(null);
  protected readonly moving = signal<Appointment | null>(null);
  protected readonly slots = signal<Slot[]>([]);
  protected readonly slotsLoading = signal(false);
  protected readonly chosenSlot = signal<string | null>(null);
  protected readonly feedUrl = signal<string | null>(null);
  protected readonly feedBusy = signal(false);
  protected reason = '';

  private readonly now = Date.now();

  protected readonly upcoming = computed(() =>
    this.appointments()
      .filter((a) => a.status === 'CONFIRMED' && new Date(a.endsAt).getTime() > this.now)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  );

  protected readonly requests = computed(() =>
    this.appointments()
      .filter((a) => a.status === 'REQUESTED' && new Date(a.startsAt).getTime() > this.now)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  );

  protected readonly needsOutcome = computed(() =>
    this.appointments()
      .filter((a) => LIVE.has(a.status) && new Date(a.endsAt).getTime() <= this.now)
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
  );

  protected readonly past = computed(() =>
    this.appointments()
      .filter((a) => !LIVE.has(a.status))
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
      .slice(0, 50),
  );

  protected readonly days = computed(() => groupByDay(this.upcoming(), (a) => a.startsAt));
  protected readonly slotDays = computed(() => groupByDay(this.slots(), (s) => s.startsAt));

  constructor() {
    this.load();
  }

  private load(): void {
    this.api.get<Appointment[]>('/appointments').subscribe({
      next: (list) => {
        this.appointments.set(list);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected tone(status: string): 'positive' | 'caution' | 'neutral' | 'critical' {
    if (status === 'COMPLETED') return 'positive';
    if (status === 'NO_SHOW') return 'caution';
    return 'neutral';
  }

  protected confirm(a: Appointment): void {
    this.run(
      a,
      this.api.post<Appointment>(`/appointments/${a.appointmentId}/confirm`),
      'Accepted. The patient has been told.',
    );
  }

  protected cancel(a: Appointment): void {
    this.run(
      a,
      this.api.post<Appointment>(`/appointments/${a.appointmentId}/cancel`, {
        reason: this.reason.trim() || null,
      }),
      a.status === 'REQUESTED' ? 'Request declined.' : 'Session cancelled.',
      () => {
        this.cancelling.set(null);
        this.reason = '';
      },
    );
  }

  protected outcome(a: Appointment, outcome: 'COMPLETED' | 'NO_SHOW'): void {
    this.run(
      a,
      this.api.post<Appointment>(`/appointments/${a.appointmentId}/outcome`, { outcome }),
      outcome === 'COMPLETED' ? 'Marked as held.' : 'Marked as not attended.',
    );
  }

  protected startReschedule(a: Appointment): void {
    this.moving.set(a);
    this.chosenSlot.set(null);
    this.slots.set([]);
    this.slotsLoading.set(true);
    const me = this.auth.me()?.id;
    this.api
      .get<Slot[]>(`/therapists/${me}/slots`, {
        from: isoDayOffset(0),
        to: isoDayOffset(14),
        format: a.format,
      })
      .subscribe({
        next: (slots) => {
          this.slots.set(slots);
          this.slotsLoading.set(false);
        },
        error: () => this.slotsLoading.set(false),
      });
  }

  protected reschedule(a: Appointment): void {
    const startsAt = this.chosenSlot();
    if (!startsAt) return;
    this.busyId.set(a.appointmentId);
    this.api
      .post<Appointment>(`/appointments/${a.appointmentId}/reschedule`, { startsAt })
      .subscribe({
        next: (replacement) => {
          this.busyId.set(null);
          this.moving.set(null);
          this.appointments.update((list) => [
            ...list.map((x) =>
              x.appointmentId === a.appointmentId ? { ...x, status: 'RESCHEDULED' as const } : x,
            ),
            replacement,
          ]);
          this.toasts.success('Moved. The patient has been told.');
        },
        error: (e) => {
          this.busyId.set(null);
          this.toasts.error(describe(e));
        },
      });
  }

  protected issueFeed(): void {
    this.feedBusy.set(true);
    this.api.post<{ feedUrl: string }>('/me/calendar/feed').subscribe({
      next: (res) => {
        this.feedBusy.set(false);
        this.feedUrl.set(new URL(res.feedUrl, window.location.origin).toString());
      },
      error: (e) => {
        this.feedBusy.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected copyFeed(): void {
    const url = this.feedUrl();
    if (url) {
      navigator.clipboard?.writeText(url).then(
        () => this.toasts.success('Copied.'),
        () => this.toasts.error('Could not copy; select the address instead.'),
      );
    }
  }

  protected revokeFeed(): void {
    this.api.delete('/me/calendar/feed').subscribe({
      next: () => {
        this.feedUrl.set(null);
        this.toasts.success('Every calendar feed address has stopped working.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  private run(
    a: Appointment,
    call: ReturnType<Api['post']>,
    message: string,
    after?: () => void,
  ): void {
    this.busyId.set(a.appointmentId);
    call.subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.appointments.update((list) =>
          list.map((x) => (x.appointmentId === a.appointmentId ? (updated as Appointment) : x)),
        );
        after?.();
        this.toasts.success(message);
      },
      error: (e) => {
        this.busyId.set(null);
        this.toasts.error(describe(e));
      },
    });
  }
}

function groupByDay<T>(
  items: T[],
  at: (item: T) => string,
): { key: string; label: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const d = new Date(at(item));
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()].map(([key, list]) => ({
    key,
    label: `${friendlyDay(at(list[0]))} · ${date(at(list[0]))}`,
    items: list,
  }));
}
