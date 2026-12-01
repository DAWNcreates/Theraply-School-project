import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { date, dateTime, humanise } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Badge, Card, Empty } from '../../ui/surfaces';
import { Icon } from '../../ui/icon';

interface Assignment {
  assignmentId: string;
  templateId: string;
  patientId: string;
  therapistId: string;
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'SUBMITTED' | 'REVIEWED';
  dueAt?: string;
  assignedAt: string;
}

interface TemplateField {
  key: string;
  label: string;
  type?: string;
  help?: string;
}

interface Template {
  templateId: string;
  code: string;
  version: number;
  language: string;
  title: string;
  description?: string;
  fields?: TemplateField[] | Record<string, unknown>;
}

interface Submission {
  assignmentId: string;
  answers: Record<string, string>;
  submittedAt: string;
}

/**
 * Worksheets a therapist assigned, and filling them in.
 *
 * <p>The form is built from the template's field definitions, so a new worksheet in the backend
 * appears here without a code change. Answers are encrypted at rest and visible only to the
 * therapist who assigned the worksheet — the page says so, once, where someone is about to write
 * something personal into a box.
 */
@Component({
  selector: 'app-patient-worksheets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, Field, Card, Badge, Empty, Icon, Dialog],
  template: `
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Worksheets</h1>
          <p>Exercises your therapist assigned, and what you have sent back.</p>
        </div>
      </div>

      @if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (!assignments().length) {
        <app-card>
          <app-empty
            icon="ClipboardList"
            title="Nothing assigned"
            hint="If your therapist gives you an exercise between sessions, it will appear here."
          />
        </app-card>
      } @else {
        <div class="stack">
          @for (assignment of assignments(); track assignment.assignmentId) {
            <app-card>
              <div class="row-between" style="align-items: flex-start">
                <div class="grow">
                  <div class="row" style="gap: var(--s-2)">
                    <p class="strong">{{ titleOf(assignment) }}</p>
                    <app-badge [tone]="tone(assignment.status)">
                      {{ humanise(assignment.status) }}
                    </app-badge>
                    @if (overdue(assignment)) {
                      <app-badge tone="caution">Overdue</app-badge>
                    }
                  </div>
                  <p class="caption">
                    Assigned {{ date(assignment.assignedAt) }}
                    @if (assignment.dueAt) {
                      · due {{ date(assignment.dueAt) }}
                    }
                  </p>
                  @if (descriptionOf(assignment)) {
                    <p class="small muted" style="margin-top: var(--s-2)">
                      {{ descriptionOf(assignment) }}
                    </p>
                  }
                </div>
                <app-button
                  [variant]="assignment.status === 'REVIEWED' ? 'quiet' : 'primary'"
                  (click)="open(assignment)"
                >
                  {{ assignment.status === 'ASSIGNED' ? 'Start' : 'Open' }}
                </app-button>
              </div>
            </app-card>
          }
        </div>
      }
    </div>

    @if (working(); as assignment) {
      <app-dialog
        [title]="titleOf(assignment)"
        [subtitle]="descriptionOf(assignment)"
        (dismissed)="working.set(null)"
      >
        @if (assignment.status === 'REVIEWED') {
          <div class="notice notice-accent" style="margin-bottom: var(--s-4)">
            <app-icon name="MessageSquare" [size]="16" />
            <span>Your therapist has read this and left a note in your session summary.</span>
          </div>
        }

        <div class="stack">
          @for (field of fieldsOf(assignment); track field.key) {
            <app-field [label]="field.label" [hint]="field.help ?? ''">
              @if (field.type === 'SHORT_TEXT') {
                <input
                  [ngModel]="answers()[field.key] ?? ''"
                  (ngModelChange)="setAnswer(field.key, $event)"
                  [name]="field.key"
                  [disabled]="readOnly()"
                />
              } @else if (field.type === 'SCALE') {
                <input
                  type="number"
                  min="0"
                  max="10"
                  [ngModel]="answers()[field.key] ?? ''"
                  (ngModelChange)="setAnswer(field.key, $event)"
                  [name]="field.key"
                  [disabled]="readOnly()"
                />
              } @else {
                <textarea
                  rows="4"
                  [ngModel]="answers()[field.key] ?? ''"
                  (ngModelChange)="setAnswer(field.key, $event)"
                  [name]="field.key"
                  [disabled]="readOnly()"
                ></textarea>
              }
            </app-field>
          }
        </div>

        @if (!readOnly()) {
          <p class="caption" style="margin-top: var(--s-4)">
            Your answers are encrypted and go only to the therapist who assigned this.
          </p>
        }

        <div footer>
          <app-button variant="quiet" (click)="working.set(null)">Close</app-button>
          @if (!readOnly()) {
            <app-button variant="primary" [busy]="saving()" (click)="submit(assignment)">
              Send to my therapist
            </app-button>
          }
        </div>
      </app-dialog>
    }
  `,
})
export class PatientWorksheets {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly date = date;
  protected readonly dateTime = dateTime;

