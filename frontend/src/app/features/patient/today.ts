import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { Auth } from '../../core/auth';
import { friendlyDay, humanise, time } from '../../core/format';
import type {
  Appointment,
  CheckIn,
  ContentItem,
  JournalEntry,
  MyCare,
  PatientProfile,
  TherapistProfile,
} from '../../core/models';
import { Button } from '../../ui/button';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

/**
 * The patient's home.
 *
 * <p>It answers three questions and then stops: what is next, how have I been, and what could I do
 * now. A dashboard that shows everything shows nothing, and this one is opened by people who may
 * have very little attention to spare.
 *
 * <p>If onboarding is unfinished, that becomes the whole page — there is nothing else worth doing
 * first, and matching cannot run without it.
 */
@Component({
  selector: 'app-today',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Button, Card, Badge, Empty, Skeleton, Icon],
  template: `
    <div class="page">
      @if (loading()) {
        <div class="stack">
          <app-skeleton [height]="28" width="240px" />
          <app-skeleton [height]="120" />
          <app-skeleton [height]="180" />
        </div>
      } @else if (profile() && !profile()!.onboardingComplete) {
        <!-- Nothing else matters until this is done. -->
        <app-card accent [pad]="true" class="rise">
          <div class="welcome">
            <span class="glyph"><app-icon name="Sprout" [size]="22" /></span>
            <h1>Let's get you set up</h1>
            <p class="muted">
              A few questions about what brings you here and what you are looking for. It takes
              about two minutes, and you can change any answer later.
            </p>
            <app-button variant="primary" size="lg" routerLink="/app/onboarding" iconTrailing="ArrowRight">
              Start
            </app-button>
          </div>
        </app-card>
      } @else {
        <div class="page-head">
          <div>
            <h1>{{ greeting() }}</h1>
            <p>{{ today() }}</p>
          </div>
        </div>

        <div class="layout">
          <div class="stack-lg">
            <!-- what is next -->
            <app-card [pad]="false">
              <div class="section-head">
                <h3>What's next</h3>
                <a class="small" routerLink="/app/appointments">All appointments</a>
              </div>
              @if (nextAppointment(); as next) {
                <div class="next">
                  <div class="when">
                    <span class="day">{{ friendlyDay(next.startsAt) }}</span>
                    <span class="time">{{ time(next.startsAt) }}</span>
                  </div>
                  <div class="grow">
                    <p class="strong">
                      {{ humanise(next.format) }} session with {{ therapistName() }}
                    </p>
                    <p class="small muted">{{ humanise(next.status) }}</p>
                  </div>
                  <app-button
                    variant="primary"
                    icon="Video"
                    routerLink="/app/appointments"
                    size="sm"
                  >
                    Details
                  </app-button>
                </div>
              } @else if (care()?.active) {
                <app-empty
                  icon="CalendarPlus"
                  title="Nothing booked"
                  hint="Your therapist's available times are on the appointments page."
                >
                  <app-button variant="primary" routerLink="/app/appointments">
                    Book a session
                  </app-button>
                </app-empty>
              } @else {
                <app-empty
                  icon="HeartHandshake"
                  title="You haven't chosen a therapist yet"
                  hint="We can suggest a few based on what you told us."
                >
                  <app-button variant="primary" routerLink="/app/care">Find a therapist</app-button>
                </app-empty>
              }
            </app-card>

            <!-- how you have been -->
            <app-card>
              <div class="section-head" style="padding: 0 0 var(--s-4)">
                <h3>How you've been</h3>
                <a class="small" routerLink="/app/check-in">Check in</a>
              </div>
              @if (checkIns().length) {
                <div class="spark">
                  @for (point of sparkline(); track $index) {
                    <span
                      class="bar"
                      [style.height.%]="point.height"
                      [title]="point.label"
                      [class.today]="point.today"
                    ></span>
                  }
                </div>
                <div class="row-between small muted" style="margin-top: var(--s-2)">
                  <span>{{ checkIns().length }} check-ins</span>
                  <span>Mood, most recent on the right</span>
                </div>
              } @else {
                <p class="muted small">
                  No check-ins yet. A daily check-in takes fifteen seconds and is what makes the
                  patterns view useful later.
                </p>
                <app-button
                  variant="tinted"
                  icon="Activity"
                  routerLink="/app/check-in"
                  style="margin-top: var(--s-3)"
                >
                  Record how you feel
                </app-button>
              }
            </app-card>

            <!-- recent writing -->
            <app-card [pad]="false">
              <div class="section-head">
                <h3>Recent entries</h3>
                <a class="small" routerLink="/app/journal">Journal</a>
              </div>
              @if (entries().length) {
                <ul class="entries">
                  @for (entry of entries().slice(0, 3); track entry.entryId) {
                    <li [routerLink]="'/app/journal'">
                      <div class="grow">
                        <p class="strong small">{{ entry.title || 'Untitled entry' }}</p>
                        <p class="small muted truncate">{{ entry.body }}</p>
                      </div>
                      <span class="caption">{{ friendlyDay(entry.createdAt) }}</span>
                    </li>
                  }
                </ul>
              } @else {
                <app-empty
                  icon="NotebookPen"
                  title="Nothing written yet"
                  hint="Your journal is private. Nobody sees an entry unless you share that entry."
                >
                  <app-button variant="tinted" routerLink="/app/journal">Write something</app-button>
                </app-empty>
              }
            </app-card>
          </div>

          <div class="stack-lg">
            <!-- therapist -->
            @if (therapist(); as t) {
              <app-card>
                <p class="eyebrow">Your therapist</p>
                <div class="row" style="margin-top: var(--s-3)">
                  <span class="avatar">{{ initialsOf(t.displayName) }}</span>
                  <div class="grow">
                    <p class="strong">{{ t.displayName }}</p>
                    <p class="caption">{{ (t.specializations ?? []).slice(0, 2).map(humanise).join(' · ') }}</p>
                  </div>
                </div>
                <div class="row" style="margin-top: var(--s-4)">
                  <app-button icon="MessageCircle" routerLink="/app/messages" size="sm">
                    Message
                  </app-button>
                  <app-button icon="CalendarDays" routerLink="/app/appointments" size="sm">
                    Book
                  </app-button>
                </div>
              </app-card>
            }

            <!-- suggested reading -->
            <app-card [pad]="false">
              <div class="section-head">
                <h3>Worth a look</h3>
                <a class="small" routerLink="/app/library">Library</a>
              </div>
              @if (suggested().length) {
                <ul class="entries">
                  @for (item of suggested().slice(0, 3); track item.itemId) {
                    <li routerLink="/app/library">
                      <div class="grow">
                        <p class="strong small">{{ item.title }}</p>
                        <p class="caption">
                          {{ humanise(item.type) }}
                          @if (item.durationMinutes) {
                            · {{ item.durationMinutes }} min
                          }
                        </p>
                      </div>
                      @if (item.unlocked === false) {
                        <app-badge tone="neutral">Plan</app-badge>
                      }
                    </li>
                  }
                </ul>
              } @else {
                <p class="muted small" style="padding: 0 var(--s-5) var(--s-5)">
                  Nothing to suggest yet.
                </p>
              }
            </app-card>

            <app-card>
              <div class="row">
                <app-icon name="LifeBuoy" [size]="18" />
                <div class="grow">
                  <p class="strong small">Need help now?</p>
                  <p class="caption">Crisis resources, no sign-in needed.</p>
                </div>
              </div>
              <app-button
                variant="secondary"
                size="sm"
                routerLink="/app/safety"
                [block]="true"
                style="margin-top: var(--s-3)"
              >
                Open
              </app-button>
            </app-card>
          </div>
        </div>
      }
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

    .welcome {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--s-3);
      padding: var(--s-6) var(--s-4);
      max-width: 560px;
    }
    .glyph {
      width: 46px;
      height: 46px;
      border-radius: var(--r-md);
      background: var(--accent);
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: var(--s-5) var(--s-5) var(--s-3);
    }
    .section-head h3 {
      font-size: var(--t-lead);
    }

    .next {
      display: flex;
      align-items: center;
      gap: var(--s-4);
      padding: var(--s-4) var(--s-5) var(--s-5);
    }
    .when {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 84px;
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
    .time {
      font-size: var(--t-lead);
      font-weight: 600;
      letter-spacing: -0.02em;
    }

    .spark {
      display: flex;
      align-items: flex-end;
      gap: 3px;
      height: 72px;
    }
    .bar {
      flex: 1;
      min-height: 4px;
      border-radius: 3px;
      background: var(--accent-line);
    }
    .bar.today {
      background: var(--accent);
    }

    .entries li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
      border-top: 1px solid var(--line);
      cursor: pointer;
    }
    .entries li:hover {
      background: var(--surface-hover);
    }

    .avatar {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--accent-tint);
      color: var(--accent-ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 600;
      flex: none;
    }
  `,
})
export class Today {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  protected readonly humanise = humanise;
  protected readonly friendlyDay = friendlyDay;
  protected readonly time = time;

