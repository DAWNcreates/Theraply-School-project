import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { date, humanise, todayIso } from '../../core/format';
import { Toasts } from '../../core/toast';
import type { Goal } from '../../core/models';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Activity {
  activityId: string;
  title: string;
  kind: 'HABIT' | 'TASK';
  recurrence?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  targetCount?: number;
}

interface GoalReview {
  reviewId?: string;
  therapistId?: string;
  comment: string;
  createdAt: string;
}

/**
 * Goals, and the small things that add up to them.
 *
 * <p>A goal here is a sentence plus a handful of activities that can be ticked off. The ticking is
 * the point: progress you can see beats progress you have to remember, and it gives the two of you
 * something concrete to talk about.
 */
@Component({
  selector: 'app-goals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, Badge, Empty, Icon, Dialog],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Goals</h1>
          <p>What you are working towards, and how it is going.</p>
        </div>
        <app-button variant="primary" icon="Plus" (click)="compose()">New goal</app-button>
      </div>

      @if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (!goals().length) {
        <app-card>
          <app-empty
            icon="Target"
            title="No goals yet"
            hint="A goal can be small. 'Walk three times a week' counts."
          >
            <app-button variant="primary" (click)="compose()">Set your first goal</app-button>
          </app-empty>
        </app-card>
      } @else {
        <div class="stack">
          @for (goal of goals(); track goal.goalId) {
            <app-card>
              <div class="row-between" style="align-items: flex-start">
                <div class="grow">
                  <div class="row" style="gap: var(--s-2)">
                    <p class="strong">{{ goal.title }}</p>
                    <app-badge [tone]="tone(goal.status)">{{ humanise(goal.status) }}</app-badge>
                  </div>
                  <p class="caption">
                    @if (goal.category) {
                      {{ humanise(goal.category) }} ·
                    }
                    @if (goal.targetDate) {
                      by {{ date(goal.targetDate) }} ·
                    }
                    started {{ date(goal.createdAt) }}
                  </p>
                </div>
                <div class="row" style="gap: var(--s-1)">
                  @if (goal.status === 'ACTIVE') {
                    <app-button
                      size="sm"
                      variant="quiet"
                      icon="Check"
                      (click)="setStatus(goal, 'ACHIEVED')"
                    >
                      Achieved
                    </app-button>
                    <app-button
                      size="sm"
                      variant="quiet"
                      icon="Pause"
                      (click)="setStatus(goal, 'PAUSED')"
                    ></app-button>
                  } @else if (goal.status === 'PAUSED') {
                    <app-button size="sm" variant="quiet" icon="Play" (click)="setStatus(goal, 'ACTIVE')">
                      Resume
                    </app-button>
                  }
                  <app-button
                    size="sm"
                    variant="quiet"
                    icon="ListPlus"
                    (click)="openActivities(goal)"
                  ></app-button>
                </div>
              </div>

              @if (activitiesFor(goal.goalId); as list) {
                @if (list.length) {
                  <ul class="activities">
                    @for (activity of list; track activity.activityId) {
                      <li>
                        <button
                          type="button"
                          class="tick"
                          [class.done]="ticked().has(activity.activityId)"
                          (click)="logActivity(activity)"
                          [attr.aria-label]="'Log ' + activity.title"
                        >
                          <app-icon name="Check" [size]="14" />
                        </button>
                        <span class="grow small">{{ activity.title }}</span>
                        <span class="caption">
                          {{ humanise(activity.kind) }}
                          @if (activity.recurrence) {
                            · {{ humanise(activity.recurrence) }}
                          }
                        </span>
                      </li>
                    }
                  </ul>
                }
              }

              @if (reviewsFor(goal.goalId); as reviews) {
                @if (reviews.length) {
                  <div class="reviews">
                    <p class="eyebrow">From your therapist</p>
                    @for (review of reviews; track review.createdAt) {
                      <p class="small muted">{{ review.comment }}</p>
                    }
                  </div>
                }
              }
            </app-card>
          }
        </div>
      }
    </div>

    @if (editing()) {
      <app-dialog title="New goal" (dismissed)="editing.set(false)">
        <div class="stack">
          <app-field label="What do you want to work towards?">
            <input [(ngModel)]="draftTitle" name="title" placeholder="Walk three times a week" />
          </app-field>
          <app-field label="Area" optional>
            <input [(ngModel)]="draftCategory" name="category" placeholder="sleep, work, self-care" />
          </app-field>
          <app-field label="Target date" optional>
            <input type="date" [(ngModel)]="draftDate" name="date" [min]="today" />
          </app-field>
        </div>
        <div footer>
          <app-button variant="quiet" (click)="editing.set(false)">Cancel</app-button>
          <app-button variant="primary" [busy]="saving()" (click)="save()">Create goal</app-button>
        </div>
      </app-dialog>
    }

    @if (activityFor(); as goal) {
      <app-dialog
        title="Add an activity"
        [subtitle]="goal.title"
        (dismissed)="activityFor.set(null)"
      >
        <div class="stack">
          <app-field label="What will you do?">
            <input [(ngModel)]="activityTitle" name="activityTitle" placeholder="A 20 minute walk" />
          </app-field>
          <div class="grid grid-2">
            <app-field label="Kind">
              <select [(ngModel)]="activityKind" name="kind">
                <option value="HABIT">Habit — something repeated</option>
                <option value="TASK">Task — something done once</option>
              </select>
            </app-field>
            @if (activityKind === 'HABIT') {
              <app-field label="How often">
                <select [(ngModel)]="activityRecurrence" name="recurrence">
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </app-field>
            }
          </div>
        </div>
        <div footer>
          <app-button variant="quiet" (click)="activityFor.set(null)">Cancel</app-button>
          <app-button variant="primary" [busy]="saving()" (click)="addActivity()">Add</app-button>
        </div>
      </app-dialog>
    }
  `,
  styles: `
    .activities {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
      margin-top: var(--s-4);
      padding-top: var(--s-4);
      border-top: 1px solid var(--line);
    }
    .activities li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
    }
    .tick {
      width: 26px;
      height: 26px;
      border-radius: var(--r-xs);
      border: 1px solid var(--line-strong);
      background: var(--surface);
      color: transparent;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex: none;
      transition:
        background var(--fast) var(--ease),
        border-color var(--fast) var(--ease);
    }
    .tick:hover {
      border-color: var(--accent);
    }
    .tick.done {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .reviews {
      margin-top: var(--s-4);
      padding: var(--s-3) var(--s-4);
      background: var(--accent-wash);
      border-radius: var(--r-md);
    }
  `,
})
export class Goals {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly date = date;
  protected readonly today = todayIso();

  protected readonly goals = signal<Goal[]>([]);
  protected readonly activities = signal<Record<string, Activity[]>>({});
  protected readonly reviews = signal<Record<string, GoalReview[]>>({});
  protected readonly ticked = signal<Set<string>>(new Set());
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly editing = signal(false);
  protected readonly activityFor = signal<Goal | null>(null);

  protected draftTitle = '';
  protected draftCategory = '';
  protected draftDate = '';
  protected activityTitle = '';
  protected activityKind: 'HABIT' | 'TASK' = 'HABIT';
  protected activityRecurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' = 'WEEKLY';

  constructor() {
    this.load();
  }

  private load(): void {
    const patientId = this.auth.me()?.id;
    if (!patientId) {
      this.loading.set(false);
      return;
    }
    this.api.get<Goal[]>(`/patients/${patientId}/goals`).subscribe({
      next: (list) => {
        this.goals.set(list);
        this.loading.set(false);
        for (const goal of list) {
          this.loadDetail(goal.goalId);
        }
      },
      error: () => this.loading.set(false),
    });
  }

  private loadDetail(goalId: string): void {
    this.api.get<Activity[]>(`/goals/${goalId}/activities`).subscribe({
      next: (list) => this.activities.update((map) => ({ ...map, [goalId]: list })),
      error: () => {},
    });
    this.api.get<GoalReview[]>(`/goals/${goalId}/reviews`).subscribe({
      next: (list) => this.reviews.update((map) => ({ ...map, [goalId]: list })),
      error: () => {},
    });
  }

  protected activitiesFor(goalId: string): Activity[] {
    return this.activities()[goalId] ?? [];
  }

  protected reviewsFor(goalId: string): GoalReview[] {
    return this.reviews()[goalId] ?? [];
  }

  protected tone(status: string): 'neutral' | 'accent' | 'positive' | 'caution' | 'critical' {
    switch (status) {
      case 'ACHIEVED':
        return 'positive';
      case 'ACTIVE':
        return 'accent';
      case 'PAUSED':
        return 'caution';
      default:
        return 'neutral';
    }
  }

  protected compose(): void {
    this.draftTitle = '';
    this.draftCategory = '';
    this.draftDate = '';
    this.editing.set(true);
  }

  protected save(): void {
    if (!this.draftTitle.trim()) {
      return;
    }
    this.saving.set(true);
    this.api
      .post<Goal>('/goals', {
        title: this.draftTitle.trim(),
        category: this.draftCategory.trim() || undefined,
        targetDate: this.draftDate || undefined,
      })
      .subscribe({
        next: (goal) => {
          this.saving.set(false);
          this.editing.set(false);
          this.goals.update((list) => [goal, ...list]);
          this.toasts.success('Goal created.');
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected setStatus(goal: Goal, status: Goal['status']): void {
    this.api.post<Goal>(`/goals/${goal.goalId}/status`, { status }).subscribe({
      next: (updated) => {
        this.goals.update((list) => list.map((g) => (g.goalId === updated.goalId ? updated : g)));
        this.toasts.success(status === 'ACHIEVED' ? 'Well done.' : 'Updated.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected openActivities(goal: Goal): void {
    this.activityTitle = '';
    this.activityFor.set(goal);
  }

  protected addActivity(): void {
    const goal = this.activityFor();
    if (!goal || !this.activityTitle.trim()) {
      return;
    }
    this.saving.set(true);
    this.api
      .post<Activity>(`/goals/${goal.goalId}/activities`, {
        title: this.activityTitle.trim(),
        kind: this.activityKind,
        recurrence: this.activityKind === 'HABIT' ? this.activityRecurrence : undefined,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.activityFor.set(null);
          this.loadDetail(goal.goalId);
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  protected logActivity(activity: Activity): void {
    this.api
      .post(`/activities/${activity.activityId}/logs`, {
        occurredOn: todayIso(),
        completed: true,
      })
      .subscribe({
        next: () => {
          this.ticked.update((set) => new Set(set).add(activity.activityId));
          this.toasts.success('Logged for today.');
        },
        error: (e) => this.toasts.error(describe(e)),
      });
  }
}
