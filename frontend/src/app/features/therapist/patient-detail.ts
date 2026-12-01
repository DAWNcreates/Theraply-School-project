import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Api, ApiError, describe } from '../../core/api';
import {
  date,
  dateTime,
  friendlyDay,
  humanise,
  isoDayOffset,
  patientLabel,
  time,
} from '../../core/format';
import type { CheckIn, Goal, JournalEntry, Relationship, TherapySession } from '../../core/models';
import { SCOPES } from '../../core/vocab';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { ChartPoint, LineChart } from '../../ui/line-chart';
import { Badge, Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';
import {
  AssignWorksheet,
  ReviewWorksheet,
  WorksheetAssignment,
  WorksheetTemplate,
  isOverdue,
  worksheetTone,
} from './worksheet-dialogs';
import { ATTENTION_WORDS, AttentionFlag } from './workspace';

interface AppointmentView {
  appointmentId: string;
  patientId: string;
  startsAt: string;
  endsAt: string;
  format: string;
  status: string;
}

interface PatientWorkspace {
  patientId: string;
  grantedScopes: string[];
  relationshipStartedAt: string;
  sessions: AppointmentView[];
  attention: AttentionFlag[];
  intakeVisible: boolean;
  moodVisible: boolean;
  goalsVisible: boolean;
  worksheetsVisible: boolean;
  sessionSummariesVisible: boolean;
}

interface SeriesPoint {
  bucketStart: string;
  min: number | null;
  average: number | null;
  max: number | null;
  sampleCount: number;
}

interface GoalReview {
  reviewId: string;
  therapistId: string;
  comment: string;
  createdAt: string;
}

interface Activity {
  activityId: string;
  title: string;
  kind: 'HABIT' | 'TASK';
  recurrence?: string;
  targetCount?: number;
}

type Tab = 'overview' | 'mood' | 'goals' | 'worksheets' | 'journal' | 'sessions';

const METRICS = [
  { value: 'mood', label: 'Mood', min: 1, max: 10 },
  { value: 'anxiety', label: 'Anxiety', min: 1, max: 10 },
  { value: 'stress', label: 'Stress', min: 1, max: 10 },
  { value: 'energy', label: 'Energy', min: 1, max: 10 },
  { value: 'sleep_hours', label: 'Sleep (hours)', min: 0, max: null },
  { value: 'social_activity', label: 'Social activity', min: 1, max: 10 },
  { value: 'exercise_minutes', label: 'Exercise (minutes)', min: 0, max: null },
];

const END_REASONS = [
  { value: 'TREATMENT_COMPLETED', label: 'Treatment completed' },
  { value: 'REFERRED_ELSEWHERE', label: 'Referred elsewhere' },
  { value: 'CAPACITY', label: 'I no longer have capacity' },
  { value: 'OTHER', label: 'Other' },
];

const DAY_LABEL = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/**
 * One patient, as far as they chose to share.
 *
 * <p>Each tab exists only when the patient granted its scope, and says so when they did not —
 * "not shared" and "nothing yet" are different facts and the page keeps them apart. The journal
 * tab is the exception: it is never covered by a scope, only by entries the patient shared one
 * at a time.
 *
 * <p>Private notes are deliberately not on this page. They live in their own area, fetched under
 * their own policy, so nothing here can be mistaken for something the patient can see.
 */
@Component({
  selector: 'app-patient-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    Button,
    Card,
    CardHead,
    Badge,
    Empty,
    Skeleton,
    Icon,
    Field,
    Dialog,
    LineChart,
    AssignWorksheet,
    ReviewWorksheet,
  ],
  template: `
    <div class="page">
      <a class="back small" routerLink="/therapist/patients">
        <app-icon name="ArrowLeft" [size]="14" /> Patients
      </a>

      @if (loading()) {
        <div class="stack" style="margin-top: var(--s-4)">
          <app-skeleton [height]="60" />
          <app-skeleton [height]="240" />
        </div>
      } @else if (missing()) {
        <app-card style="margin-top: var(--s-4)">
          <app-empty
            icon="UserX"
            title="Not in your care"
            hint="This patient is not on your caseload, or the relationship has ended."
          />
        </app-card>
      } @else if (ws(); as ws) {
        <div class="page-head" style="margin-top: var(--s-3)">
          <div>
            <h1>{{ label(ws.patientId) }}</h1>
            <p>In your care since {{ date(ws.relationshipStartedAt) }}</p>
          </div>
          <div class="row wrap">
            <app-button
              size="sm"
              icon="MessageSquare"
              routerLink="/therapist/messages"
              [queryParams]="{ patient: ws.patientId }"
            >
              Message
            </app-button>
            <app-button
              size="sm"
              icon="LockKeyhole"
              routerLink="/therapist/notes"
              [queryParams]="{ patient: ws.patientId }"
            >
              Private notes
            </app-button>
            <app-button size="sm" variant="danger-quiet" (click)="ending.set(true)"
              >End care</app-button
            >
          </div>
        </div>

        @if (ws.attention.length) {
          <div class="flags">
            @for (flag of ws.attention; track flag.reason) {
              <app-badge [tone]="words(flag.reason).tone">
                <app-icon [name]="words(flag.reason).icon" [size]="12" />
                {{ words(flag.reason).label }}
                @if (flag.detail) {
                  · {{ flag.detail }}
                }
              </app-badge>
            }
          </div>
        }

        <nav class="tabs" role="tablist">
          @for (t of tabs; track t.value) {
            <button
              role="tab"
              [attr.aria-selected]="tab() === t.value"
              [class.on]="tab() === t.value"
              (click)="open(t.value)"
            >
              {{ t.label }}
              @if (t.scope && !visible(t.value)) {
                <app-icon name="EyeOff" [size]="12" />
              }
            </button>
          }
        </nav>

        @switch (tab()) {
          @case ('overview') {
            <div class="layout">
              <app-card>
                <app-card-head title="Sessions" icon="CalendarDays" />
                @if (!ws.sessions.length) {
                  <p class="muted small">No sessions booked.</p>
                } @else {
                  <ul class="rows">
                    @for (s of ws.sessions; track s.appointmentId) {
                      <li>
                        <span class="strong small">{{ friendlyDay(s.startsAt) }}</span>
                        <span class="small muted"
                          >{{ time(s.startsAt) }} · {{ humanise(s.format) }}</span
                        >
                        <app-badge>{{ humanise(s.status) }}</app-badge>
                      </li>
                    }
                  </ul>
                }
              </app-card>
              <app-card>
                <app-card-head
                  title="What they share"
                  icon="Share2"
                  subtitle="Set by the patient; changes take effect at once."
                />
                <ul class="rows">
                  @for (scope of scopes; track scope.value) {
                    <li>
                      <app-icon
                        [name]="
                          ws.grantedScopes.includes(scope.value) ? 'CircleCheck' : 'CircleMinus'
                        "
                        [size]="16"
                        [class]="ws.grantedScopes.includes(scope.value) ? 'on' : 'off'"
                      />
                      <span class="small grow">{{ humanise(scope.value) }}</span>
                      <span class="caption">{{
                        ws.grantedScopes.includes(scope.value) ? 'Shared' : 'Not shared'
                      }}</span>
                    </li>
                  }
                  <li>
                    <app-icon name="BookOpen" [size]="16" class="off" />
                    <span class="small grow">Journal</span>
                    <span class="caption">Entry by entry only</span>
                  </li>
                </ul>
              </app-card>
            </div>
          }

          @case ('mood') {
            @if (!ws.moodVisible) {
              <app-card
                ><app-empty
                  icon="EyeOff"
                  title="Check-ins not shared"
                  hint="The patient has not shared their check-ins with you."
              /></app-card>
            } @else {
              <app-card>
                <div class="row-between wrap" style="margin-bottom: var(--s-4)">
                  <h3>{{ metricLabel() }}, daily average</h3>
                  <div class="row">
                    <select
                      class="compact"
                      [ngModel]="metric()"
                      (ngModelChange)="metric.set($event); loadSeries()"
                      aria-label="Metric"
                    >
                      @for (m of metrics; track m.value) {
                        <option [value]="m.value">{{ m.label }}</option>
                      }
                    </select>
                    <select
                      class="compact"
                      [ngModel]="days()"
                      (ngModelChange)="days.set(+$event); loadSeries()"
                      aria-label="Range"
                    >
                      <option [value]="30">30 days</option>
                      <option [value]="90">90 days</option>
                    </select>
                  </div>
                </div>
                @if (seriesLoading()) {
                  <app-skeleton [height]="200" />
                } @else if (!hasSeries()) {
                  <app-empty icon="ChartLine" title="No check-ins in this period" />
                } @else {
                  <app-line-chart
                    [points]="chart()"
                    [label]="metricLabel() + ', daily average over ' + days() + ' days'"
                    [min]="metricDef().min"
                    [max]="metricDef().max"
                    emptyWord="No check-in"
                  />
                  <p class="caption" style="margin-top: var(--s-2)">
                    Gaps are days without a check-in, not low scores.
                  </p>
                }
              </app-card>

              <app-card style="margin-top: var(--s-4)" [pad]="false">
                <div class="pad-head"><h3>Recent check-ins</h3></div>
                @if (!checkIns().length) {
                  <p class="muted small" style="padding: 0 var(--s-5) var(--s-5)">None yet.</p>
                } @else {
                  <table class="table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Mood</th>
                        <th>Anxiety</th>
                        <th>Stress</th>
                        <th>Sleep</th>
                        <th>Energy</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (c of checkIns().slice(0, 14); track c.checkInId) {
                        <tr>
                          <td>{{ dateTime(c.occurredAt) }}</td>
                          <td>{{ c.mood ?? '—' }}</td>
                          <td>{{ c.anxiety ?? '—' }}</td>
                          <td>{{ c.stress ?? '—' }}</td>
                          <td>{{ c.sleepHours ?? '—' }}</td>
                          <td>{{ c.energy ?? '—' }}</td>
                          <td class="note">{{ c.note || '' }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                }
              </app-card>
            }
          }

          @case ('goals') {
            @if (!ws.goalsVisible) {
              <app-card
                ><app-empty
                  icon="EyeOff"
                  title="Goals not shared"
                  hint="The patient has not shared their goals with you."
              /></app-card>
            } @else if (!goals().length) {
              <app-card
                ><app-empty
                  icon="Target"
                  title="No goals yet"
                  hint="Goals the patient sets will appear here."
              /></app-card>
            } @else {
              <div class="stack">
                @for (goal of goals(); track goal.goalId) {
                  <app-card>
                    <div class="row-between" style="align-items: flex-start">
                      <div>
                        <p class="strong">{{ goal.title }}</p>
                        <p class="caption">
                          {{ goal.category ? humanise(goal.category) + ' · ' : '' }}set
                          {{ date(goal.createdAt) }}
                          @if (goal.targetDate) {
                            · target {{ date(goal.targetDate) }}
                          }
                        </p>
                      </div>
                      <div class="row">
                        <app-badge
                          [tone]="
                            goal.status === 'ACHIEVED'
                              ? 'positive'
                              : goal.status === 'ACTIVE'
                                ? 'accent'
                                : 'neutral'
                          "
                        >
                          {{ humanise(goal.status) }}
                        </app-badge>
                        <app-button
                          size="sm"
                          variant="quiet"
                          [iconTrailing]="expanded() === goal.goalId ? 'ChevronUp' : 'ChevronDown'"
                          (click)="toggleGoal(goal)"
                        >
                          Details
                        </app-button>
                      </div>
                    </div>
                    @if (expanded() === goal.goalId) {
                      <div class="goal-detail">
                        <p class="eyebrow">Habits and tasks</p>
                        @if (!activities().length) {
                          <p class="small muted">None added.</p>
                        } @else {
                          <ul class="rows">
                            @for (a of activities(); track a.activityId) {
                              <li>
                                <app-icon
                                  [name]="a.kind === 'HABIT' ? 'Repeat' : 'SquareCheck'"
                                  [size]="15"
                                />
                                <span class="small grow">{{ a.title }}</span>
                                <span class="caption">
                                  {{ a.kind === 'HABIT' ? humanise(a.recurrence) : 'Once' }}
                                  @if (a.targetCount) {
                                    · target {{ a.targetCount }}
                                  }
                                </span>
                              </li>
                            }
                          </ul>
                        }
                        <p class="eyebrow" style="margin-top: var(--s-4)">Your comments</p>
                        @for (r of goalReviews(); track r.reviewId) {
                          <div class="comment">
                            <p class="small">{{ r.comment }}</p>
                            <p class="caption">{{ dateTime(r.createdAt) }}</p>
                          </div>
                        } @empty {
                          <p class="small muted">No comments yet.</p>
                        }
                        <app-field
                          label="Add a comment"
                          hint="The patient reads this on their goal."
                        >
                          <textarea
                            [(ngModel)]="goalComment"
                            name="goalComment"
                            rows="3"
                            maxlength="4000"
                          ></textarea>
                        </app-field>
                        <div class="row" style="justify-content: flex-end; margin-top: var(--s-3)">
                          <app-button
                            size="sm"
                            variant="primary"
                            [busy]="saving()"
                            [disabled]="!goalComment.trim()"
                            (click)="commentOn(goal)"
                          >
                            Send comment
                          </app-button>
                        </div>
                      </div>
                    }
                  </app-card>
                }
              </div>
            }
          }

          @case ('worksheets') {
            @if (!ws.worksheetsVisible) {
              <app-card
                ><app-empty
                  icon="EyeOff"
                  title="Worksheets not shared"
                  hint="The patient has not shared worksheets with you, so you cannot assign or read them."
              /></app-card>
            } @else {
              <div class="row-between" style="margin-bottom: var(--s-3)">
                <p class="muted small">{{ assignments().length }} assigned</p>
                <app-button size="sm" variant="primary" icon="Plus" (click)="assigning.set(true)"
                  >Assign</app-button
                >
              </div>
              @if (!assignments().length) {
                <app-card><app-empty icon="ClipboardList" title="Nothing assigned yet" /></app-card>
              } @else {
                <app-card [pad]="false">
                  <ul class="list">
                    @for (a of assignments(); track a.assignmentId) {
                      <li>
                        <div class="grow">
                          <p class="strong small">{{ templateTitle(a) }}</p>
                          <p class="caption">
                            Assigned {{ date(a.assignedAt) }}
                            @if (a.dueAt) {
                              · due {{ date(a.dueAt) }}
                            }
                          </p>
                        </div>
                        @if (overdue(a)) {
                          <app-badge tone="caution">Overdue</app-badge>
                        }
                        <app-badge [tone]="tone(a.status)">{{ humanise(a.status) }}</app-badge>
                        @if (a.status === 'SUBMITTED' || a.status === 'REVIEWED') {
                          <app-button
                            size="sm"
                            [variant]="a.status === 'SUBMITTED' ? 'tinted' : 'quiet'"
                            (click)="reviewing.set(a)"
                          >
                            {{ a.status === 'SUBMITTED' ? 'Review' : 'Open' }}
                          </app-button>
                        }
                      </li>
                    }
                  </ul>
                </app-card>
              }
            }
          }

          @case ('journal') {
            <div class="notice" style="margin-bottom: var(--s-4)">
              <app-icon name="Info" [size]="16" />
              <span
                >Only entries the patient chose to share, one at a time. They can stop sharing any
                of them whenever they like.</span
              >
            </div>
            @if (!journal().length) {
              <app-card><app-empty icon="BookOpen" title="No shared entries" /></app-card>
            } @else {
              <div class="stack">
                @for (entry of journal(); track entry.entryId) {
                  <app-card>
                    <div class="row-between">
                      <p class="strong">{{ entry.title || 'Untitled' }}</p>
                      <span class="caption">{{ dateTime(entry.createdAt) }}</span>
                    </div>
                    <p class="body">{{ entry.body }}</p>
                    @if (entry.mood || entry.tags?.length) {
                      <div class="row wrap" style="gap: var(--s-1); margin-top: var(--s-3)">
                        @if (entry.mood) {
                          <app-badge tone="accent">Mood {{ entry.mood }}/10</app-badge>
                        }
                        @for (tag of entry.tags ?? []; track tag) {
                          <app-badge>{{ tag }}</app-badge>
                        }
                      </div>
                    }
                  </app-card>
                }
              </div>
            }
          }

          @case ('sessions') {
            @if (!sessions().length) {
              <app-card><app-empty icon="Video" title="No sessions yet" /></app-card>
            } @else {
              <div class="stack">
                @for (s of sessions(); track s.sessionId) {
                  <app-card>
                    <div class="row-between">
                      <div>
                        <p class="strong small">{{ dateTime(s.scheduledStart) }}</p>
                        <p class="caption">
                          {{ humanise(s.mode) }}
                          @if (s.durationSeconds) {
                            · {{ minutes(s.durationSeconds) }} min
                          }
                        </p>
                      </div>
                      <app-badge [tone]="s.status === 'COMPLETED' ? 'positive' : 'neutral'">{{
                        humanise(s.status)
                      }}</app-badge>
                    </div>
                    @if (summaries()[s.sessionId]; as summary) {
                      <div class="comment" style="margin-top: var(--s-3)">
                        <p class="eyebrow">Summary for the patient</p>
                        <p class="small body">{{ summary }}</p>
                      </div>
                    }
                  </app-card>
                }
              </div>
              @if (!ws.sessionSummariesVisible) {
                <p class="caption" style="margin-top: var(--s-3)">
                  The patient has not shared session summaries as a scope; you still see the
                  summaries you wrote.
                </p>
              }
            }
          }
        }

        @if (assigning()) {
          <app-assign-worksheet
            [patientId]="ws.patientId"
            (dismissed)="assigning.set(false)"
            (assigned)="onAssigned($event)"
          />
        }
        @if (reviewing(); as a) {
          <app-review-worksheet
            [assignment]="a"
            [template]="templates()[a.templateId]"
            (dismissed)="reviewing.set(null)"
            (reviewed)="replaceAssignment($event)"
          />
        }
        @if (ending()) {
          <app-dialog
            title="End care"
            subtitle="Your access to this patient's data stops at once."
            (dismissed)="ending.set(false)"
          >
            <div class="stack">
              <p class="small muted">
                They keep their own goals, journal and progress. Your private notes stay yours. Your
                conversation becomes read-only.
              </p>
              <app-field label="Reason" hint="A code for reporting. The patient does not see it.">
                <select [(ngModel)]="endReason" name="endReason">
                  @for (r of endReasons; track r.value) {
                    <option [value]="r.value">{{ r.label }}</option>
                  }
                </select>
              </app-field>
            </div>
            <div footer>
              <app-button variant="quiet" (click)="ending.set(false)">Cancel</app-button>
              <app-button variant="danger" [busy]="saving()" (click)="endCare()"
                >End care</app-button
              >
            </div>
          </app-dialog>
        }
      }
    </div>
  `,
  styles: `
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--s-1);
      color: var(--ink-secondary);
    }
    .flags {
      display: flex;
      flex-wrap: wrap;
      gap: var(--s-2);
      margin: calc(-1 * var(--s-3)) 0 var(--s-5);
    }
    .tabs {
      display: flex;
      gap: var(--s-1);
      border-bottom: 1px solid var(--line);
      margin-bottom: var(--s-5);
      overflow-x: auto;
    }
    .tabs button {
      display: inline-flex;
      align-items: center;
      gap: var(--s-1);
      border: 0;
      background: none;
      padding: var(--s-3) var(--s-3);
      font-size: var(--t-small);
      font-weight: 500;
      color: var(--ink-secondary);
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      cursor: pointer;
      white-space: nowrap;
    }
    .tabs button.on {
      color: var(--accent-ink);
      border-bottom-color: var(--accent);
    }
    .layout {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--s-4);
      align-items: start;
    }
    @media (max-width: 860px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    .rows li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-2) 0;
    }
    .rows li + li {
      border-top: 1px solid var(--line);
    }
    .rows .on {
      color: var(--positive);
    }
    .rows .off {
      color: var(--ink-tertiary);
    }
    .list li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
    }
    .list li + li {
      border-top: 1px solid var(--line);
    }
    .compact {
      height: 32px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-sm);
      padding: 0 var(--s-2);
      background: var(--surface);
      font-size: var(--t-small);
    }
    .pad-head {
      padding: var(--s-5) var(--s-5) var(--s-3);
    }
    .table {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--t-small);
      font-variant-numeric: tabular-nums;
    }
    .table th {
      text-align: left;
      font-weight: 600;
      color: var(--ink-tertiary);
      font-size: var(--t-caption);
      padding: var(--s-2) var(--s-5);
    }
    .table td {
      padding: var(--s-2) var(--s-5);
      border-top: 1px solid var(--line);
    }
    .table .note {
      color: var(--ink-secondary);
      max-width: 280px;
    }
    .goal-detail {
      margin-top: var(--s-4);
      padding-top: var(--s-4);
      border-top: 1px solid var(--line);
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
    }
    .comment {
      background: var(--bg-sunken);
      border-radius: var(--r-sm);
      padding: var(--s-3);
    }
    .body {
      white-space: pre-wrap;
      margin-top: var(--s-2);
    }
  `,
})
export class PatientDetail {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  private readonly patientId = inject(ActivatedRoute).snapshot.paramMap.get('patientId') ?? '';