  protected readonly assignments = signal<Assignment[]>([]);
  protected readonly templates = signal<Record<string, Template>>({});
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly working = signal<Assignment | null>(null);
  protected readonly answers = signal<Record<string, string>>({});

  protected readonly readOnly = computed(() => {
    const status = this.working()?.status;
    return status === 'SUBMITTED' || status === 'REVIEWED';
  });

  constructor() {
    this.api.get<Template[]>('/worksheets/templates', { language: 'en' }).subscribe({
      next: (list) =>
        this.templates.set(Object.fromEntries(list.map((t) => [t.templateId, t]))),
      error: () => {},
    });
    this.api.get<Assignment[]>('/worksheets/assignments').subscribe({
      next: (list) => {
        this.assignments.set(
          [...list].sort((a, b) => b.assignedAt.localeCompare(a.assignedAt)),
        );
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected titleOf(assignment: Assignment): string {
    return this.templates()[assignment.templateId]?.title ?? 'Worksheet';
  }

  protected descriptionOf(assignment: Assignment): string {
    return this.templates()[assignment.templateId]?.description ?? '';
  }

  /** Templates carry their fields as JSON; tolerate both a list and a keyed object. */
  protected fieldsOf(assignment: Assignment): TemplateField[] {
    const fields = this.templates()[assignment.templateId]?.fields;
    if (Array.isArray(fields)) {
      return fields as TemplateField[];
    }
    if (fields && typeof fields === 'object') {
      return Object.entries(fields).map(([key, value]) => {
        const definition = (value ?? {}) as Record<string, string>;
        return {
          key,
          label: definition['label'] ?? humanise(key),
          type: definition['type'],
          help: definition['help'],
        };
      });
    }
    return [{ key: 'response', label: 'Your response', type: 'LONG_TEXT' }];
  }

  protected tone(status: string): 'neutral' | 'accent' | 'positive' | 'caution' | 'critical' {
    switch (status) {
      case 'REVIEWED':
        return 'positive';
      case 'SUBMITTED':
        return 'accent';
      case 'IN_PROGRESS':
        return 'caution';
      default:
        return 'neutral';
    }
  }

  protected overdue(assignment: Assignment): boolean {
    return (
      !!assignment.dueAt &&
      assignment.status !== 'SUBMITTED' &&
      assignment.status !== 'REVIEWED' &&
      new Date(assignment.dueAt).getTime() < Date.now()
    );
  }

  protected setAnswer(key: string, value: string): void {
    this.answers.update((current) => ({ ...current, [key]: value }));
  }

  protected open(assignment: Assignment): void {
    this.answers.set({});
    this.working.set(assignment);

    if (assignment.status === 'ASSIGNED') {
      this.api.post<Assignment>(`/worksheets/assignments/${assignment.assignmentId}/start`).subscribe({
        next: (updated) => this.replace(updated),
        error: () => {},
      });
    }
    if (assignment.status !== 'ASSIGNED') {
      this.api
        .get<Submission>(`/worksheets/assignments/${assignment.assignmentId}/submission`)
        .subscribe({
          next: (submission) => this.answers.set(submission.answers ?? {}),
          error: () => {},
        });
    }
  }

  protected submit(assignment: Assignment): void {
    this.saving.set(true);
    this.api
      .post<Submission>(`/worksheets/assignments/${assignment.assignmentId}/submit`, {
        answers: this.answers(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.working.set(null);
          this.replace({ ...assignment, status: 'SUBMITTED' });
          this.toasts.success('Sent to your therapist.');
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }

  private replace(assignment: Assignment): void {
    this.assignments.update((list) =>
      list.map((a) => (a.assignmentId === assignment.assignmentId ? assignment : a)),
    );
  }
}
