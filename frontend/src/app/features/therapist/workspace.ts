import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { friendlyDay, humanise, time } from '../../core/format';
import { Button } from '../../ui/button';
import { Badge, Card, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

export interface AttentionFlag {
  reason:
    | 'OPEN_SAFETY_FLAG'
    | 'OVERDUE_WORKSHEET'
    | 'MISSED_CHECK_INS'
    | 'SUSTAINED_MOOD_DECLINE'
    | 'NO_RECENT_CONTACT';
  detail?: string;
}

export interface PatientSummary {
  patientId: string;
  relationshipStartedAt: string;
  grantedScopes?: string[];
  attention?: AttentionFlag[];
}

interface AppointmentView {
  appointmentId: string;
  patientId: string;
  startsAt: string;
  endsAt: string;
  format: string;
  status: string;
}

interface Dashboard {
  todaysSessions: AppointmentView[];
  upcomingSessions: AppointmentView[];
  unreadMessages: number;
  outstandingWrapUps: number;
  patientsRequiringAttention: PatientSummary[];
}

/** What each flag means, in the words a therapist would use. */
export const ATTENTION_WORDS: Record<string, { label: string; icon: string; tone: 'critical' | 'caution' | 'neutral' }> =
  {
    OPEN_SAFETY_FLAG: { label: 'Open safety flag', icon: 'ShieldAlert', tone: 'critical' },
    SUSTAINED_MOOD_DECLINE: { label: 'Mood declining', icon: 'TrendingDown', tone: 'caution' },
    MISSED_CHECK_INS: { label: 'Not checking in', icon: 'CalendarOff', tone: 'caution' },
    NO_RECENT_CONTACT: { label: 'No recent contact', icon: 'MessageSquareOff', tone: 'neutral' },
    OVERDUE_WORKSHEET: { label: 'Worksheet overdue', icon: 'ClipboardX', tone: 'neutral' },
  };

/**
 * The therapist's working day.
 *
 * <p>Attention flags come first, and they are rules — a missed check-in, an overdue worksheet, an
 * open safety flag — never an inference about how someone is doing. The page shows the rule that
 * fired and the number behind it, so a therapist can judge it rather than trust it.
 */
@Component({
  selector: 'app-workspace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Button, Card, Badge, Empty, Skeleton, Icon],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>{{ greeting() }}</h1>
          <p>{{ today() }}</p>
        </div>
      </div>

      @if (loading()) {
        <div class="stack">
          <app-skeleton [height]="90" />
          <app-skeleton [height]="200" />
        </div>
      } @else {
        <div class="stats">
          <app-card>
            <p class="figure">{{ dashboard()?.todaysSessions?.length ?? 0 }}</p>
            <p class="caption">Sessions today</p>
          </app-card>
          <app-card>
            <p class="figure">{{ dashboard()?.unreadMessages ?? 0 }}</p>
            <p class="caption">Unread messages</p>
          </app-card>
          <app-card>
            <p class="figure">{{ dashboard()?.outstandingWrapUps ?? 0 }}</p>
            <p class="caption">Wrap-ups outstanding</p>
          </app-card>
          <app-card [accent]="attention().length > 0">
            <p class="figure">{{ attention().length }}</p>
            <p class="caption">Patients to look at</p>
          </app-card>
        </div>

        <div class="layout">
          <div class="stack-lg">
            @if (attention().length) {
              <app-card [pad]="false">
                <div class="section-head">
                  <h3>Worth a look</h3>
                  <a class="small" routerLink="/therapist/patients">All patients</a>
                </div>
                <ul class="patients">
                  @for (patient of attention(); track patient.patientId) {
                    <li [routerLink]="['/therapist/patients', patient.patientId]">
                      <span class="avatar">{{ shortId(patient.patientId) }}</span>
                      <div class="grow">
                        <p class="strong small">Patient {{ shortId(patient.patientId) }}</p>
                        <div class="row wrap" style="gap: var(--s-2); margin-top: 2px">
                          @for (flag of patient.attention ?? []; track flag.reason) {
                            <app-badge [tone]="words(flag.reason).tone">
                              <app-icon [name]="words(flag.reason).icon" [size]="12" />
                              {{ words(flag.reason).label }}
                              @if (flag.detail) {
                                · {{ flag.detail }}
                              }
                            </app-badge>
                          }
                        </div>
                      </div>
                      <app-icon name="ChevronRight" [size]="16" />
                    </li>
                  }
                </ul>
              </app-card>
            }

            <app-card [pad]="false">
              <div class="section-head">
                <h3>Today</h3>
                <a class="small" routerLink="/therapist/schedule">Schedule</a>
              </div>
              @if (!dashboard()?.todaysSessions?.length) {
                <app-empty icon="CalendarCheck" title="Nothing booked today" />
              } @else {
                <ul class="sessions">
                  @for (session of dashboard()!.todaysSessions; track session.appointmentId) {
                    <li>
                      <span class="hour">{{ time(session.startsAt) }}</span>
                      <div class="grow">
                        <p class="small strong">Patient {{ shortId(session.patientId) }}</p>
                        <p class="caption">
                          {{ humanise(session.format) }} · {{ humanise(session.status) }}
                        </p>
                      </div>
                      <app-button size="sm" variant="primary" routerLink="/therapist/sessions">
                        Open
                      </app-button>
                    </li>
                  }
                </ul>
              }
            </app-card>
          </div>

          <div class="stack-lg">
            <app-card [pad]="false">
              <div class="section-head">
                <h3>Coming up</h3>
              </div>
              @if (!dashboard()?.upcomingSessions?.length) {
                <p class="muted small" style="padding: 0 var(--s-5) var(--s-5)">
                  Nothing in the diary.
                </p>
              } @else {
                <ul class="sessions">
                  @for (session of upcoming(); track session.appointmentId) {
                    <li>
                      <div class="grow">
                        <p class="small strong">{{ friendlyDay(session.startsAt) }}</p>
                        <p class="caption">
                          {{ time(session.startsAt) }} · Patient {{ shortId(session.patientId) }}
                        </p>
                      </div>
                    </li>
                  }
                </ul>
              }
            </app-card>

            @if ((dashboard()?.outstandingWrapUps ?? 0) > 0) {
              <app-card accent>
                <p class="strong small">Wrap-ups waiting</p>
                <p class="caption" style="margin-top: var(--s-1)">
                  {{ dashboard()!.outstandingWrapUps }} session(s) still need a summary or a note.
                </p>
                <app-button
                  variant="tinted"
                  size="sm"
                  routerLink="/therapist/sessions"
                  style="margin-top: var(--s-3)"
                >
                  Finish them
                </app-button>
              </app-card>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: var(--s-4);
      margin-bottom: var(--s-6);
    }
    .figure {
      font-size: var(--t-display);
      font-weight: 600;
      letter-spacing: -0.03em;
      line-height: 1.1;
    }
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
    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: var(--s-5) var(--s-5) var(--s-3);
    }
    .section-head h3 {
      font-size: var(--t-lead);
    }
    .patients li,
    .sessions li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
      border-top: 1px solid var(--line);
      cursor: pointer;
    }
    .sessions li {
      cursor: default;
    }
    .patients li:hover {
      background: var(--surface-hover);
    }
    .avatar {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--surface-sunken);
      color: var(--ink-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 700;
      flex: none;
    }
    .hour {
      width: 54px;
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      color: var(--accent-ink);
      flex: none;
    }
  `,
})
export class Workspace {
  private readonly api = inject(Api);

  protected readonly humanise = humanise;
  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;

  protected readonly dashboard = signal<Dashboard | null>(null);
  protected readonly loading = signal(true);

  protected readonly attention = computed(() => this.dashboard()?.patientsRequiringAttention ?? []);
  protected readonly upcoming = computed(() =>
    (this.dashboard()?.upcomingSessions ?? []).slice(0, 6),
  );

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

  constructor() {
    this.api.get<Dashboard>('/workspace/dashboard').subscribe({
      next: (dashboard) => {
        this.dashboard.set(dashboard);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected words(reason: string) {
    return ATTENTION_WORDS[reason] ?? { label: humanise(reason), icon: 'Flag', tone: 'neutral' as const };
  }

  /**
   * Patients are identified by id here, not by name.
   *
   * <p>Not an oversight: the workspace API deliberately returns identifiers and counts, never
   * names or content. The full record is one click away, where the read is scoped and audited.
   */
  protected shortId(patientId: string): string {
    return patientId.slice(0, 4).toUpperCase();
  }
}
