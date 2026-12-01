import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { dateTime, humanise, patientLabel } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Field } from '../../ui/field';
import { Icon } from '../../ui/icon';

export interface WorksheetField {
  key: string;
  label: string;
  type?: string;
  help?: string;
}

export interface WorksheetTemplate {
  templateId: string;
  code: string;
  version: number;
  language: string;
  title: string;
  description?: string;
  fields?: WorksheetField[] | Record<string, unknown>;
}

export interface WorksheetAssignment {
  assignmentId: string;
  templateId: string;
  patientId: string;
  therapistId: string;
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'SUBMITTED' | 'REVIEWED';
  dueAt?: string;
  assignedAt: string;
}

interface Submission {
  assignmentId: string;
  answers: Record<string, string>;
  submittedAt: string;
}

interface Review {
  assignmentId: string;
  comment: string;
  reviewedAt: string;
}

/** Templates carry their fields as JSON; tolerate both a list and a keyed object. */
export function fieldsOf(template: WorksheetTemplate | undefined): WorksheetField[] {
  const fields = template?.fields;
  if (Array.isArray(fields)) {
    return fields as WorksheetField[];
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
  return [];
}

export function worksheetTone(status: string): 'neutral' | 'accent' | 'positive' | 'caution' {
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

export function isOverdue(assignment: WorksheetAssignment): boolean {
  return (
    !!assignment.dueAt &&
    (assignment.status === 'ASSIGNED' || assignment.status === 'IN_PROGRESS') &&
    new Date(assignment.dueAt).getTime() < Date.now()
  );
}

/**
 * Give a patient a worksheet.
 *
 * <p>The patient list is the caseload, and the backend refuses anyone outside it — the picker
 * simply agrees with that rule rather than offering a choice that can only fail.
 */
@Component({
  selector: 'app-assign-worksheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Dialog, Button, Field, Icon],
  template: `
    <app-dialog title="Assign a worksheet" (dismissed)="dismissed.emit()">
      <div class="stack">
        @if (!patientId()) {
          <app-field label="Patient">
            <select [(ngModel)]="chosenPatient" name="patient">
              <option value="" disabled>Choose a patient</option>
              @for (id of patientIds(); track id) {
                <option [value]="id">{{ label(id) }}</option>
              }
            </select>
          </app-field>
        } @else {
          <p class="small muted">For {{ label(patientId()) }}</p>
        }

        @if (!templates().length) {
          <div class="notice">
            <app-icon name="Info" [size]="16" />
            <span
              >The worksheet library is empty. Templates are published by the platform team.</span
            >
          </div>
        } @else {
          <div class="templates" role="radiogroup" aria-label="Worksheet">
            @for (template of templates(); track template.templateId) {
              <button
                type="button"
                class="template"
                role="radio"
                [attr.aria-checked]="chosenTemplate === template.templateId"
                [class.on]="chosenTemplate === template.templateId"
                (click)="chosenTemplate = template.templateId"
              >
                <span class="strong small">{{ template.title }}</span>
                @if (template.description) {
                  <span class="caption">{{ template.description }}</span>
                }
                <span class="caption"
                  >{{ fieldCount(template) }} question(s) · v{{ template.version }}</span
                >
              </button>
            }
          </div>
        }

        <app-field
          label="Due"
          optional
          hint="A gentle deadline. It raises a flag for you, nothing for them."
        >
          <input type="date" [(ngModel)]="due" name="due" />
        </app-field>
      </div>
      <div footer>
        <app-button variant="quiet" (click)="dismissed.emit()">Cancel</app-button>
        <app-button
          variant="primary"
          [busy]="saving()"
          [disabled]="!chosenTemplate || !(patientId() || chosenPatient)"
          (click)="assign()"
        >
          Assign
        </app-button>
      </div>
    </app-dialog>
  `,
  styles: `
    .templates {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
    }
    .template {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      text-align: left;
      padding: var(--s-3) var(--s-4);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--surface);
      cursor: pointer;
    }
    .template:hover {
      border-color: var(--ink-tertiary);
    }
    .template.on {
      border-color: var(--accent);
      background: var(--accent-wash);
      box-shadow: var(--ring);
    }
  `,
})
export class AssignWorksheet implements OnInit {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  /** Fixed patient, when opened from their workspace. */
  readonly patientId = input('');
  /** The caseload, when the patient is to be chosen. */
  readonly patientIds = input<string[]>([]);
  readonly dismissed = output<void>();
  readonly assigned = output<WorksheetAssignment>();

  protected readonly label = patientLabel;
  protected readonly templates = signal<WorksheetTemplate[]>([]);
  protected readonly saving = signal(false);
  protected chosenPatient = '';
  protected chosenTemplate = '';
  protected due = '';

  ngOnInit(): void {
    this.api.get<WorksheetTemplate[]>('/worksheets/templates', { language: 'en' }).subscribe({
      next: (list) => this.templates.set(list),
      error: () => {},
    });
  }

  protected fieldCount(template: WorksheetTemplate): number {
    return fieldsOf(template).length;
  }

  protected assign(): void {
    this.saving.set(true);
    this.api
      .post<WorksheetAssignment>('/worksheets/assignments', {
        patientId: this.patientId() || this.chosenPatient,
        templateId: this.chosenTemplate,
        // End of the chosen day, in the therapist's own zone.
        dueAt: this.due ? new Date(`${this.due}T23:59:00`).toISOString() : null,
      })
      .subscribe({
        next: (assignment) => {
          this.saving.set(false);
          this.toasts.success('Worksheet assigned.');
          this.assigned.emit(assignment);
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}

/**
 * Read a patient's answers and write feedback on them.
 *
 * <p>The feedback is for the patient to read. The dialog says so beside the box, because the
 * other place a therapist writes — a private note — is the opposite, and mixing them up is the
 * one mistake here that matters.
 */
@Component({
  selector: 'app-review-worksheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Dialog, Button, Field, Icon],
  template: `
    <app-dialog
      [title]="template()?.title ?? 'Worksheet'"
      [subtitle]="label(assignment().patientId)"
      (dismissed)="dismissed.emit()"
    >
      @if (loading()) {
        <p class="muted">Loading…</p>
      } @else if (!submission()) {
        <p class="muted">Nothing submitted yet.</p>
      } @else {
        <div class="stack">
          <p class="caption">Submitted {{ dateTime(submission()!.submittedAt) }}</p>
          @for (field of fields(); track field.key) {
            <div class="answer">
              <p class="small strong">{{ field.label }}</p>
              <p class="body">{{ submission()!.answers[field.key] || '—' }}</p>
            </div>
          }
          @for (extra of extraAnswers(); track extra[0]) {
            <div class="answer">
              <p class="small strong">{{ humanise(extra[0]) }}</p>
              <p class="body">{{ extra[1] || '—' }}</p>
            </div>
          }

          <hr class="divider" />

          @if (review()) {
            <div class="notice notice-accent">
              <app-icon name="MessageSquareText" [size]="16" />
              <div>
                <p class="strong small">Your feedback · {{ dateTime(review()!.reviewedAt) }}</p>
                <p class="body">{{ review()!.comment }}</p>
              </div>
            </div>
          } @else {
            <app-field
              label="Feedback"
              hint="The patient reads this. Private thoughts belong in a private note."
            >
              <textarea [(ngModel)]="comment" name="comment" maxlength="4000" rows="4"></textarea>
            </app-field>
          }
        </div>
      }
      <div footer>
        <app-button variant="quiet" (click)="dismissed.emit()">Close</app-button>
        @if (submission() && !review()) {
          <app-button
            variant="primary"
            [busy]="saving()"
            [disabled]="!comment.trim()"
            (click)="send()"
          >
            Send feedback
          </app-button>
        }
      </div>
    </app-dialog>
  `,
  styles: `
    .answer {
      display: flex;
      flex-direction: column;
      gap: var(--s-1);
    }
    .body {
      white-space: pre-wrap;
      color: var(--ink);
    }
  `,
})
export class ReviewWorksheet implements OnInit {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  readonly assignment = input.required<WorksheetAssignment>();
  readonly template = input<WorksheetTemplate | undefined>(undefined);
  readonly dismissed = output<void>();
  readonly reviewed = output<WorksheetAssignment>();

  protected readonly label = patientLabel;
  protected readonly dateTime = dateTime;
  protected readonly humanise = humanise;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly submission = signal<Submission | null>(null);
  protected readonly review = signal<Review | null>(null);
  protected comment = '';

  protected fields(): WorksheetField[] {
    return fieldsOf(this.template());
  }

  /** Answers to keys the template no longer lists — shown rather than silently dropped. */
  protected extraAnswers(): [string, string][] {
    const known = new Set(this.fields().map((f) => f.key));
    return Object.entries(this.submission()?.answers ?? {}).filter(([key]) => !known.has(key));
  }

  ngOnInit(): void {
    const id = this.assignment().assignmentId;
    this.api.get<Submission>(`/worksheets/assignments/${id}/submission`).subscribe({
      next: (s) => {
        this.submission.set(s);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    if (this.assignment().status === 'REVIEWED') {
      this.api.get<Review>(`/worksheets/assignments/${id}/review`).subscribe({
        next: (r) => this.review.set(r),
        error: () => {},
      });
    }
  }

  protected send(): void {
    this.saving.set(true);
    this.api
      .post<Review>(`/worksheets/assignments/${this.assignment().assignmentId}/review`, {
        comment: this.comment.trim(),
      })
      .subscribe({
        next: (review) => {
          this.saving.set(false);
          this.review.set(review);
          this.toasts.success('Feedback sent.');
          this.reviewed.emit({ ...this.assignment(), status: 'REVIEWED' });
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}