  protected readonly date = date;
  protected readonly dateTime = dateTime;
  protected readonly time = time;
  protected readonly friendlyDay = friendlyDay;
  protected readonly humanise = humanise;
  protected readonly label = patientLabel;
  protected readonly scopes = SCOPES;
  protected readonly metrics = METRICS;
  protected readonly endReasons = END_REASONS;
  protected readonly tone = worksheetTone;
  protected readonly overdue = isOverdue;

  protected readonly tabs: { value: Tab; label: string; scope: boolean }[] = [
    { value: 'overview', label: 'Overview', scope: false },
    { value: 'mood', label: 'Check-ins', scope: true },
    { value: 'goals', label: 'Goals', scope: true },
    { value: 'worksheets', label: 'Worksheets', scope: true },
    { value: 'journal', label: 'Shared journal', scope: false },
    { value: 'sessions', label: 'Sessions', scope: false },
  ];

  protected readonly ws = signal<PatientWorkspace | null>(null);
  protected readonly loading = signal(true);
  protected readonly missing = signal(false);
  protected readonly tab = signal<Tab>('overview');
  protected readonly saving = signal(false);

  protected readonly metric = signal('mood');
  protected readonly days = signal(30);
  protected readonly series = signal<SeriesPoint[]>([]);
  protected readonly seriesLoading = signal(false);
  protected readonly checkIns = signal<CheckIn[]>([]);

