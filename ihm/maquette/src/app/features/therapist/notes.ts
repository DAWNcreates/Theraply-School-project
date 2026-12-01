import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Api, describe } from '../../core/api';
import { dateTime, patientLabel } from '../../core/format';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Skeleton } from '../../ui/surfaces';
import type { PatientSummary } from './workspace';

interface Note {
  noteId: string;
  patientId: string;
  sessionId?: string;
  content: string;
  revision: number;
  createdAt: string;
  updatedAt?: string;
}

interface Revision {
  revision: number;
  content: string;
  createdAt: string;
}

type Piece = { text: string; kind: 'same' | 'add' | 'del' };

/**
 * Les notes privées.
 *
 * <p>Le texte le plus protégé du produit : lisible par son auteur et par personne d'autre — ni le
 * patient, ni un confrère, ni un administrateur. La page ne ressemble volontairement à rien de ce
 * que voit le patient (fond sombre, cadenas, typographie de carnet) : la différence se ressent
 * avant de se lire. Rien n'est écrasé : réviser une note garde l'ancien texte, et l'historique
 * montre mot à mot ce qui a changé.
 */
@Component({
  selector: 'app-notes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Avatar, Button, Dialog, Icon, Reveal, Skeleton],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Clinique</span>
          <h1>Notes privées</h1>
          <p>Visibles par vous seul·e. Jamais montrées au patient, jamais indexées, jamais exportées vers lui.</p>
        </div>
      </header>

      <div class="layout">
        <aside class="people" appReveal="1">
          <p class="eyebrow">Patients</p>
          @for (p of caseload(); track p) {
            <button type="button" [class.on]="selected() === p" (click)="select(p)">
              <app-avatar [who]="p" [size]="36" /><span class="grow small strong">{{ label(p) }}</span>
              @if (selected() === p) { <app-icon name="ChevronRight" [size]="16" /> }
            </button>
          }
        </aside>

        <section class="vault" data-note="notes.vault">
          <header class="v-head">
            <span class="padlock"><app-icon name="LockKeyhole" [size]="20" /></span>
            <div class="grow">
              <p class="v-title">{{ selected() ? label(selected()) : 'Choisissez un patient' }}</p>
              <p class="v-sub">Carnet privé · {{ notes().length }} note{{ notes().length > 1 ? 's' : '' }}</p>
            </div>
          </header>

          @if (!selected()) {
            <div class="v-empty"><app-icon name="BookLock" [size]="40" /><p>Les notes sont rangées par patient. Choisissez-en un à gauche.</p></div>
          } @else {
            <div class="composer">
              <textarea [(ngModel)]="draft" rows="4" placeholder="Observation, hypothèse, point à surveiller…" aria-label="Nouvelle note privée"></textarea>
              <div class="c-foot">
                <span class="hint"><app-icon name="EyeOff" [size]="13" /> {{ label(selected()).split(' ')[0] }} ne verra jamais ce texte.</span>
                <app-button size="sm" variant="primary" icon="Lock" [busy]="saving()" [disabled]="!draft.trim()" (click)="write()">Enregistrer</app-button>
              </div>
            </div>

            @if (loading()) {
              <app-skeleton [height]="120" />
            } @else {
              <ol class="notes">
                @for (n of notes(); track n.noteId; let i = $index) {
                  <li class="note" [appReveal]="i">
                    <div class="n-meta">
                      <span>{{ dateTime(n.createdAt) }}</span>
                      @if (n.sessionId) { <span class="chip">Après séance</span> }
                      @if (n.revision > 1) { <button type="button" class="chip link" (click)="showHistory(n)">Révision {{ n.revision }} · historique</button> }
                    </div>
                    @if (editing() === n.noteId) {
                      <textarea [(ngModel)]="revision" rows="5" aria-label="Réviser la note"></textarea>
                      <div class="c-foot"><span class="hint">L’ancienne version est conservée.</span><div class="row"><app-button size="sm" variant="quiet" (click)="editing.set(null)">Annuler</app-button><app-button size="sm" variant="primary" [busy]="saving()" [disabled]="!revision.trim() || revision.trim() === n.content" (click)="revise(n)">Enregistrer la révision</app-button></div></div>
                    } @else {
                      <p class="n-body">{{ n.content }}</p>
                      <button type="button" class="edit" (click)="edit(n)"><app-icon name="PenLine" [size]="14" /> Réviser</button>
                    }
                  </li>
                } @empty {
                  <li class="v-empty small"><p>Pas encore de note pour ce patient.</p></li>
                }
              </ol>
            }
          }
        </section>
      </div>
    </div>

    @if (history(); as h) {
      <app-dialog title="Historique de la note" subtitle="Chaque révision, et ce qui a changé par rapport à la précédente." (dismissed)="history.set(null)">
        <ol class="history" data-note="notes.history">
          @for (r of h; track r.revision) {
            <li>
              <p class="caption strong">Révision {{ r.revision }} · {{ dateTime(r.createdAt) }}</p>
              <p class="diff">@for (piece of r.pieces; track $index) {<span [class]="piece.kind">{{ piece.text }}</span>}</p>
            </li>
          }
        </ol>
      </app-dialog>
    }
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 260px minmax(0, 1fr); gap: var(--s-6); align-items: start; }
    .people { position: sticky; top: 96px; display: grid; gap: 4px; }
    .people .eyebrow { margin-bottom: 6px; }
    .people button { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 14px; border: 0; background: none; text-align: left; cursor: pointer; color: var(--ink); transition: background var(--fast); }
    .people button:hover { background: var(--surface-hover); }
    .people button.on { background: #221d33; color: #f1eefb; }
    .vault { min-height: 520px; border-radius: 28px; padding: var(--s-6); background: radial-gradient(circle at 100% 0%, #2c2547, #1b1729 55%); color: #ece8f8; box-shadow: var(--shadow-lg); border: 1px solid #332b4d; position: relative; overflow: hidden; }
    .vault::after { content: ''; position: absolute; inset: 0; pointer-events: none; background-image: radial-gradient(rgba(255,255,255,.035) 1px, transparent 1px); background-size: 16px 16px; }
    .v-head { position: relative; z-index: 1; display: flex; gap: 14px; align-items: center; padding-bottom: var(--s-4); margin-bottom: var(--s-5); border-bottom: 1px solid #3a3256; }
    .padlock { width: 46px; height: 46px; border-radius: 15px; display: grid; place-items: center; background: #3a3256; color: #ffd27a; animation: lock 3.2s ease-in-out infinite; }
    @keyframes lock { 0%, 90%, 100% { transform: rotate(0); } 93% { transform: rotate(-10deg); } 96% { transform: rotate(8deg); } }
    .v-title { font-size: 20px; font-weight: 700; font-family: var(--font-display); }
    .v-sub { font-size: 13px; color: #a9a1c3; }
    .v-empty { position: relative; z-index: 1; display: grid; justify-items: center; gap: 10px; padding: var(--s-12) 0; color: #a9a1c3; text-align: center; }
    .composer, .notes { position: relative; z-index: 1; }
    .composer { display: grid; gap: 8px; margin-bottom: var(--s-6); }
    textarea { width: 100%; border-radius: 16px; padding: 14px 16px; resize: vertical; background: #14111f; border: 1.5px solid #3a3256; color: #f1eefb; line-height: 1.7; font-family: 'Cascadia Mono', ui-monospace, monospace; font-size: 14px; }
    textarea:focus { outline: none; border-color: #ffd27a; box-shadow: 0 0 0 4px rgba(255, 210, 122, .14); }
    textarea::placeholder { color: #6f6889; }
    .c-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .hint { display: inline-flex; gap: 6px; align-items: center; font-size: 12.5px; color: #a9a1c3; }
    .notes { display: grid; gap: var(--s-4); }
    .note { position: relative; padding: var(--s-4) var(--s-5); border-radius: 18px; background: rgba(255,255,255,.04); border: 1px solid #332b4d; }
    .note::before { content: ''; position: absolute; left: 0; top: 16px; bottom: 16px; width: 3px; border-radius: 3px; background: #ffd27a; opacity: .7; }
    .n-meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12.5px; color: #a9a1c3; margin-bottom: 8px; }
    .chip { font-size: 11.5px; padding: 2px 8px; border-radius: 999px; background: #3a3256; color: #d8d0f0; border: 0; }
    .chip.link { cursor: pointer; color: #ffd27a; }
    .n-body { white-space: pre-wrap; line-height: 1.75; font-family: "Cascadia Mono", ui-monospace, monospace; font-size: 13.5px; font-weight: 400; color: #ddd7f0; }
    .edit { margin-top: 8px; display: inline-flex; gap: 6px; align-items: center; border: 0; background: none; color: #a9a1c3; cursor: pointer; font-size: 13px; }
    .edit:hover { color: #ffd27a; }
    .history { display: grid; gap: var(--s-4); }
    .diff { margin-top: 6px; padding: 12px; border-radius: 12px; background: var(--bg-sunken); line-height: 1.8; white-space: pre-wrap; }
    .diff .add { background: var(--positive-tint); color: var(--positive); border-radius: 4px; padding: 0 2px; }
    .diff .del { background: var(--critical-tint); color: var(--critical-ink); text-decoration: line-through; border-radius: 4px; padding: 0 2px; }
    @media (max-width: 960px) { .layout { grid-template-columns: 1fr; } .people { position: static; grid-auto-flow: column; overflow-x: auto; } }
  `,
})
export class Notes {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly dateTime = dateTime;
  protected readonly label = patientLabel;

  private readonly patients = signal<string[]>([]);
  protected readonly selected = signal('');
  protected readonly notes = signal<Note[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly history = signal<(Revision & { pieces: Piece[] })[] | null>(null);
  protected draft = '';
  protected revision = '';

  /** The caseload, plus a patient named in the address if they are not on it any more. */
  protected readonly caseload = computed(() => {
    const list = this.patients();
    const chosen = this.selected();
    return chosen && !list.includes(chosen) ? [chosen, ...list] : list;
  });

  constructor() {
    this.api.get<PatientSummary[]>('/workspace/patients').subscribe({
      next: (list) => {
        this.patients.set(list.map((p) => p.patientId));
        if (!this.selected() && list.length) this.select(list[0].patientId);
      },
      error: () => {},
    });
    const wanted = this.route.snapshot.queryParamMap.get('patient');
    if (wanted) this.select(wanted);
  }

  protected select(patientId: string): void {
    this.selected.set(patientId);
    this.editing.set(null);
    this.draft = '';
    void this.router.navigate([], { queryParams: { patient: patientId }, replaceUrl: true });
    this.loading.set(true);
    this.api.get<Note[]>(`/clinical/patients/${patientId}/notes`).subscribe({
      next: (list) => {
        this.notes.set([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
        this.loading.set(false);
      },
      error: (e) => {
        this.notes.set([]);
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected write(): void {
    this.saving.set(true);
    this.api.post<Note>(`/clinical/patients/${this.selected()}/notes`, { content: this.draft.trim() }).subscribe({
      next: (n) => {
        this.saving.set(false);
        this.draft = '';
        this.notes.update((list) => [n, ...list]);
        this.toasts.success('Note privée enregistrée.');
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected edit(n: Note): void {
    this.revision = n.content;
    this.editing.set(n.noteId);
  }

  protected revise(n: Note): void {
    this.saving.set(true);
    this.api.put<Note>(`/clinical/notes/${n.noteId}`, { content: this.revision.trim() }).subscribe({
      next: (u) => {
        this.saving.set(false);
        this.editing.set(null);
        this.notes.update((list) => list.map((x) => (x.noteId === u.noteId ? { ...u } : x)));
        this.toasts.success('Révision enregistrée. L’ancienne version reste dans l’historique.');
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected showHistory(n: Note): void {
    this.api.get<Revision[]>(`/clinical/notes/${n.noteId}/revisions`).subscribe({
      next: (list) => {
        // Oldest first, then the current text: each version is compared with the one before it.
        const versions = [...list].sort((a, b) => a.revision - b.revision).concat({ revision: n.revision, content: n.content, createdAt: n.updatedAt ?? n.createdAt });
        const out = versions.map((v, i) => ({ ...v, pieces: i === 0 ? [{ text: v.content, kind: 'same' as const }] : diff(versions[i - 1].content, v.content) }));
        this.history.set(out.reverse());
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }
}

/** A word-level diff (longest common subsequence), enough to show what a revision changed. */
function diff(before: string, after: string): Piece[] {
  const a = before.split(/(\s+)/), b = after.split(/(\s+)/);
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Piece[] = [];
  const push = (text: string, kind: Piece['kind']) => {
    const last = out.at(-1);
    if (last && last.kind === kind) last.text += text;
    else out.push({ text, kind });
  };
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      push(a[i], 'same');
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      push(a[i++], 'del');
    } else {
      push(b[j++], 'add');
    }
  }
  while (i < m) push(a[i++], 'del');
  while (j < n) push(b[j++], 'add');
  return out;
}
