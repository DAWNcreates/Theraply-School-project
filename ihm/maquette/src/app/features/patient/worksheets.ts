import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, describe } from '../../core/api';
import { date, humanise } from '../../core/format';
import { NAMES } from '../../core/mock/data';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Badge, Empty, Skeleton } from '../../ui/surfaces';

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
  title: string;
  description?: string;
  fields?: unknown;
}

interface Submission {
  answers?: Record<string, string>;
}

const STAGES = ['ASSIGNED', 'IN_PROGRESS', 'SUBMITTED', 'REVIEWED'] as const;
const STAGE_LABEL: Record<string, string> = { ASSIGNED: 'Confiée', IN_PROGRESS: 'Commencée', SUBMITTED: 'Envoyée', REVIEWED: 'Relue' };

/**
 * Les fiches d'exercice confiées par le thérapeute.
 *
 * <p>L'original ouvrait toute la fiche dans une fenêtre modale. La maquette la déroule une question
 * à la fois, comme on le ferait sur papier avec quelqu'un : la question, son aide, la réponse — puis
 * une relecture de l'ensemble avant l'envoi. Les réponses sont conservées au fil de l'eau ; quitter
 * la fiche ne fait rien perdre. Chaque carte montre où en est la fiche, de « confiée » à « relue ».
 */