  protected readonly goals = signal<Goal[]>([]);
  protected readonly expanded = signal<string | null>(null);
  protected readonly activities = signal<Activity[]>([]);
  protected readonly goalReviews = signal<GoalReview[]>([]);
  protected goalComment = '';

  protected readonly assignments = signal<WorksheetAssignment[]>([]);
  protected readonly templates = signal<Record<string, WorksheetTemplate>>({});
  protected readonly assigning = signal(false);
  protected readonly reviewing = signal<WorksheetAssignment | null>(null);

  protected readonly journal = signal<JournalEntry[]>([]);
  protected readonly sessions = signal<TherapySession[]>([]);
  protected readonly summaries = signal<Record<string, string>>({});

  protected readonly ending = signal(false);
  protected endReason = 'TREATMENT_COMPLETED';

  private readonly loaded = new Set<Tab>();

  protected readonly metricDef = computed(
    () => METRICS.find((m) => m.value === this.metric()) ?? METRICS[0],
  );
  protected readonly metricLabel = computed(() => this.metricDef().label);
  protected readonly hasSeries = computed(() => this.series().some((p) => p.average !== null));

  /** One point per day, including days with no check-in, so gaps show as gaps. */
  protected readonly chart = computed<ChartPoint[]>(() => {
    const byDay = new Map(this.series().map((p) => [p.bucketStart, p]));
    const points: ChartPoint[] = [];
    for (let offset = -this.days() + 1; offset <= 0; offset++) {
      const day = isoDayOffset(offset);
      const p = byDay.get(day);
      points.push({
        label: DAY_LABEL.format(new Date(`${day}T12:00:00`)),
        value: p?.average === null || p?.average === undefined ? null : Number(p.average),
        note: p ? `${p.sampleCount} check-in(s), range ${p.min}–${p.max}` : undefined,
      });
    }
    return points;
  });