  protected readonly loading = signal(true);
  protected readonly profile = signal<PatientProfile | null>(null);
  protected readonly care = signal<MyCare | null>(null);
  protected readonly therapist = signal<TherapistProfile | null>(null);
  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly checkIns = signal<CheckIn[]>([]);
  protected readonly entries = signal<JournalEntry[]>([]);
  protected readonly suggested = signal<ContentItem[]>([]);

  protected readonly nextAppointment = computed(() => {
    const now = Date.now();
    return this.appointments()
      .filter((a) => ['CONFIRMED', 'REQUESTED'].includes(a.status))
      .filter((a) => new Date(a.startsAt).getTime() > now)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  });

  protected readonly therapistName = computed(() => this.therapist()?.displayName ?? 'your therapist');

  protected readonly today = computed(() =>
    new Intl.DateTimeFormat('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date()),
  );

  protected readonly greeting = computed(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  });

  /** Mood over the last fortnight, oldest to newest. Bars, because a line implies a trend. */
  protected readonly sparkline = computed(() => {
    const recent = [...this.checkIns()]
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
      .slice(-14);
    return recent.map((c, index) => ({
      height: Math.max(8, ((c.mood ?? 5) / 10) * 100),
      label: `${c.mood ?? '—'}/10`,
      today: index === recent.length - 1,
    }));
  });