@Component({
  selector: 'app-patient-worksheets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Avatar, Button, Icon, Reveal, Badge, Empty, Skeleton],
  template: `
    <div class="page">
      @if (working(); as a) {
        <!-- ============================================================ runner -->
        <section class="runner" data-note="worksheets.runner">
          <header class="r-head">
            <button type="button" class="back" (click)="close()"><app-icon name="ArrowLeft" [size]="16" /> Toutes les fiches</button>
            <span class="caption">{{ saved() ? 'Réponses conservées' : '' }}</span>
          </header>
          <div class="r-title">
            <span class="eyebrow-row">{{ titleOf(a) }}</span>
            <div class="progress" role="progressbar" [attr.aria-valuenow]="step() + 1" aria-valuemin="1" [attr.aria-valuemax]="fields().length + 1">
              @for (f of fields(); track f.key; let i = $index) {
                <button type="button" class="pip" [class.done]="!!answers()[f.key]?.trim()" [class.on]="i === step()" (click)="go(i)" [attr.aria-label]="'Question ' + (i + 1)"></button>
              }
              <button type="button" class="pip end" [class.on]="step() === fields().length" (click)="go(fields().length)" aria-label="Relecture"></button>
            </div>
          </div>

          @if (step() < fields().length) {
            @for (f of [fields()[step()]]; track f.key) {
              <div class="question" [class.back-dir]="direction() < 0">
                <p class="qn">Question {{ step() + 1 }} sur {{ fields().length }}</p>
                <h2>{{ f.label }}</h2>
                @if (f.help) { <p class="help"><app-icon name="Lightbulb" [size]="16" /> {{ f.help }}</p> }
                @if (isScale(f)) {
                  <div class="scale" role="radiogroup" [attr.aria-label]="f.label">
                    @for (n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; track n) {
                      <button type="button" role="radio" [attr.aria-checked]="answers()[f.key] === '' + n" [class.on]="answers()[f.key] === '' + n" (click)="setAnswer(f.key, '' + n)" [style.--n]="n">{{ n }}</button>
                    }
                  </div>
                } @else if (f.type === 'textarea' || f.type === 'LONG_TEXT') {
                  <textarea class="answer" rows="6" [ngModel]="answers()[f.key] ?? ''" (ngModelChange)="setAnswer(f.key, $event)" placeholder="Prenez le temps qu’il faut. Quelques mots suffisent."></textarea>
                } @else {
                  <input class="answer" [ngModel]="answers()[f.key] ?? ''" (ngModelChange)="setAnswer(f.key, $event)" (keyup.enter)="next()" placeholder="Votre réponse" />
                }
              </div>
            }
          } @else {
            <div class="question review">
              <p class="qn">Relecture</p>
              <h2>Tout est-il comme vous le souhaitez ?</h2>
              <dl>
                @for (f of fields(); track f.key; let i = $index) {
                  <div class="qa" [class.empty]="!answers()[f.key]?.trim()">
                    <dt>{{ f.label }}</dt>
                    <dd>{{ answers()[f.key]?.trim() || 'Sans réponse — vous pouvez laisser vide.' }}</dd>
                    <button type="button" class="edit" (click)="go(i)" [attr.aria-label]="'Modifier : ' + f.label"><app-icon name="Pencil" [size]="14" /></button>
                  </div>
                }
              </dl>
              <p class="caption"><app-icon name="Eye" [size]="13" /> Seul·e {{ nameOf(a.therapistId) }} lira ces réponses.</p>
            </div>
          }

          <footer class="r-foot">
            <app-button variant="quiet" icon="ArrowLeft" [disabled]="step() === 0" (click)="prev()">Précédent</app-button>
            @if (step() < fields().length) {
              <app-button variant="primary" iconTrailing="ArrowRight" (click)="next()">{{ step() === fields().length - 1 ? 'Relire' : 'Suivant' }}</app-button>
            } @else {
              <app-button variant="primary" icon="Send" [busy]="saving()" (click)="submit(a)">Envoyer à {{ firstNameOf(a.therapistId) }}</app-button>
            }
          </footer>
        </section>
      } @else {
        <header class="page-head" appReveal>
          <div>
            <span class="eyebrow-row">Bien-être</span>
            <h1>Fiches</h1>
            <p>Les exercices que votre thérapeute vous confie entre deux séances. Une question à la fois, à votre rythme.</p>
          </div>
        </header>

        @if (loading()) {
          <div class="grid grid-2"><app-skeleton [height]="200" /><app-skeleton [height]="200" /></div>
        } @else if (!assignments().length) {
          <app-empty icon="ClipboardList" title="Aucune fiche pour l’instant" hint="Quand votre thérapeute vous en confiera une, elle apparaîtra ici avec son échéance." />
        } @else {
          <div class="cards">
            @for (a of assignments(); track a.assignmentId; let i = $index) {
              <article class="card" [class.todo]="a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS'" [appReveal]="i" [attr.data-note]="i === 0 ? 'worksheets.card' : null">
                <div class="c-top">
                  <span class="doc"><app-icon name="FileText" [size]="22" /></span>
                  <div class="grow">
                    <h2>{{ titleOf(a) }}</h2>
                    <p class="small muted">{{ descriptionOf(a) }}</p>
                  </div>
                </div>
                <ol class="stages" [attr.aria-label]="'État : ' + stageLabel(a.status)">
                  @for (s of stages; track s; let j = $index) {
                    <li [class.done]="j <= stageIndex(a.status)" [class.cur]="j === stageIndex(a.status)"><i></i><span>{{ stageLabel(s) }}</span></li>
                  }
                </ol>
                @if (reviews()[a.assignmentId]; as r) {
                  <figure class="review"><app-avatar [who]="a.therapistId" [size]="30" /><blockquote>« {{ r }} »</blockquote></figure>
                }
                <footer class="c-foot">
                  <span class="row small muted"><app-avatar [who]="a.therapistId" [size]="24" /> {{ nameOf(a.therapistId) }}</span>
                  <span class="grow"></span>
                  @if (a.dueAt && (a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS')) {
                    <app-badge [tone]="overdue(a) ? 'caution' : 'neutral'">{{ dueLabel(a) }}</app-badge>
                  }
                  @switch (a.status) {
                    @case ('ASSIGNED') { <app-button size="sm" variant="primary" iconTrailing="ArrowRight" (click)="open(a)">Commencer</app-button> }
                    @case ('IN_PROGRESS') { <app-button size="sm" variant="primary" iconTrailing="ArrowRight" (click)="open(a)">Reprendre</app-button> }
                    @default { <app-button size="sm" variant="secondary" icon="Eye" (click)="open(a, true)">Relire</app-button> }
                  }
                </footer>
              </article>
            }
          </div>
        }
      }
    </div>
  `,
  styles: `
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); gap: var(--s-5); }
    .card { display: flex; flex-direction: column; gap: var(--s-4); padding: var(--s-6); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); transition: box-shadow var(--base), transform .35s var(--ease-out); }
    .card:hover { box-shadow: var(--shadow-md); transform: translateY(-2px); }
    .card.todo { border-color: var(--accent-line); background: linear-gradient(180deg, var(--accent-wash), var(--surface) 40%); }
    .c-top { display: flex; gap: var(--s-4); }
    .c-top h2 { font-size: 18px; margin-bottom: 4px; }
    .doc { width: 50px; height: 58px; border-radius: 10px 18px 10px 10px; background: var(--grad); color: #fff; display: grid; place-items: center; flex: none; box-shadow: var(--shadow-glow); position: relative; }
    .stages { display: grid; grid-template-columns: repeat(4, 1fr); position: relative; }
    .stages li { display: grid; justify-items: center; gap: 6px; position: relative; font-size: 11.5px; color: var(--ink-tertiary); font-weight: 600; }
    .stages li::before { content: ''; position: absolute; top: 6px; left: -50%; width: 100%; height: 3px; background: var(--line); z-index: 0; }
    .stages li:first-child::before { display: none; }
    .stages li.done::before { background: var(--grad); }
    .stages i { width: 15px; height: 15px; border-radius: 50%; background: var(--surface); border: 3px solid var(--line-strong); position: relative; z-index: 1; transition: all .4s var(--ease-spring); }
    .stages .done i { background: var(--accent); border-color: var(--accent); }
    .stages .cur i { transform: scale(1.3); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 18%, transparent); }
    .stages .done span { color: var(--ink); }
    .review { display: flex; gap: 10px; margin: 0; padding: 10px 12px; border-radius: 14px; background: var(--positive-tint); }
    .review blockquote { margin: 0; font-size: var(--t-small); font-style: italic; }
    .c-foot { display: flex; align-items: center; gap: 8px; padding-top: var(--s-3); border-top: 1px solid var(--line); margin-top: auto; flex-wrap: wrap; }
    .c-foot .row { gap: 6px; }

    .runner { max-width: 760px; margin: 0 auto; min-height: calc(100vh - 160px); display: flex; flex-direction: column; }
    .r-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--s-6); }
    .back { display: inline-flex; align-items: center; gap: 6px; border: 0; background: none; color: var(--ink-secondary); font-weight: 600; cursor: pointer; }
    .r-title { display: grid; gap: var(--s-3); margin-bottom: var(--s-6); }
    .progress { display: flex; gap: 6px; }
    .pip { flex: 1; height: 8px; border-radius: 999px; border: 0; background: var(--line); cursor: pointer; transition: background .4s, transform .3s var(--ease-spring); padding: 0; }
    .pip.done { background: var(--accent-line); }
    .pip.on { background: var(--grad); transform: scaleY(1.5); }
    .pip.end { flex: .5; }
    .question { flex: 1; display: grid; align-content: start; gap: var(--s-4); padding: var(--s-8); border-radius: 28px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-lg); animation: q-in .5s var(--ease-out) both; }
    .question.back-dir { animation-name: q-in-back; }
    @keyframes q-in { from { opacity: 0; transform: translateX(40px); } }
    @keyframes q-in-back { from { opacity: 0; transform: translateX(-40px); } }
    .qn { font-size: 13px; font-weight: 700; color: var(--accent-ink); }
    .question h2 { font-size: 28px; line-height: 1.25; }
    .help { display: flex; gap: 8px; align-items: flex-start; padding: 12px 14px; border-radius: 14px; background: #fff9e8; color: #7a5310; font-size: var(--t-small); }
    :host-context([data-theme='dark']) .help { background: var(--caution-tint); color: #f3c77c; }
    .answer { width: 100%; border: 1.5px solid var(--line-strong); border-radius: 16px; padding: 14px 16px; font-size: 17px; line-height: 1.7; background: var(--surface); resize: vertical; }
    input.answer { height: 56px; }
    .answer:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 14%, transparent); }
    .scale { display: grid; grid-template-columns: repeat(11, 1fr); gap: 6px; }
    .scale button { aspect-ratio: 1; border-radius: 14px; border: 1.5px solid var(--line-strong); background: var(--surface); font-weight: 700; font-size: 16px; cursor: pointer; transition: all .3s var(--ease-spring); }
    .scale button:hover { border-color: var(--accent); transform: translateY(-3px); }
    .scale button.on { background: hsl(calc(140 - var(--n) * 14) 65% 52%); border-color: transparent; color: #fff; transform: scale(1.15); }
    .review dl { display: grid; gap: 10px; margin: 0; }
    .qa { position: relative; padding: 14px 48px 14px 16px; border-radius: 16px; background: var(--bg-sunken); }
    .qa dt { font-size: 12.5px; font-weight: 700; color: var(--ink-tertiary); margin-bottom: 4px; }
    .qa dd { margin: 0; white-space: pre-wrap; }
    .qa.empty dd { color: var(--ink-tertiary); font-style: italic; }
    .edit { position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; border-radius: 10px; border: 0; background: var(--surface); cursor: pointer; display: grid; place-items: center; color: var(--ink-secondary); }
    .r-foot { display: flex; justify-content: space-between; margin-top: var(--s-6); }
    @media (max-width: 760px) { .cards { grid-template-columns: 1fr; } .question { padding: var(--s-5); } .scale { grid-template-columns: repeat(6, 1fr); } }
  `,
})
export class PatientWorksheets {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly host = inject(ElementRef).nativeElement as HTMLElement;