  constructor() {
    this.api.get<PatientWorkspace>(`/workspace/patients/${this.patientId}`).subscribe({
      next: (ws) => {
        this.ws.set(ws);
        this.loading.set(false);
      },
      error: (e) => {
        this.missing.set(e instanceof ApiError && e.status === 404);
        this.loading.set(false);
        if (!(e instanceof ApiError && e.status === 404)) this.toasts.error(describe(e));
      },
    });
  }

  protected visible(tab: Tab): boolean {
    const ws = this.ws();
    if (!ws) return false;
    switch (tab) {
      case 'mood':
        return ws.moodVisible;
      case 'goals':
        return ws.goalsVisible;
      case 'worksheets':
        return ws.worksheetsVisible;
      default:
        return true;
    }
  }

  protected open(tab: Tab): void {
    this.tab.set(tab);
    if (this.loaded.has(tab) || !this.visible(tab)) return;
    this.loaded.add(tab);
    const id = this.patientId;
    switch (tab) {
      case 'mood':
        this.loadSeries();
        this.api.get<CheckIn[]>(`/patients/${id}/checkins`).subscribe({
          next: (list) =>
            this.checkIns.set([...list].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))),
          error: () => {},
        });
        break;
      case 'goals':
        this.api
          .get<Goal[]>(`/patients/${id}/goals`)
          .subscribe({ next: (g) => this.goals.set(g), error: () => {} });
        break;
      case 'worksheets':
        this.api.get<WorksheetTemplate[]>('/worksheets/templates', { language: 'en' }).subscribe({
          next: (list) =>
            this.templates.set(Object.fromEntries(list.map((t) => [t.templateId, t]))),
          error: () => {},
        });
        this.api.get<WorksheetAssignment[]>(`/worksheets/patients/${id}/assignments`).subscribe({
          next: (list) =>
            this.assignments.set(
              [...list].sort((a, b) => b.assignedAt.localeCompare(a.assignedAt)),
            ),
          error: () => {},
        });
        break;
      case 'journal':
        this.api.get<JournalEntry[]>(`/journal/patients/${id}/shared`).subscribe({
          next: (list) =>
            this.journal.set([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
          error: () => {},
        });
        break;
      case 'sessions':
        this.api.get<TherapySession[]>('/sessions').subscribe({
          next: (list) => {
            const mine = list.filter((s) => s.patientId === id);
            this.sessions.set(mine);
            for (const s of mine.filter((x) => x.status === 'COMPLETED')) {
              this.api.get<{ content: string }>(`/sessions/${s.sessionId}/summary`).subscribe({
                next: (summary) =>
                  this.summaries.update((m) => ({ ...m, [s.sessionId]: summary.content })),
                error: () => {},
              });
            }
          },
          error: () => {},
        });
        break;
    }
  }