  constructor() {
    this.load();
  }

  protected initialsOf(name: string): string {
    return name
      .replace(/^Dr\.?\s+/i, '')
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? '')
      .join('')
      .toUpperCase();
  }

  private load(): void {
    const patientId = this.auth.me()?.id;

    this.api.get<PatientProfile>('/patients/me/profile').subscribe({
      next: (profile) => {
        this.profile.set(profile);
        this.loading.set(false);
        if (profile.onboardingComplete) {
          this.loadRest(patientId);
        }
      },
      error: () => this.loading.set(false),
    });
  }

  private loadRest(patientId: string | undefined): void {
    this.api.get<MyCare>('/care/relationships/me').subscribe({
      next: (care) => {
        this.care.set(care);
        const therapistId = care.active?.therapistId;
        if (therapistId) {
          this.api.get<TherapistProfile>(`/therapists/${therapistId}`).subscribe({
            next: (t) => this.therapist.set(t),
            error: () => {},
          });
        }
      },
      error: () => {},
    });

    this.api.get<Appointment[]>('/appointments').subscribe({
      next: (list) => this.appointments.set(list),
      error: () => {},
    });

    if (patientId) {
      this.api.get<CheckIn[]>(`/patients/${patientId}/checkins`).subscribe({
        next: (list) => this.checkIns.set(list),
        error: () => {},
      });
    }

    this.api.get<JournalEntry[]>('/journal/entries').subscribe({
      next: (list) => this.entries.set(list),
      error: () => {},
    });

    this.api.get<ContentItem[]>('/content/recommended', { limit: 4 }).subscribe({
      next: (list) => this.suggested.set(list),
      error: () => {},
    });
  }
}
