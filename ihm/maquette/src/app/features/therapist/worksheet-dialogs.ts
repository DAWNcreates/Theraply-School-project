import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { dateTime, humanise, isoDayOffset, patientLabel } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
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

export const WORKSHEET_STATUS: Record<string, string> = { ASSIGNED: 'Confiée', IN_PROGRESS: 'En cours', SUBMITTED: 'À relire', REVIEWED: 'Relue' };

/** Templates carry their fields as JSON; tolerate both a list and a keyed object. */
export function fieldsOf(template: WorksheetTemplate | undefined): WorksheetField[] {
  const fields = template?.fields;
  if (Array.isArray(fields)) return fields as WorksheetField[];
  if (fields && typeof fields === 'object') {
    return Object.entries(fields).map(([key, value]) => {
      const d = (value ?? {}) as Record<string, string>;
      return { key, label: d['label'] ?? humanise(key), type: d['type'], help: d['help'] };
    });
  }
  return [];
}

export function worksheetTone(status: string): 'neutral' | 'accent' | 'positive' | 'caution' {
  return ({ REVIEWED: 'positive', SUBMITTED: 'accent', IN_PROGRESS: 'caution' } as const)[status as 'REVIEWED'] ?? 'neutral';
}

export function isOverdue(a: WorksheetAssignment): boolean {
  return !!a.dueAt && (a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS') && new Date(a.dueAt).getTime() < Date.now();
}

/**
 * Confier une fiche à un patient.
 *
 * <p>La liste des patients est la patientèle, et le backend refuse quiconque n'en fait pas partie :
 * le sélecteur se contente d'être d'accord avec cette règle. Maquette : chaque modèle montre ses
 * questions en aperçu avant d'être choisi, et l'échéance se règle en un clic.
 */
@Component({
  selector: 'app-assign-worksheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Avatar, Dialog, Button, Icon],
  template: `
    <app-dialog title="Confier une fiche" [subtitle]="patientId() ? 'À ' + label(patientId()) : 'Choisissez le patient et l’exercice'" (dismissed)="dismissed.emit()">
      <div class="stack">
        @if (!patientId()) {
          <div class="people" role="radiogroup" aria-label="Patient">
            @for (idv of patientIds(); track idv) {
              <button type="button" role="radio" [attr.aria-checked]="chosenPatient() === idv" [class.on]="chosenPatient() === idv" (click)="chosenPatient.set(idv)">
                <app-avatar [who]="idv" [size]="40" /><span class="small strong">{{ label(idv).split(' ')[0] }}</span>
              </button>
            }
          </div>
        }
        <div class="templates" role="radiogroup" aria-label="Fiche">
          @for (t of templates(); track t.templateId) {
            <button type="button" class="template" role="radio" [attr.aria-checked]="chosenTemplate() === t.templateId" [class.on]="chosenTemplate() === t.templateId" (click)="chosenTemplate.set(t.templateId)">
              <span class="ti"><app-icon name="FileText" [size]="18" /></span>
              <span class="grow"><span class="strong small block">{{ t.title }}</span><span class="caption">{{ t.description }}</span></span>
              <span class="count">{{ fieldCount(t) }} q.</span>
            </button>
          }
        </div>
        @if (chosen(); as t) {
          <div class="preview">
            <p class="eyebrow">Aperçu — ce que verra le patient</p>
            <ol>@for (f of fields(t); track f.key) { <li>{{ f.label }}</li> }</ol>
          </div>
        }
        <div class="stack-sm">
          <span class="strong small">Échéance <span class="caption">— une échéance douce : elle vous alerte, elle ne pénalise pas le patient</span></span>
          <div class="dues">
            @for (d of quick; track d.days) { <button type="button" [class.on]="due === offset(d.days)" (click)="due = offset(d.days)">{{ d.label }}</button> }
            <input type="date" [(ngModel)]="due" name="due" aria-label="Date précise" />
          </div>
        </div>
      </div>
      <div footer>
        <app-button variant="quiet" (click)="dismissed.emit()">Annuler</app-button>
        <app-button variant="primary" icon="Send" [busy]="saving()" [disabled]="!chosenTemplate() || !(patientId() || chosenPatient())" (click)="assign()">Confier</app-button>
      </div>
    </app-dialog>
  `,
  styles: `
    .people { display: flex; gap: 8px; flex-wrap: wrap; }
    .people button { display: grid; justify-items: center; gap: 4px; padding: 10px 12px; border-radius: 16px; border: 2px solid var(--line); background: var(--surface); cursor: pointer; transition: all .25s var(--ease-spring); }
    .people button.on { border-color: var(--accent); background: var(--accent-wash); transform: translateY(-2px); }
    .templates { display: grid; gap: 8px; }
    .template { display: flex; gap: 12px; align-items: center; text-align: left; padding: 12px 14px; border-radius: 16px; border: 2px solid var(--line); background: var(--surface); cursor: pointer; transition: all .25s var(--ease); }
    .template:hover { border-color: var(--accent-line); }
    .template.on { border-color: var(--accent); background: var(--grad-soft); }
    .ti { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: var(--accent-tint); color: var(--accent-ink); flex: none; }
    .template.on .ti { background: var(--grad); color: #fff; }
    .block { display: block; }
    .count { font-size: 12px; font-weight: 700; color: var(--ink-tertiary); }
    .preview { padding: 12px 16px; border-radius: 14px; background: var(--bg-sunken); border: 1px dashed var(--line-strong); animation: fade .3s; }
    .preview ol { margin: 6px 0 0; padding-left: 20px; display: grid; gap: 4px; font-size: 14px; list-style: decimal; }
    .dues { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .dues button { height: 36px; padding: 0 14px; border-radius: 999px; border: 1.5px solid var(--line-strong); background: var(--surface); font-size: 13px; font-weight: 600; cursor: pointer; }
    .dues button.on { background: var(--grad); color: #fff; border-color: transparent; }
    .dues input { height: 36px; border: 1.5px solid var(--line-strong); border-radius: 999px; padding: 0 12px; background: var(--surface); }
  `,
})
export class AssignWorksheet implements OnInit {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  /** Fixed patient, when opened from their file. */
  readonly patientId = input('');
  /** The caseload, when the patient is to be chosen. */
  readonly patientIds = input<string[]>([]);
  readonly dismissed = output<void>();
  readonly assigned = output<WorksheetAssignment>();

  protected readonly label = patientLabel;
  protected readonly quick = [
    { days: 3, label: 'Dans 3 jours' },
    { days: 7, label: 'Avant la prochaine séance' },
    { days: 14, label: 'Dans 2 semaines' },
  ];
  protected readonly templates = signal<WorksheetTemplate[]>([]);
  protected readonly saving = signal(false);
  protected readonly chosenPatient = signal('');
  protected readonly chosenTemplate = signal('');
  protected readonly chosen = computed(() => this.templates().find((t) => t.templateId === this.chosenTemplate()));
  protected due = isoDayOffset(7);

  ngOnInit(): void {
    this.api.get<WorksheetTemplate[]>('/worksheets/templates', { language: 'fr' }).subscribe({ next: (l) => this.templates.set(l), error: () => {} });
  }

  protected offset(days: number): string {
    return isoDayOffset(days);
  }

  protected fields(t: WorksheetTemplate): WorksheetField[] {
    return fieldsOf(t);
  }

  protected fieldCount(t: WorksheetTemplate): number {
    return fieldsOf(t).length;
  }

  protected assign(): void {
    this.saving.set(true);
    this.api
      .post<WorksheetAssignment>('/worksheets/assignments', {
        patientId: this.patientId() || this.chosenPatient(),
        templateId: this.chosenTemplate(),
        // End of the chosen day, in the therapist's own zone.
        dueAt: this.due ? new Date(`${this.due}T23:59:00`).toISOString() : null,
      })
      .subscribe({
        next: (a) => {
          this.saving.set(false);
          this.toasts.success(`Fiche confiée à ${patientLabel(a.patientId).split(' ')[0]}.`);
          this.assigned.emit(a);
        },
        error: (e) => {
          this.saving.set(false);
          this.toasts.error(describe(e));
        },
      });
  }
}

/**
 * Lire les réponses d'un patient et lui répondre.
 *
 * <p>Ce retour est lu par le patient. La fenêtre le dit à côté de la zone de saisie, parce que
 * l'autre endroit où le thérapeute écrit — la note privée — est exactement l'inverse, et les
 * confondre est la seule erreur qui compte vraiment ici.
 */
@Component({
  selector: 'app-review-worksheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Dialog, Button, Field, Icon],
  template: `
    <app-dialog [title]="template()?.title ?? 'Fiche'" [subtitle]="label(assignment().patientId)" (dismissed)="dismissed.emit()">
      @if (loading()) {
        <p class="muted">Chargement…</p>
      } @else if (!submission()) {
        <p class="muted">Rien n’a encore été envoyé.</p>
      } @else {
        <div class="stack">
          <p class="caption">Envoyée le {{ dateTime(submission()!.submittedAt) }}</p>
          @for (f of fields(); track f.key; let i = $index) {
            <div class="answer" [style.--i]="i">
              <p class="q">{{ f.label }}</p>
              <p class="a">{{ submission()!.answers[f.key] || '—' }}</p>
            </div>
          }
          @for (extra of extraAnswers(); track extra[0]) {
            <div class="answer"><p class="q">{{ humanise(extra[0]) }}</p><p class="a">{{ extra[1] || '—' }}</p></div>
          }
          @if (review()) {
            <figure class="sent"><app-icon name="CircleCheck" [size]="18" /><blockquote><p class="caption">Votre retour, envoyé le {{ dateTime(review()!.reviewedAt) }}</p><p>{{ review()!.comment }}</p></blockquote></figure>
          } @else {
            <div class="visible-note"><app-icon name="Eye" [size]="15" /> <span><b>{{ label(assignment().patientId).split(' ')[0] }} lira ce retour.</b> Une réflexion pour vous seul·e va dans une note privée.</span></div>
            <app-field label="Votre retour">
              <textarea [(ngModel)]="comment" name="comment" maxlength="4000" rows="4" placeholder="Ce que vous remarquez, ce qui est encourageant, une piste pour la suite…"></textarea>
            </app-field>
          }
        </div>
      }
      <div footer>
        <app-button variant="quiet" (click)="dismissed.emit()">Fermer</app-button>
        @if (submission() && !review()) {
          <app-button variant="primary" icon="Send" [busy]="saving()" [disabled]="!comment.trim()" (click)="send()">Envoyer le retour</app-button>
        }
      </div>
    </app-dialog>
  `,
  styles: `
    .answer { padding: 12px 14px; border-radius: 14px; background: var(--bg-sunken); animation: rise .45s var(--ease-out) calc(var(--i, 0) * 70ms) both; }
    .q { font-size: 12.5px; font-weight: 700; color: var(--ink-tertiary); margin-bottom: 4px; }
    .a { white-space: pre-wrap; color: var(--ink); line-height: 1.6; }
    .visible-note { display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border-radius: 12px; background: var(--caution-tint); color: var(--caution); font-size: 13px; }
    .sent { display: flex; gap: 10px; margin: 0; padding: 12px; border-radius: 14px; background: var(--positive-tint); color: var(--positive); }
    .sent blockquote { margin: 0; color: var(--ink); }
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
    const idv = this.assignment().assignmentId;
    this.api.get<Submission>(`/worksheets/assignments/${idv}/submission`).subscribe({
      next: (s) => {
        this.submission.set(s);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    if (this.assignment().status === 'REVIEWED') {
      this.api.get<Review>(`/worksheets/assignments/${idv}/review`).subscribe({ next: (r) => this.review.set(r), error: () => {} });
    }
  }

  protected send(): void {
    this.saving.set(true);
    this.api.post<Review>(`/worksheets/assignments/${this.assignment().assignmentId}/review`, { comment: this.comment.trim() }).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.review.set(r);
        this.toasts.success('Retour envoyé.');
        this.reviewed.emit({ ...this.assignment(), status: 'REVIEWED' });
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }
}