  protected loadSeries(): void {
    this.seriesLoading.set(true);
    const from = new Date(`${isoDayOffset(-this.days() + 1)}T00:00:00`).toISOString();
    const to = new Date().toISOString();
    this.api
      .get<{ points: SeriesPoint[] }>(`/patients/${this.patientId}/progress/series`, {
        metric: this.metric(),
        bucket: 'DAY',
        from,
        to,
      })
      .subscribe({
        next: (res) => {
          this.series.set(res.points ?? []);
          this.seriesLoading.set(false);
        },
        error: () => {
          this.series.set([]);
          this.seriesLoading.set(false);
        },
      });
  }

  protected toggleGoal(goal: Goal): void {
    if (this.expanded() === goal.goalId) {
      this.expanded.set(null);
      return;
    }
    this.expanded.set(goal.goalId);
    this.activities.set([]);
    this.goalReviews.set([]);
    this.goalComment = '';
    this.api
      .get<Activity[]>(`/goals/${goal.goalId}/activities`)
      .subscribe({ next: (a) => this.activities.set(a), error: () => {} });
    this.api
      .get<GoalReview[]>(`/goals/${goal.goalId}/reviews`)
      .subscribe({ next: (r) => this.goalReviews.set(r), error: () => {} });
  }

  protected commentOn(goal: Goal): void {
    this.saving.set(true);
    this.api
      .post<GoalReview>(`/goals/${goal.goalId}/reviews`, { comment: this.goalComment.trim() })
      .subscribe({
        next: (review) => {
          this.saving.set(false);
          this.goalReviews.update((list) => [...list, review]);
          this.goalComment = '';
          this.toasts.success('Comment sent.');
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected templateTitle(a: WorksheetAssignment): string {
    return this.templates()[a.templateId]?.title ?? 'Worksheet';
  }

  protected onAssigned(assignment: WorksheetAssignment): void {
    this.assigning.set(false);
    this.assignments.update((list) => [assignment, ...list]);
  }

  protected replaceAssignment(updated: WorksheetAssignment): void {
    this.assignments.update((list) =>
      list.map((a) => (a.assignmentId === updated.assignmentId ? updated : a)),
    );
  }

  protected minutes(seconds: number): number {
    return Math.round(seconds / 60);
  }

  protected words(reason: string) {
    return (
      ATTENTION_WORDS[reason] ?? { label: humanise(reason), icon: 'Flag', tone: 'neutral' as const }
    );
  }

  protected endCare(): void {
    this.saving.set(true);
    this.api.get<{ history?: Relationship[] }>('/care/relationships/me').subscribe({
      next: (care) => {
        const relationship = (care.history ?? []).find(
          (r) => r.patientId === this.patientId && r.status === 'ACTIVE',
        );
        if (!relationship) {
          this.saving.set(false);
          this.toasts.error('This relationship has already ended.');
          return;
        }
        this.api
          .post(`/care/relationships/${relationship.relationshipId}/end`, {
            reasonCode: this.endReason,
          })
          .subscribe({
            next: () => {
              this.saving.set(false);
              this.toasts.success('Care ended.');
              this.router.navigateByUrl('/therapist/patients');
            },
            error: (e) => {
              this.saving.set(false);
              this.toasts.error(describe(e));
            },
          });
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