  protected readonly stages = STAGES;
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly templates = signal<Record<string, Template>>({});
  protected readonly assignments = signal<Assignment[]>([]);
  protected readonly reviews = signal<Record<string, string>>({});
  protected readonly working = signal<Assignment | null>(null);
  protected readonly answers = signal<Record<string, string>>({});
  protected readonly step = signal(0);
  protected readonly direction = signal(1);

  protected readonly fields = computed(() => {
    const a = this.working();
    return a ? this.fieldsOf(a) : [];
  });

  constructor() {
    this.api.get<Template[]>('/worksheets/templates', { language: 'fr' }).subscribe({
      next: (list) => this.templates.set(Object.fromEntries(list.map((t) => [t.templateId, t]))),
      error: () => {},
    });
    this.api.get<Assignment[]>('/worksheets/assignments').subscribe({
      next: (list) => {
        const order = (a: Assignment) => (a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS' ? 0 : 1);
        this.assignments.set([...list].sort((a, b) => order(a) - order(b) || b.assignedAt.localeCompare(a.assignedAt)));
        this.loading.set(false);
        for (const a of list.filter((x) => x.status === 'REVIEWED')) {
          this.api.get<{ comment: string }>(`/worksheets/assignments/${a.assignmentId}/review`).subscribe({
            next: (r) => this.reviews.update((m) => ({ ...m, [a.assignmentId]: r.comment })),
            error: () => {},
          });
        }
      },
      error: () => this.loading.set(false),
    });
  }

  protected nameOf(idv: string): string {
    return NAMES[idv] ?? 'Votre thérapeute';
  }

  protected firstNameOf(idv: string): string {
    return this.nameOf(idv).split(' ')[0];
  }

  protected titleOf(a: Assignment): string {
    return this.templates()[a.templateId]?.title ?? 'Fiche';
  }

  protected descriptionOf(a: Assignment): string {
    return this.templates()[a.templateId]?.description ?? '';
  }

  protected stageIndex(status: string): number {
    return STAGES.indexOf(status as (typeof STAGES)[number]);
  }

  protected stageLabel(status: string): string {
    return STAGE_LABEL[status] ?? humanise(status);
  }

  protected isScale(f: TemplateField): boolean {
    return /sur 10/i.test(f.label);
  }

  /** Templates carry their fields as JSON; tolerate both a list and a keyed object. */
  protected fieldsOf(a: Assignment): TemplateField[] {
    const fields = this.templates()[a.templateId]?.fields;
    if (Array.isArray(fields)) return fields as TemplateField[];
    if (fields && typeof fields === 'object') {
      return Object.entries(fields).map(([key, value]) => {
        const d = (value ?? {}) as Record<string, string>;
        return { key, label: d['label'] ?? humanise(key), type: d['type'], help: d['help'] };
      });
    }
    return [{ key: 'response', label: 'Votre réponse', type: 'LONG_TEXT' }];
  }

  protected overdue(a: Assignment): boolean {
    return !!a.dueAt && new Date(a.dueAt).getTime() < Date.now();
  }

  protected dueLabel(a: Assignment): string {
    if (!a.dueAt) return '';
    const d = Math.ceil((new Date(a.dueAt).getTime() - Date.now()) / 86_400_000);
    return d < 0 ? 'Échéance passée — pas grave' : d === 0 ? 'Pour aujourd’hui' : d === 1 ? 'Pour demain' : `Dans ${d} jours`;
  }

  protected setAnswer(key: string, value: string): void {
    this.answers.update((current) => ({ ...current, [key]: value }));
    this.saved.set(true);
  }

  protected go(i: number): void {
    this.direction.set(i < this.step() ? -1 : 1);
    this.step.set(i);
    setTimeout(() => (this.host.querySelector('.answer') as HTMLElement | null)?.focus(), 60);
  }

  protected next(): void {
    this.go(Math.min(this.fields().length, this.step() + 1));
  }

  protected prev(): void {
    this.go(Math.max(0, this.step() - 1));
  }

  protected close(): void {
    this.working.set(null);
  }

  protected open(a: Assignment, review = false): void {
    this.answers.set({});
    this.saved.set(false);
    this.working.set(a);
    this.step.set(0);
    window.scrollTo({ top: 0 });
    if (a.status === 'ASSIGNED') {
      this.api.post<Assignment>(`/worksheets/assignments/${a.assignmentId}/start`).subscribe({ next: (u) => this.replace({ ...a, ...u }), error: () => {} });
    } else {
      this.api.get<Submission>(`/worksheets/assignments/${a.assignmentId}/submission`).subscribe({
        next: (s) => {
          this.answers.set(s.answers ?? {});
          if (review) this.step.set(this.fields().length);
        },
        error: () => {},
      });
    }
    setTimeout(() => (this.host.querySelector('.answer') as HTMLElement | null)?.focus(), 120);
  }

  protected submit(a: Assignment): void {
    this.saving.set(true);
    this.api.post<Submission>(`/worksheets/assignments/${a.assignmentId}/submit`, { answers: this.answers() }).subscribe({
      next: () => {
        this.saving.set(false);
        this.working.set(null);
        this.replace({ ...a, status: 'SUBMITTED' });
        this.toasts.success(`Fiche envoyée à ${this.firstNameOf(a.therapistId)}.`);
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  private replace(a: Assignment): void {
    this.assignments.update((list) => list.map((x) => (x.assignmentId === a.assignmentId ? a : x)));
  }
}
