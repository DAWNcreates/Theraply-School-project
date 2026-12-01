import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../core/api';
import { date, humanise, patientLabel } from '../../core/format';
import { Button } from '../../ui/button';
import { Badge, Card, CardHead, Empty, Skeleton } from '../../ui/surfaces';
import {
  AssignWorksheet,
  ReviewWorksheet,
  WorksheetAssignment,
  WorksheetTemplate,
  fieldsOf,
  isOverdue,
  worksheetTone,
} from './worksheet-dialogs';
import type { PatientSummary } from './workspace';

/**
 * Worksheets across the caseload.
 *
 * <p>Submitted work comes first — it is the part waiting on the therapist. The library below it is
 * read-only here: templates are versioned and published centrally, so an assignment always points
 * at the exact questions the patient answered.
 */
@Component({
  selector: 'app-therapist-worksheets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    Button,
    Card,
    CardHead,
    Badge,
    Empty,
    Skeleton,
    AssignWorksheet,
    ReviewWorksheet,
  ],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Worksheets</h1>
          <p>Exercises you have assigned, answers waiting for feedback, and the library.</p>
        </div>
        <app-button
          variant="primary"
          icon="Plus"
          [disabled]="!patientIds().length"
          (click)="assigning.set(true)"
        >
          Assign
        </app-button>
      </div>

      @if (loading()) {
        <div class="stack">
          <app-skeleton [height]="120" />
          <app-skeleton [height]="120" />
        </div>
      } @else {
        <div class="stack-lg">
          <app-card [pad]="false">
            <div class="head">
              <app-card-head
                title="Waiting for your feedback"
                icon="Inbox"
                [subtitle]="
                  toReview().length ? toReview().length + ' submitted' : 'Nothing waiting'
                "
              />
            </div>
            @if (toReview().length) {
              <ul class="list">
                @for (a of toReview(); track a.assignmentId) {
                  <li>
                    <div class="grow">
                      <p class="strong small">{{ title(a) }}</p>
                      <p class="caption">
                        <a [routerLink]="['/therapist/patients', a.patientId]">{{
                          label(a.patientId)
                        }}</a>
                        · assigned {{ date(a.assignedAt) }}
                      </p>
                    </div>
                    <app-button size="sm" variant="tinted" (click)="reviewing.set(a)"
                      >Review</app-button
                    >
                  </li>
                }
              </ul>
            }
          </app-card>

          <app-card [pad]="false">
            <div class="head">
              <app-card-head
                title="In progress"
                icon="Hourglass"
                [subtitle]="open().length + ' with patients'"
              />
            </div>
            @if (!open().length) {
              <p class="muted small pad">Nothing out with patients right now.</p>
            } @else {
              <ul class="list">
                @for (a of open(); track a.assignmentId) {
                  <li>
                    <div class="grow">
                      <p class="strong small">{{ title(a) }}</p>
                      <p class="caption">
                        <a [routerLink]="['/therapist/patients', a.patientId]">{{
                          label(a.patientId)
                        }}</a>
                        @if (a.dueAt) {
                          · due {{ date(a.dueAt) }}
                        }
                      </p>
                    </div>
                    @if (overdue(a)) {
                      <app-badge tone="caution">Overdue</app-badge>
                    }
                    <app-badge [tone]="tone(a.status)">{{ humanise(a.status) }}</app-badge>
                  </li>
                }
              </ul>
            }
          </app-card>

          @if (reviewed().length) {
            <app-card [pad]="false">
              <div class="head"><app-card-head title="Reviewed" icon="CircleCheck" /></div>
              <ul class="list">
                @for (a of reviewed(); track a.assignmentId) {
                  <li>
                    <div class="grow">
                      <p class="small">{{ title(a) }}</p>
                      <p class="caption">{{ label(a.patientId) }}</p>
                    </div>
                    <app-button size="sm" variant="quiet" (click)="reviewing.set(a)"
                      >Open</app-button
                    >
                  </li>
                }
              </ul>
            </app-card>
          }

          <div>
            <h3 style="margin-bottom: var(--s-3)">Library</h3>
            @if (!library().length) {
              <app-card>
                <app-empty
                  icon="Library"
                  title="The library is empty"
                  hint="Worksheet templates are published by the platform team."
                />
              </app-card>
            } @else {
              <div class="grid grid-3">
                @for (t of library(); track t.templateId) {
                  <app-card>
                    <p class="strong">{{ t.title }}</p>
                    @if (t.description) {
                      <p class="small muted" style="margin-top: var(--s-1)">{{ t.description }}</p>
                    }
                    <ul class="fields">
                      @for (f of fields(t); track f.key) {
                        <li class="caption">{{ f.label }}</li>
                      }
                    </ul>
                    <p class="caption" style="margin-top: var(--s-2)">
                      Version {{ t.version }} · {{ t.language.toUpperCase() }}
                    </p>
                  </app-card>
                }
              </div>
            }
          </div>
        </div>
      }

      @if (assigning()) {
        <app-assign-worksheet
          [patientIds]="patientIds()"
          (dismissed)="assigning.set(false)"
          (assigned)="onAssigned($event)"
        />
      }
      @if (reviewing(); as a) {
        <app-review-worksheet
          [assignment]="a"
          [template]="templates()[a.templateId]"
          (dismissed)="reviewing.set(null)"
          (reviewed)="replace($event)"
        />
      }
    </div>
  `,
  styles: `
    .head {
      padding: var(--s-5) var(--s-5) 0;
    }
    .pad {
      padding: 0 var(--s-5) var(--s-5);
    }
    .list li {
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-5);
      border-top: 1px solid var(--line);
    }
    .fields {
      margin-top: var(--s-3);
      display: flex;
      flex-direction: column;
      gap: 2px;
      list-style: disc;
      padding-left: var(--s-4);
    }
  `,
})
export class TherapistWorksheets {
  private readonly api = inject(Api);

  protected readonly date = date;
  protected readonly humanise = humanise;
  protected readonly label = patientLabel;
  protected readonly tone = worksheetTone;
  protected readonly overdue = isOverdue;
  protected readonly fields = fieldsOf;

  protected readonly assignments = signal<WorksheetAssignment[]>([]);
  protected readonly library = signal<WorksheetTemplate[]>([]);
  protected readonly patientIds = signal<string[]>([]);
  protected readonly loading = signal(true);
  protected readonly assigning = signal(false);
  protected readonly reviewing = signal<WorksheetAssignment | null>(null);

  protected readonly templates = computed(
    () =>
      Object.fromEntries(this.library().map((t) => [t.templateId, t])) as Record<
        string,
        WorksheetTemplate
      >,
  );
  private readonly sorted = computed(() =>
    [...this.assignments()].sort((a, b) => b.assignedAt.localeCompare(a.assignedAt)),
  );
  protected readonly toReview = computed(() =>
    this.sorted().filter((a) => a.status === 'SUBMITTED'),
  );
  protected readonly open = computed(() =>
    this.sorted().filter((a) => a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS'),
  );
  protected readonly reviewed = computed(() =>
    this.sorted()
      .filter((a) => a.status === 'REVIEWED')
      .slice(0, 20),
  );

  constructor() {
    this.api.get<WorksheetTemplate[]>('/worksheets/templates', { language: 'en' }).subscribe({
      next: (list) => this.library.set(list),
      error: () => {},
    });
    this.api.get<PatientSummary[]>('/workspace/patients').subscribe({
      next: (list) =>
        this.patientIds.set(
          list
            .filter((p) => (p.grantedScopes ?? []).includes('WORKSHEETS'))
            .map((p) => p.patientId),
        ),
      error: () => {},
    });
    this.api.get<WorksheetAssignment[]>('/worksheets/assignments').subscribe({
      next: (list) => {
        this.assignments.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected title(a: WorksheetAssignment): string {
    return this.templates()[a.templateId]?.title ?? 'Worksheet';
  }

  protected onAssigned(a: WorksheetAssignment): void {
    this.assigning.set(false);
    this.assignments.update((list) => [a, ...list]);
  }

  protected replace(updated: WorksheetAssignment): void {
    this.assignments.update((list) =>
      list.map((a) => (a.assignmentId === updated.assignmentId ? updated : a)),
    );
  }
}
