import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Api } from '../../core/api';
import { date, patientLabel } from '../../core/format';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Reveal, Tilt } from '../../ui/motion';
import { Skeleton } from '../../ui/surfaces';
import { AssignWorksheet, ReviewWorksheet, WorksheetAssignment, WorksheetTemplate, fieldsOf, isOverdue } from './worksheet-dialogs';
import type { PatientSummary } from './workspace';

/**
 * Les fiches, sur toute la patientèle.
 *
 * <p>Les fiches rendues passent en premier : c'est la partie qui attend le thérapeute. Maquette :
 * un tableau en trois colonnes — à relire, chez le patient, relues — se lit de gauche à droite comme
 * le trajet d'une fiche. La bibliothèque en dessous montre les questions de chaque modèle : les
 * modèles sont versionnés et publiés centralement, une fiche pointe toujours vers les questions
 * exactes auxquelles le patient a répondu.
 */
@Component({
  selector: 'app-therapist-worksheets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar, Button, Icon, Reveal, Tilt, Skeleton, AssignWorksheet, ReviewWorksheet],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div><span class="eyebrow-row">Clinique</span><h1>Fiches</h1><p>Ce qui attend votre relecture, ce qui est en cours chez vos patients, et la bibliothèque.</p></div>
        <app-button variant="primary" icon="Plus" (click)="assigning.set(true)">Confier une fiche</app-button>
      </header>

      @if (loading()) {
        <div class="board"><app-skeleton [height]="300" /><app-skeleton [height]="300" /><app-skeleton [height]="300" /></div>
      } @else {
        <div class="board" data-note="worksheets.board">
          @for (col of columns(); track col.key; let c = $index) {
            <section class="col" [attr.data-col]="col.key" [appReveal]="c">
              <header><span class="dot"></span><h2>{{ col.title }}</h2><span class="count">{{ col.items.length }}</span></header>
              <p class="caption">{{ col.hint }}</p>
              <div class="cards">
                @for (a of col.items; track a.assignmentId; let i = $index) {
                  <button type="button" class="card" [style.--i]="i" [class.late]="overdue(a)" (click)="col.key !== 'open' ? reviewing.set(a) : null" [attr.aria-label]="title(a) + ', ' + label(a.patientId)">
                    <span class="row"><app-avatar [who]="a.patientId" [size]="28" /><span class="small strong">{{ label(a.patientId) }}</span></span>
                    <span class="t">{{ title(a) }}</span>
                    <span class="meta caption">
                      @if (col.key === 'open') { {{ a.status === 'IN_PROGRESS' ? 'Commencée' : 'Pas encore ouverte' }}{{ a.dueAt ? ' · pour le ' + date(a.dueAt) : '' }} }
                      @else { Confiée le {{ date(a.assignedAt) }} }
                    </span>
                    @if (overdue(a)) { <span class="late-tag"><app-icon name="Clock" [size]="12" /> Échéance passée</span> }
                    @if (col.key === 'review') { <span class="cta">Relire <app-icon name="ArrowRight" [size]="14" /></span> }
                  </button>
                } @empty {
                  <p class="none caption">{{ col.empty }}</p>
                }
              </div>
            </section>
          }
        </div>

        <h2 class="sec" appReveal>Bibliothèque</h2>
        <div class="library" data-note="worksheets.library">
          @for (t of library(); track t.templateId; let i = $index) {
            <article class="tpl" appTilt="5" [appReveal]="i">
              <div class="t-head"><span class="ti"><app-icon name="FileText" [size]="20" /></span><div class="grow"><h3>{{ t.title }}</h3><p class="caption">v{{ t.version }} · {{ fields(t).length }} questions</p></div></div>
              <p class="small muted">{{ t.description }}</p>
              <ol>@for (f of fields(t).slice(0, 4); track f.key) { <li>{{ f.label }}</li> }</ol>
              <app-button size="sm" variant="tinted" icon="Send" (click)="assigning.set(true)">Confier</app-button>
            </article>
          }
        </div>
      }
    </div>

    @if (assigning()) { <app-assign-worksheet [patientIds]="patientIds()" (dismissed)="assigning.set(false)" (assigned)="onAssigned($event)" /> }
    @if (reviewing(); as a) { <app-review-worksheet [assignment]="a" [template]="templates()[a.templateId]" (dismissed)="reviewing.set(null)" (reviewed)="replace($event)" /> }
  `,
  styles: `
    .board { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s-5); align-items: start; }
    .col { padding: var(--s-4); border-radius: 24px; background: var(--bg-sunken); border: 1px solid var(--line); min-height: 280px; }
    .col header { display: flex; align-items: center; gap: 10px; }
    .col h2 { font-size: 16px; flex: 1; }
    .dot { width: 10px; height: 10px; border-radius: 50%; }
    [data-col='review'] .dot { background: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 20%, transparent); animation: breathe 2s infinite; }
    [data-col='open'] .dot { background: var(--sun); }
    [data-col='done'] .dot { background: var(--positive); }
    [data-col='review'] { background: var(--grad-soft); border-color: var(--accent-line); }
    .count { min-width: 26px; height: 26px; border-radius: 999px; display: grid; place-items: center; font-size: 12.5px; font-weight: 700; background: var(--surface); }
    .col > .caption { margin: 4px 0 12px; }
    .cards { display: grid; gap: 8px; }
    .card { display: grid; gap: 6px; text-align: left; padding: 12px 14px; border-radius: 16px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; color: var(--ink); box-shadow: var(--shadow-sm); animation: card-in .5s var(--ease-spring) calc(var(--i) * 60ms) both; transition: transform .3s var(--ease-out), box-shadow var(--base); }
    [data-col='open'] .card { cursor: default; }
    .card:hover { transform: translateY(-2px) rotate(-.4deg); box-shadow: var(--shadow-md); }
    @keyframes card-in { from { opacity: 0; transform: translateY(10px) scale(.96); } }
    .card .row { gap: 8px; }
    .t { font-weight: 650; font-size: 14.5px; }
    .late { border-color: #ffd9a8; }
    .late-tag { display: inline-flex; gap: 4px; align-items: center; font-size: 11.5px; font-weight: 700; color: var(--caution); }
    .cta { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 650; color: var(--accent-ink); }
    .none { padding: 16px; text-align: center; border: 1.5px dashed var(--line-strong); border-radius: 14px; }
    .sec { font-size: 20px; margin: var(--s-10) 0 var(--s-4); }
    .library { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: var(--s-4); }
    .tpl { display: grid; gap: 10px; align-content: start; padding: var(--s-5); border-radius: 22px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); }
    .t-head { display: flex; gap: 12px; align-items: center; }
    .t-head h3 { font-size: 16px; }
    .ti { width: 44px; height: 52px; border-radius: 8px 16px 8px 8px; background: var(--grad); color: #fff; display: grid; place-items: center; flex: none; }
    .tpl ol { list-style: decimal; padding-left: 20px; display: grid; gap: 3px; font-size: 13px; color: var(--ink-secondary); }
    .tpl app-button { justify-self: start; }
    @media (max-width: 1000px) { .board { grid-template-columns: 1fr; } }
  `,
})
export class TherapistWorksheets {
  private readonly api = inject(Api);

  protected readonly date = date;
  protected readonly label = patientLabel;
  protected readonly overdue = isOverdue;
  protected readonly fields = fieldsOf;

  protected readonly assignments = signal<WorksheetAssignment[]>([]);
  protected readonly library = signal<WorksheetTemplate[]>([]);
  protected readonly patientIds = signal<string[]>([]);
  protected readonly loading = signal(true);
  protected readonly assigning = signal(false);
  protected readonly reviewing = signal<WorksheetAssignment | null>(null);

  protected readonly templates = computed(() => Object.fromEntries(this.library().map((t) => [t.templateId, t])) as Record<string, WorksheetTemplate>);
  private readonly sorted = computed(() => [...this.assignments()].sort((a, b) => b.assignedAt.localeCompare(a.assignedAt)));

  protected readonly columns = computed(() => [
    { key: 'review', title: 'À relire', hint: 'Rendues par vos patients — elles attendent votre retour.', empty: 'Rien à relire. Tout est à jour.', items: this.sorted().filter((a) => a.status === 'SUBMITTED') },
    { key: 'open', title: 'Chez le patient', hint: 'Confiées, pas encore rendues.', empty: 'Aucune fiche en cours.', items: this.sorted().filter((a) => a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS') },
    { key: 'done', title: 'Relues', hint: 'Votre retour a été envoyé.', empty: 'Pas encore de fiche relue.', items: this.sorted().filter((a) => a.status === 'REVIEWED').slice(0, 12) },
  ]);

  constructor() {
    this.api.get<WorksheetTemplate[]>('/worksheets/templates', { language: 'fr' }).subscribe({ next: (l) => this.library.set(l), error: () => {} });
    this.api.get<PatientSummary[]>('/workspace/patients').subscribe({ next: (l) => this.patientIds.set(l.filter((p) => (p.grantedScopes ?? []).includes('WORKSHEETS')).map((p) => p.patientId)), error: () => {} });
    this.api.get<WorksheetAssignment[]>('/worksheets/assignments').subscribe({
      next: (l) => {
        this.assignments.set(l);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected title(a: WorksheetAssignment): string {
    return this.templates()[a.templateId]?.title ?? 'Fiche';
  }

  protected onAssigned(a: WorksheetAssignment): void {
    this.assigning.set(false);
    this.assignments.update((list) => [a, ...list]);
  }

  protected replace(u: WorksheetAssignment): void {
    this.assignments.update((list) => list.map((a) => (a.assignmentId === u.assignmentId ? u : a)));
  }
}
