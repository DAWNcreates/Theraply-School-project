import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { date, dateTime, friendlyDay, humanise, money, time, todayIso } from '../../core/format';
import { Toasts } from '../../core/toast';
import type { Appointment, MyCare, Slot, TherapistProfile } from '../../core/models';
import { FORMAT_HINTS } from '../../core/vocab';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

/**
 * Appointments: what is booked, and booking more.
 *
 * <p>Slots come from the therapist's own availability, resolved in their timezone by the backend
 * and displayed in the patient's. Cancellation says what the policy is before asking — the backend
 * refuses a late cancellation, and finding that out by being refused is a poor way to learn it.
 */
@Component({
  selector: 'app-appointments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Field, Card, Badge, Empty, Icon, Dialog, Confirm],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Appointments</h1>
          <p>Your sessions, and your therapist's available times.</p>
        </div>
        @if (therapistId()) {
          <app-button variant="primary" icon="CalendarPlus" (click)="openBooking()">
            Book a session
          </app-button>
        }
      </div>

      @if (!therapistId() && !loading()) {
        <app-card>
          <app-empty
            icon="HeartHandshake"
            title="No therapist yet"
            hint="Choose a therapist before booking."
          >
            <app-button variant="primary" routerLink="/app/care">Find a therapist</app-button>
          </app-empty>
        </app-card>
      } @else {
        <div class="stack-lg">
          <section>
            <p class="eyebrow" style="margin-bottom: var(--s-3)">Upcoming</p>
            @if (!upcoming().length) {
              <app-card>
                <app-empty icon="CalendarDays" title="Nothing booked" hint="Pick a time that suits you." />
              </app-card>
            } @else {
              <div class="stack">
                @for (appointment of upcoming(); track appointment.appointmentId) {
                  <app-card>
                    <div class="row" style="gap: var(--s-4)">
                      <div class="when">
                        <span class="day">{{ friendlyDay(appointment.startsAt) }}</span>
                        <span class="hour">{{ time(appointment.startsAt) }}</span>
                      </div>
                      <div class="grow">
                        <div class="row" style="gap: var(--s-2)">
                          <p class="strong">{{ humanise(appointment.format) }} session</p>
                          <app-badge [tone]="tone(appointment.status)">
                            {{ humanise(appointment.status) }}
                          </app-badge>
                        </div>
                        <p class="small muted">
                          {{ dateTime(appointment.startsAt) }} · {{ lengthOf(appointment) }}
                          @if (appointment.priceMinor) {
                            · {{ money(appointment.priceMinor, appointment.currency) }}
                          }
                        </p>
                        @if (appointment.seriesId) {
                          <p class="caption">Part of a repeating series</p>
                        }
                      </div>
                      <div class="row" style="gap: var(--s-1)">
                        @if (appointment.status === 'REQUESTED') {
                          <app-button size="sm" variant="primary" (click)="confirm(appointment)">
                            Confirm
                          </app-button>
                        }
                        <app-button
                          size="sm"
                          variant="quiet"
                          icon="CalendarSync"
                          (click)="openReschedule(appointment)"
                        ></app-button>
                        <app-button
                          size="sm"
                          variant="quiet"
                          icon="Download"
                          (click)="downloadIcs(appointment)"
                        ></app-button>
                        <app-button
                          size="sm"
                          variant="danger-quiet"
                          icon="X"
                          (click)="cancelling.set(appointment)"
                        ></app-button>
                      </div>
                    </div>
                  </app-card>
                }
              </div>
            }
          </section>

          @if (past().length) {
            <section>
              <p class="eyebrow" style="margin-bottom: var(--s-3)">Past</p>
              <app-card [pad]="false">
                <ul class="past">
                  @for (appointment of past(); track appointment.appointmentId) {
                    <li>
                      <span class="small">{{ dateTime(appointment.startsAt) }}</span>
                      <span class="grow small muted">{{ humanise(appointment.format) }}</span>
                      <app-badge [tone]="tone(appointment.status)">
                        {{ humanise(appointment.status) }}
                      </app-badge>
                    </li>
                  }
                </ul>
              </app-card>
            </section>
          }

          <app-card>
            <div class="row-between">
              <div>
                <p class="strong small">Add to your calendar</p>
                <p class="caption">
                  A private subscription link that keeps your calendar up to date. It carries times
                  only — no names and no clinical detail.
                </p>
              </div>
              <app-button icon="CalendarDays" (click)="calendarFeed()">Get link</app-button>
            </div>
            @if (feedUrl(); as url) {
              <div class="notice notice-accent" style="margin-top: var(--s-3)">
                <span class="mono truncate grow">{{ url }}</span>
                <app-button size="sm" variant="tinted" icon="Copy" (click)="copy(url)"></app-button>
              </div>
            }
          </app-card>
        </div>
      }
    </div>

    @if (booking()) {
      <app-dialog
        title="Book a session"
        subtitle="Times shown in your timezone."
        (dismissed)="booking.set(false)"
      >
        <div class="stack">
          <div class="grid grid-2">
            <app-field label="Format">
              <select [(ngModel)]="format" name="format" (change)="loadSlots()">
                @for (option of formatOptions(); track option) {
                  <option [value]="option">{{ humanise(option) }} — {{ formatHints[option] }}</option>
                }
              </select>
            </app-field>
            <app-field label="From">
              <input type="date" [(ngModel)]="fromDate" name="from" (change)="loadSlots()" />
            </app-field>
          </div>

          @if (loadingSlots()) {
            <p class="muted small">Looking for available times…</p>
          } @else if (!slots().length) {
            <div class="notice">
              <app-icon name="CalendarX" [size]="16" />
              <span>
                No times available in the next two weeks for this format. Try another format or a
                later start date.
              </span>
            </div>
          } @else {
            @for (group of groupedSlots(); track group.day) {
              <div>
                <p class="small strong" style="margin-bottom: var(--s-2)">{{ group.day }}</p>
                <div class="slots">
                  @for (slot of group.slots; track slot.startsAt) {
                    <button
                      type="button"
                      class="slot"
                      [class.on]="chosen()?.startsAt === slot.startsAt"
                      (click)="chosen.set(slot)"
                    >
                      {{ time(slot.startsAt) }}
                    </button>
                  }
                </div>
              </div>
            }
          }
        </div>
        <div footer>
          <app-button variant="quiet" (click)="booking.set(false)">Cancel</app-button>
          <app-button
            variant="primary"
            [disabled]="!chosen()"
            [busy]="saving()"
            (click)="book()"
          >
            Book this time
          </app-button>
        </div>
      </app-dialog>
    }

    @if (rescheduling(); as appointment) {
      <app-dialog
        title="Move this session"
        [subtitle]="'Currently ' + dateTime(appointment.startsAt)"
        (dismissed)="rescheduling.set(null)"
      >
        @if (loadingSlots()) {
          <p class="muted small">Looking for available times…</p>
        } @else if (!slots().length) {
          <div class="notice">No other times are available at the moment.</div>
        } @else {
          @for (group of groupedSlots(); track group.day) {
            <div style="margin-bottom: var(--s-4)">
              <p class="small strong" style="margin-bottom: var(--s-2)">{{ group.day }}</p>
              <div class="slots">
                @for (slot of group.slots; track slot.startsAt) {
                  <button
                    type="button"
                    class="slot"
                    [class.on]="chosen()?.startsAt === slot.startsAt"
                    (click)="chosen.set(slot)"
                  >
                    {{ time(slot.startsAt) }}
                  </button>
                }
              </div>
            </div>
          }
        }
        <div footer>
          <app-button variant="quiet" (click)="rescheduling.set(null)">Cancel</app-button>
          <app-button variant="primary" [disabled]="!chosen()" [busy]="saving()" (click)="reschedule()">
            Move session
          </app-button>
        </div>
      </app-dialog>
    }

    @if (cancelling(); as appointment) {
      <app-confirm
        title="Cancel this session?"
        [message]="'Your ' + humanise(appointment.format).toLowerCase() + ' session on ' + dateTime(appointment.startsAt) + ' will be cancelled.'"
        consequence="Cancelling close to the session time may not be permitted, and may still be charged."
        confirmLabel="Cancel session"
        [busy]="saving()"
        (confirmed)="cancel(appointment)"
        (cancelled)="cancelling.set(null)"
      />
    }
  `,
  styles: `
    .when {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 88px;
      padding: var(--s-3) 0;
      border-radius: var(--r-md);
      background: var(--accent-tint);
      color: var(--accent-ink);
      flex: none;
    }
    .day {
      font-size: var(--t-caption);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .hour {
      font-size: var(--t-lead);
      font-weight: 600;
    }
    .past li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
      border-bottom: 1px solid var(--line);
    }
    .past li:last-child {
      border-bottom: 0;
    }
    .slots {
      display: flex;
      flex-wrap: wrap;
      gap: var(--s-2);
    }
    .slot {
      height: 36px;
      padding: 0 var(--s-4);
      border-radius: var(--r-pill);
      border: 1px solid var(--line-strong);
      background: var(--surface);
      font-size: var(--t-small);
      font-weight: 500;
      cursor: pointer;
      font-variant-numeric: tabular-nums;
    }
    .slot:hover {
      border-color: var(--ink-tertiary);
    }
    .slot.on {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
  `,
})
export class Appointments {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly dateTime = dateTime;
  protected readonly friendlyDay = friendlyDay;
  protected readonly time = time;
  protected readonly money = money;
  protected readonly formatHints = FORMAT_HINTS;

  protected readonly loading = signal(true);
  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly therapistId = signal<string | null>(null);
  protected readonly therapist = signal<TherapistProfile | null>(null);
  protected readonly slots = signal<Slot[]>([]);
  protected readonly loadingSlots = signal(false);
  protected readonly chosen = signal<Slot | null>(null);
  protected readonly booking = signal(false);
  protected readonly rescheduling = signal<Appointment | null>(null);
  protected readonly cancelling = signal<Appointment | null>(null);
  protected readonly saving = signal(false);
  protected readonly feedUrl = signal<string | null>(null);

  protected format: string = 'VIDEO';
  protected fromDate = todayIso();

  protected readonly upcoming = computed(() =>
    this.appointments()
      .filter((a) => new Date(a.startsAt).getTime() > Date.now() && a.status !== 'CANCELLED')
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
  );

  protected readonly past = computed(() =>
    this.appointments()
      .filter((a) => new Date(a.startsAt).getTime() <= Date.now() || a.status === 'CANCELLED')
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
      .slice(0, 12),
  );

  protected readonly formatOptions = computed(() => {
    const types = this.therapist()?.sessionTypes ?? [];
    return types.length ? types.map((t) => t.format) : ['VIDEO', 'AUDIO', 'TEXT'];
  });

  /** Slots grouped by day, so a fortnight of times is readable. */
  protected readonly groupedSlots = computed(() => {
    const groups: { day: string; slots: Slot[] }[] = [];
    for (const slot of this.slots()) {
      const day = friendlyDay(slot.startsAt) + ' · ' + date(slot.startsAt);
      const existing = groups.find((g) => g.day === day);
      if (existing) {
        existing.slots.push(slot);
      } else {
        groups.push({ day, slots: [slot] });
      }
    }
    return groups;
  });

  constructor() {
    this.api.get<Appointment[]>('/appointments').subscribe({
      next: (list) => {
        this.appointments.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });

    this.api.get<MyCare>('/care/relationships/me').subscribe({
      next: (care) => {
        const id = care.active?.therapistId ?? null;
        this.therapistId.set(id);
        if (id) {
          this.api.get<TherapistProfile>(`/therapists/${id}`).subscribe({
            next: (t) => {
              this.therapist.set(t);
              this.format = t.sessionTypes?.[0]?.format ?? 'VIDEO';
            },
            error: () => {},
          });
        }
      },
      error: () => {},
    });
  }

  protected tone(status: string): 'neutral' | 'accent' | 'positive' | 'caution' | 'critical' {
    switch (status) {
      case 'CONFIRMED':
        return 'accent';
      case 'COMPLETED':
        return 'positive';
      case 'CANCELLED':
      case 'NO_SHOW':
        return 'critical';
      case 'REQUESTED':
        return 'caution';
      default:
        return 'neutral';
    }
  }

  protected lengthOf(appointment: Appointment): string {
    const minutes = Math.round(
      (new Date(appointment.endsAt).getTime() - new Date(appointment.startsAt).getTime()) / 60_000,
    );
    return `${minutes} min`;
  }

  protected openBooking(): void {
    this.chosen.set(null);
    this.booking.set(true);
    this.loadSlots();
  }

  protected openReschedule(appointment: Appointment): void {
    this.chosen.set(null);
    this.format = appointment.format;
    this.rescheduling.set(appointment);
    this.loadSlots();
  }

  protected loadSlots(): void {
    const therapistId = this.therapistId();
    if (!therapistId) {
      return;
    }
    this.loadingSlots.set(true);
    const from = new Date(this.fromDate);
    const to = new Date(from.getTime() + 14 * 86_400_000);
    this.api
      .get<Slot[]>(`/therapists/${therapistId}/slots`, {
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
        format: this.format,
      })
      .subscribe({
        next: (slots) => {
          this.slots.set(slots);
          this.loadingSlots.set(false);
        },
        error: (e) => {
          this.slots.set([]);
          this.loadingSlots.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected book(): void {
    const slot = this.chosen();
    const therapistId = this.therapistId();
    if (!slot || !therapistId) {
      return;
    }
    this.saving.set(true);
    this.api
      .post<Appointment>('/appointments', {
        therapistId,
        startsAt: slot.startsAt,
        format: this.format,
      })
      .subscribe({
        next: (appointment) => {
          this.saving.set(false);
          this.booking.set(false);
          this.appointments.update((list) => [...list, appointment]);
          this.toasts.success('Booked.');
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected reschedule(): void {
    const appointment = this.rescheduling();
    const slot = this.chosen();
    if (!appointment || !slot) {
      return;
    }
    this.saving.set(true);
    this.api
      .post<Appointment>(`/appointments/${appointment.appointmentId}/reschedule`, {
        startsAt: slot.startsAt,
      })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.rescheduling.set(null);
          this.replace(updated);
          this.toasts.success('Session moved.');
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected confirm(appointment: Appointment): void {
    this.api.post<Appointment>(`/appointments/${appointment.appointmentId}/confirm`).subscribe({
      next: (updated) => {
        this.replace(updated);
        this.toasts.success('Confirmed.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected cancel(appointment: Appointment): void {
    this.saving.set(true);
    this.api
      .post<Appointment>(`/appointments/${appointment.appointmentId}/cancel`, {
        reason: 'Cancelled by patient',
      })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.cancelling.set(null);
          this.replace(updated);
          this.toasts.success('Session cancelled.');
        },
        error: (e) => {
          this.saving.set(false);
          this.cancelling.set(null);
          this.toasts.error(describe(e));
        },
      });
  }

  protected downloadIcs(appointment: Appointment): void {
    window.open(`/api/v1/appointments/${appointment.appointmentId}/calendar.ics`, '_blank');
  }

  protected calendarFeed(): void {
    this.api.post<{ feedUrl: string }>('/me/calendar/feed').subscribe({
      next: (response) => this.feedUrl.set(response.feedUrl),
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected copy(text: string): void {
    void navigator.clipboard.writeText(text);
    this.toasts.success('Link copied.');
  }

  private replace(appointment: Appointment): void {
    this.appointments.update((list) =>
      list.map((a) => (a.appointmentId === appointment.appointmentId ? appointment : a)),
    );
  }
}
