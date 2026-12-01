import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Api, describe } from '../../core/api';
import { Auth } from '../../core/auth';
import { ago, capital, friendlyDay, time } from '../../core/format';
import { NAMES } from '../../core/mock/data';
import type { JournalEntry, MyCare } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { Confirm, Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { Reveal } from '../../ui/motion';
import { Badge, Empty, Skeleton } from '../../ui/surfaces';
import { MoodFace } from '../../ui/visuals';

const DRAFT_KEY = 'maquette.journal.brouillon';
const PROMPTS = [
  'Aujourd’hui, ce qui m’a pesé…',
  'Une chose qui s’est bien passée, même petite…',
  'Ce que je voudrais dire en séance…',
  'Mon corps, en ce moment, me dit…',
  'Si un ami vivait ma journée, je lui dirais…',
];
const SUGGESTED_TAGS = ['sommeil', 'examens', 'famille', 'fierté', 'fatigue', 'deuil', 'sortie'];

/**
 * Le journal.
 *
 * <p>Privé par défaut, et l'interface le dit là où ça compte : dans l'éditeur, et sur chaque
 * entrée partagée. Le partage se fait entrée par entrée, depuis l'entrée, en nommant le
 * thérapeute — il n'existe pas d'interrupteur « partager mon journal », ni ici ni dans le backend.
 * Maquette : un éditeur toujours à portée (plus de fenêtre modale), des amorces d'écriture pour la
 * page blanche, un brouillon conservé si l'on quitte la page, et une frise par mois.
 */
@Component({
  selector: 'app-journal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Avatar, Button, Icon, Reveal, Badge, Empty, Skeleton, MoodFace, Dialog, Confirm],
  template: `
    <div class="page">
      <header class="page-head" appReveal>
        <div>
          <span class="eyebrow-row">Bien-être</span>
          <h1>Journal</h1>
          <p>Un espace à vous. Personne ne lit une entrée tant que vous ne la partagez pas, une par une.</p>
        </div>
        <div class="stats">
          <div><b>{{ entries().length }}</b><span>entrées</span></div>
          <div><b>{{ sharedCount() }}</b><span>partagée{{ sharedCount() > 1 ? 's' : '' }}</span></div>
          <div><b>{{ streakDays() }}</b><span>jours ce mois-ci</span></div>
        </div>
      </header>

      <!-- ============================================================ composer -->
      <section class="composer" [class.open]="editing()" data-note="journal.composer" appReveal="1">
        @if (!editing()) {
          <button type="button" class="invite" (click)="compose()">
            <span class="pen"><app-icon name="PenLine" [size]="20" /></span>
            <span class="grow">Qu’avez-vous envie de poser ici, aujourd’hui ?</span>
            <kbd>E</kbd>
          </button>
        } @else {
          <div class="paper">
            <div class="paper-head">
              <span class="chip-soft"><app-icon name="Lock" [size]="13" /> Privé · vous seul·e pouvez lire</span>
              <span class="caption saved" [class.on]="draftSaved()">{{ draftId() ? 'Modification' : draftSaved() ? 'Brouillon conservé' : 'Nouveau' }}</span>
            </div>
            <input class="title" name="title" [(ngModel)]="draftTitle" (ngModelChange)="keepDraft()" placeholder="Un titre, si vous voulez" aria-label="Titre" />
            <textarea #area class="body" name="body" [ngModel]="draftBody()" (ngModelChange)="draftBody.set($event); keepDraft()" placeholder="Écrivez librement. Il n’y a pas de bonne façon de faire." aria-label="Texte de l’entrée"></textarea>

            @if (!draftBody().trim()) {
              <div class="prompts" data-note="journal.prompts">
                <span class="caption">Pas d’inspiration ?</span>
                @for (p of prompts; track p; let i = $index) {
                  <button type="button" class="prompt" [style.--i]="i" (click)="usePrompt(p)">{{ p }}</button>
                }
              </div>
            }

            <div class="meta">
              <div class="mood-pick" role="radiogroup" aria-label="Humeur au moment d’écrire">
                <span class="caption">Humeur</span>
                @for (v of [2, 4, 6, 8, 10]; track v) {
                  <button type="button" role="radio" [attr.aria-checked]="draftMood() === v" [class.on]="draftMood() === v" (click)="draftMood.set(v); keepDraft()" [attr.aria-label]="v + ' sur 10'">
                    <app-mood-face [value]="v" [size]="30" />
                  </button>
                }
              </div>
              <div class="tags">
                @for (t of draftTags(); track t) {
                  <button type="button" class="tag on" (click)="toggleTag(t)" [attr.aria-label]="'Retirer ' + t">#{{ t }} <app-icon name="X" [size]="12" /></button>
                }
                @for (t of tagSuggestions(); track t) {
                  <button type="button" class="tag" (click)="toggleTag(t)">+ {{ t }}</button>
                }
              </div>
            </div>

            <div class="paper-foot">
              <span class="caption">{{ words() }} mot{{ words() > 1 ? 's' : '' }}</span>
              <div class="row">
                <app-button variant="quiet" (click)="cancel()">Fermer</app-button>
                <app-button variant="primary" icon="Check" [busy]="saving()" [disabled]="!draftBody().trim()" (click)="save()">{{ draftId() ? 'Enregistrer' : 'Garder cette entrée' }}</app-button>
              </div>
            </div>
          </div>
        }
      </section>

      <!-- ============================================================ filters -->
      <div class="filters" appReveal="2">
        <label class="search">
          <app-icon name="Search" [size]="17" />
          <input type="search" [ngModel]="query()" (ngModelChange)="query.set($event)" placeholder="Chercher dans mes entrées" aria-label="Chercher dans mes entrées" />
        </label>
        <div class="seg" role="radiogroup" aria-label="Filtrer">
          @for (f of filters; track f.key) {
            <button type="button" role="radio" [attr.aria-checked]="filter() === f.key" [class.on]="filter() === f.key" (click)="filter.set(f.key)">{{ f.label }}</button>
          }
        </div>
      </div>

      <!-- ============================================================ timeline -->
      @if (loading()) {
        <div class="stack"><app-skeleton [height]="96" /><app-skeleton [height]="96" /><app-skeleton [height]="96" /></div>
      } @else if (!visible().length) {
        <app-empty icon="Feather" [title]="entries().length ? 'Aucune entrée ne correspond' : 'Votre journal attend sa première page'"
          [hint]="entries().length ? 'Essayez un autre mot, ou retirez le filtre.' : 'Quelques lignes suffisent. Vous pourrez toujours les modifier ou les effacer.'" />
      } @else {
        <div class="timeline" data-note="journal.timeline">
          @for (group of grouped(); track group.month) {
            <h2 class="month">{{ group.month }}</h2>
            @for (e of group.items; track e.entryId; let i = $index) {
              <article class="entry" [class.expanded]="expanded() === e.entryId" [appReveal]="i">
                <span class="node" [style.--m]="e.mood ?? 5"></span>
                <button type="button" class="head" (click)="toggle(e.entryId)" [attr.aria-expanded]="expanded() === e.entryId">
                  <app-mood-face [value]="e.mood ?? 5" [size]="42" />
                  <span class="grow">
                    <span class="row-between"><span class="strong t">{{ e.title || 'Sans titre' }}</span><span class="caption">{{ day(e.createdAt) }}</span></span>
                    <span class="excerpt">{{ e.body }}</span>
                    <span class="row wrap chips">
                      @for (t of e.tags ?? []; track t) { <span class="hash">#{{ t }}</span> }
                      @if (isShared(e.entryId)) { <app-badge tone="accent"><app-icon name="Eye" [size]="12" /> Lue par {{ therapistFirst() }}</app-badge> }
                    </span>
                  </span>
                  <app-icon class="chev" name="ChevronDown" [size]="18" />
                </button>
                <div class="more">
                  <div class="inner">
                    <p class="full">{{ e.body }}</p>
                    <div class="row wrap actions">
                      <app-button size="sm" variant="secondary" icon="Pencil" (click)="compose(e)">Modifier</app-button>
                      @if (therapistId()) {
                        <app-button size="sm" [variant]="isShared(e.entryId) ? 'tinted' : 'secondary'" [icon]="isShared(e.entryId) ? 'EyeOff' : 'Share2'" (click)="sharing.set(e)">
                          {{ isShared(e.entryId) ? 'Ne plus partager' : 'Partager avec ' + therapistFirst() }}
                        </app-button>
                      }
                      <span class="grow"></span>
                      <app-button size="sm" variant="danger-quiet" icon="Trash2" (click)="toDelete.set(e)">Supprimer</app-button>
                    </div>
                  </div>
                </div>
              </article>
            }
          }
        </div>
      }
    </div>

    @if (sharing(); as e) {
      <app-dialog [title]="isShared(e.entryId) ? 'Ne plus partager cette entrée ?' : 'Partager cette entrée ?'" (dismissed)="sharing.set(null)">
        <div class="share" data-note="journal.share">
          <div class="who">
            <app-avatar [who]="meId" [size]="56" />
            <div class="flow" [class.off]="isShared(e.entryId)"><i></i><i></i><i></i></div>
            <app-avatar [who]="therapistId()" [size]="56" />
          </div>
          @if (!isShared(e.entryId)) {
            <p><b>{{ therapistName() }}</b> pourra lire <b>« {{ e.title || 'Sans titre' }} »</b> — cette entrée seulement. Les autres restent privées.</p>
            <ul class="facts">
              <li><app-icon name="Check" [size]="15" /> Vous pouvez retirer le partage à tout moment.</li>
              <li><app-icon name="Check" [size]="15" /> L’assistant IA ne lit jamais vos entrées pour {{ therapistFirst() }}.</li>
              <li><app-icon name="Check" [size]="15" /> Si vous supprimez l’entrée, elle disparaît aussi chez {{ therapistFirst() }}.</li>
            </ul>
          } @else {
            <p>{{ therapistName() }} ne pourra plus lire « {{ e.title || 'Sans titre' }} » : le texte disparaît immédiatement de son espace. Ce qui en a été dit en séance, en revanche, ne s’efface pas.</p>
          }
        </div>
        <div footer>
          <app-button variant="quiet" (click)="sharing.set(null)">Annuler</app-button>
          @if (isShared(e.entryId)) {
            <app-button variant="primary" icon="EyeOff" (click)="unshare(e)">Ne plus partager</app-button>
          } @else {
            <app-button variant="primary" icon="Share2" (click)="share(e)">Partager cette entrée</app-button>
          }
        </div>
      </app-dialog>
    }

    @if (toDelete(); as e) {
      <app-confirm title="Supprimer cette entrée ?" [message]="'« ' + (e.title || 'Sans titre') + ' » sera effacée définitivement.'"
        consequence="Si elle était partagée, elle disparaît aussi de l’espace de votre thérapeute. Les tendances calculées à partir d’elle sont recalculées."
        confirmLabel="Supprimer" (confirmed)="remove(e)" (cancelled)="toDelete.set(null)" />
    }
  `,
  styles: `
    .stats { display: flex; gap: var(--s-2); }
    .stats div { display: grid; justify-items: center; min-width: 86px; padding: 10px 14px; border-radius: 16px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); }
    .stats b { font-size: 22px; line-height: 1.1; }
    .stats span { font-size: 11.5px; color: var(--ink-tertiary); font-weight: 600; }

    .composer { margin-bottom: var(--s-6); }
    .invite { width: 100%; display: flex; align-items: center; gap: var(--s-4); padding: var(--s-5) var(--s-6); border-radius: 22px; border: 1.5px dashed var(--accent-line); background: var(--grad-soft); cursor: text; font-size: var(--t-lead); color: var(--ink-secondary); text-align: left; transition: border-color var(--base), transform .35s var(--ease-out), box-shadow var(--base); }
    .invite:hover { border-color: var(--accent); transform: translateY(-2px); box-shadow: var(--shadow-md); }
    .pen { width: 44px; height: 44px; border-radius: 14px; background: var(--grad); color: #fff; display: grid; place-items: center; box-shadow: var(--shadow-glow); animation: float-y 3.4s ease-in-out infinite; }
    .paper { position: relative; padding: var(--s-6) var(--s-8); border-radius: 24px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-lg); animation: unfold .55s var(--ease-out) both; overflow: hidden; }
    .paper::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 4px; background: var(--grad); }
    @keyframes unfold { from { opacity: 0; transform: translateY(-8px) scaleY(.92); transform-origin: top; } }
    .paper-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--s-3); }
    .saved { transition: color .4s; }
    .saved.on { color: var(--positive); }
    .title { width: 100%; border: 0; background: none; font: 650 26px var(--font-display); letter-spacing: -0.02em; padding: 4px 0; color: var(--ink); }
    .title:focus, .body:focus { outline: none; }
    .body { width: 100%; min-height: 180px; border: 0; background: none; resize: vertical; font-size: 17px; line-height: 1.75; color: var(--ink);
      background-image: repeating-linear-gradient(transparent 0 29px, color-mix(in srgb, var(--accent) 10%, transparent) 29px 30px); background-attachment: local; }
    .prompts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: var(--s-2) 0; }
    .prompt { border: 1px solid var(--accent-line); background: var(--accent-wash); color: var(--accent-ink); border-radius: 999px; padding: 6px 12px; font-size: 13px; cursor: pointer; animation: pop .5s var(--ease-spring) calc(var(--i) * 60ms) both; transition: background var(--fast), transform .3s var(--ease-spring); }
    .prompt:hover { background: var(--accent-tint); transform: translateY(-2px); }
    @keyframes pop { from { opacity: 0; transform: scale(.7); } }
    .meta { display: flex; flex-wrap: wrap; gap: var(--s-4); justify-content: space-between; align-items: center; padding: var(--s-4) 0; border-top: 1px dashed var(--line); margin-top: var(--s-3); }
    .mood-pick { display: flex; align-items: center; gap: 4px; }
    .mood-pick .caption { margin-right: 6px; }
    .mood-pick button { border: 0; background: none; padding: 3px; border-radius: 50%; cursor: pointer; opacity: .5; transition: opacity .2s, transform .35s var(--ease-spring); }
    .mood-pick button:hover { opacity: .9; transform: scale(1.12); }
    .mood-pick button.on { opacity: 1; transform: scale(1.22); box-shadow: 0 0 0 2px var(--accent); }
    .tags { display: flex; flex-wrap: wrap; gap: 6px; }
    .tag { display: inline-flex; align-items: center; gap: 4px; border: 1px dashed var(--line-strong); background: none; color: var(--ink-tertiary); border-radius: 999px; padding: 4px 10px; font-size: 12.5px; cursor: pointer; }
    .tag.on { border-style: solid; border-color: var(--accent); background: var(--accent-tint); color: var(--accent-ink); font-weight: 600; }
    .paper-foot { display: flex; justify-content: space-between; align-items: center; }

    .filters { display: flex; gap: var(--s-3); flex-wrap: wrap; align-items: center; margin-bottom: var(--s-5); }
    .search { flex: 1; min-width: 240px; display: flex; align-items: center; gap: 10px; padding: 0 16px; height: 46px; border-radius: 14px; background: var(--surface); border: 1.5px solid var(--line); color: var(--ink-tertiary); transition: border-color var(--base), box-shadow var(--base); }
    .search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 14%, transparent); }
    .search input { flex: 1; border: 0; background: none; height: 100%; color: var(--ink); }
    .search input:focus { outline: none; }
    .seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); }
    .seg button { border: 0; background: none; padding: 8px 14px; border-radius: 10px; font-size: 13.5px; font-weight: 600; color: var(--ink-secondary); cursor: pointer; transition: all .25s var(--ease); }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }

    .timeline { position: relative; padding-left: 34px; }
    .timeline::before { content: ''; position: absolute; left: 11px; top: 8px; bottom: 8px; width: 2px; border-radius: 2px; background: linear-gradient(180deg, var(--accent-line), transparent); }
    .month { font-size: 13px; text-transform: uppercase; letter-spacing: .1em; color: var(--ink-tertiary); margin: var(--s-6) 0 var(--s-3); }
    .month:first-child { margin-top: 0; }
    .entry { position: relative; margin-bottom: var(--s-3); border-radius: 20px; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--shadow-sm); transition: box-shadow var(--base), border-color var(--base); }
    .entry:hover { border-color: var(--accent-line); box-shadow: var(--shadow-md); }
    .entry.expanded { border-color: var(--accent-line); box-shadow: var(--shadow-md); }
    .node { position: absolute; left: -30px; top: 26px; width: 16px; height: 16px; border-radius: 50%; border: 3px solid var(--bg-sunken); background: hsl(calc(250 - (10 - var(--m)) * 20) 70% 64%); box-shadow: 0 0 0 2px var(--accent-line); }
    .head { width: 100%; display: flex; align-items: flex-start; gap: var(--s-4); padding: var(--s-4) var(--s-5); border: 0; background: none; text-align: left; cursor: pointer; color: inherit; }
    .t { font-size: 16.5px; }
    .excerpt { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: var(--ink-secondary); font-size: 14.5px; margin: 2px 0 6px; }
    .expanded .excerpt { display: none; }
    .hash { font-size: 12px; color: var(--accent-ink); font-weight: 600; }
    .chips { gap: 8px; }
    .chev { color: var(--ink-tertiary); transition: transform .4s var(--ease-spring); margin-top: 10px; }
    .expanded .chev { transform: rotate(180deg); }
    .more { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .45s var(--ease-out); }
    .expanded .more { grid-template-rows: 1fr; }
    .inner { overflow: hidden; padding: 0 var(--s-5) 0 calc(42px + var(--s-4) + var(--s-5)); }
    .expanded .inner { padding-bottom: var(--s-4); }
    .full { font-size: 16px; line-height: 1.75; white-space: pre-wrap; margin-bottom: var(--s-4); }
    .actions { gap: var(--s-2); }

    .share { display: grid; gap: var(--s-4); }
    .who { display: flex; align-items: center; justify-content: center; gap: var(--s-3); padding: var(--s-4); border-radius: 18px; background: var(--grad-soft); }
    .flow { display: flex; gap: 6px; }
    .flow i { width: 10px; height: 10px; border-radius: 50%; background: var(--accent); animation: hop 1.2s ease-in-out infinite; }
    .flow i:nth-child(2) { animation-delay: .15s; } .flow i:nth-child(3) { animation-delay: .3s; }
    .flow.off i { background: var(--ink-tertiary); animation: none; opacity: .4; }
    @keyframes hop { 0%, 100% { transform: translateX(0); opacity: .35; } 50% { transform: translateX(8px); opacity: 1; } }
    .facts { display: grid; gap: 6px; }
    .facts li { display: flex; gap: 8px; align-items: center; font-size: var(--t-small); color: var(--ink-secondary); }
    .facts app-icon { color: var(--positive); }
    @media (max-width: 720px) { .paper { padding: var(--s-5); } .inner { padding-left: var(--s-5); } .stats { width: 100%; } .stats div { flex: 1; } }
  `,
  host: { '(document:keydown)': 'onKey($event)' },
})
export class Journal {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly host = inject(ElementRef).nativeElement as HTMLElement;
  protected readonly meId = inject(Auth).me()?.id ?? 'neutral';

  protected readonly prompts = PROMPTS;
  protected readonly filters = [
    { key: 'all', label: 'Toutes' },
    { key: 'shared', label: 'Partagées' },
    { key: 'private', label: 'Privées' },
  ] as const;

  protected readonly loading = signal(true);
  protected readonly entries = signal<JournalEntry[]>([]);
  protected readonly therapistId = signal<string | null>(null);
  protected readonly shared = signal<Set<string>>(new Set());
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly sharing = signal<JournalEntry | null>(null);
  protected readonly toDelete = signal<JournalEntry | null>(null);
  protected readonly expanded = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly filter = signal<'all' | 'shared' | 'private'>('all');

  protected readonly draftId = signal<string | null>(null);
  protected draftTitle = '';
  protected readonly draftBody = signal('');
  protected readonly draftMood = signal(6);
  protected readonly draftTags = signal<string[]>([]);
  protected readonly draftSaved = signal(false);

  protected readonly therapistName = computed(() => NAMES[this.therapistId() ?? ''] ?? 'Votre thérapeute');
  protected readonly therapistFirst = computed(() => this.therapistName().split(' ')[0]);
  protected readonly words = computed(() => this.draftBody().trim().split(/\s+/).filter(Boolean).length);
  protected readonly tagSuggestions = computed(() => SUGGESTED_TAGS.filter((t) => !this.draftTags().includes(t)).slice(0, 5));
  protected readonly sharedCount = computed(() => this.entries().filter((e) => this.shared().has(e.entryId)).length);
  protected readonly streakDays = computed(() => {
    const month = new Date().toISOString().slice(0, 7);
    return new Set(this.entries().filter((e) => e.createdAt.startsWith(month)).map((e) => e.createdAt.slice(0, 10))).size;
  });

  protected readonly visible = computed(() => {
    const q = fold(this.query());
    return this.entries()
      .filter((e) => this.filter() === 'all' || (this.filter() === 'shared') === this.shared().has(e.entryId))
      .filter((e) => !q || fold(`${e.title} ${e.body} ${(e.tags ?? []).join(' ')}`).includes(q))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });

  protected readonly grouped = computed(() => {
    const out: { month: string; items: JournalEntry[] }[] = [];
    for (const e of this.visible()) {
      const month = capital(new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(e.createdAt)));
      const g = out.at(-1);
      if (g?.month === month) g.items.push(e);
      else out.push({ month, items: [e] });
    }
    return out;
  });

  constructor() {
    this.load();
    this.api.get<MyCare>('/care/relationships/me').subscribe({
      next: (care) => {
        const idv = care.active?.therapistId ?? null;
        this.therapistId.set(idv);
        if (idv) this.loadShared();
      },
      error: () => {},
    });
    if (inject(ActivatedRoute).snapshot.queryParamMap.has('ecrire')) {
      afterNextRender(() => setTimeout(() => this.compose(), 300));
    }
  }

  protected onKey(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    if (e.key.toLowerCase() === 'e' && !this.editing() && !e.ctrlKey && !e.metaKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
      e.preventDefault();
      this.compose();
    }
  }

  private load(): void {
    this.api.get<JournalEntry[]>('/journal/entries').subscribe({
      next: (list) => {
        this.entries.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  /** Which entries the current therapist can see, read back from the source of truth. */
  private loadShared(): void {
    this.api.get<{ entryId: string; therapistId: string }[]>('/journal/shares').subscribe({
      next: (list) => {
        const current = this.therapistId();
        this.shared.set(new Set(list.filter((s) => !current || s.therapistId === current).map((s) => s.entryId)));
      },
      error: () => {},
    });
  }

  protected isShared(entryId: string): boolean {
    return this.shared().has(entryId);
  }

  protected day(iso: string): string {
    return `${capital(friendlyDay(iso))} · ${time(iso)}`;
  }

  protected toggle(entryId: string): void {
    this.expanded.update((cur) => (cur === entryId ? null : entryId));
  }

  protected compose(entry?: JournalEntry): void {
    if (entry) {
      this.draftId.set(entry.entryId);
      this.draftTitle = entry.title ?? '';
      this.draftBody.set(entry.body);
      this.draftMood.set(entry.mood ?? 6);
      this.draftTags.set(entry.tags ?? []);
    } else {
      this.draftId.set(null);
      const draft = readDraft();
      this.draftTitle = draft?.title ?? '';
      this.draftBody.set(draft?.body ?? '');
      this.draftMood.set(draft?.mood ?? 6);
      this.draftTags.set(draft?.tags ?? []);
      this.draftSaved.set(!!draft);
    }
    this.editing.set(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => (this.host.querySelector('textarea.body') as HTMLTextAreaElement | null)?.focus(), 80);
  }

  protected usePrompt(p: string): void {
    this.draftBody.set(p + ' ');
    const area = this.host.querySelector('textarea.body') as HTMLTextAreaElement | null;
    area?.focus();
    setTimeout(() => area?.setSelectionRange(area.value.length, area.value.length));
  }

  protected toggleTag(t: string): void {
    this.draftTags.update((tags) => (tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]));
    this.keepDraft();
  }

  /** Keeps an unsent new entry in this browser, so leaving the page does not lose it. */
  protected keepDraft(): void {
    if (this.draftId()) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: this.draftTitle, body: this.draftBody(), mood: this.draftMood(), tags: this.draftTags() }));
      this.draftSaved.set(true);
    } catch {
      /* private mode: the draft simply is not kept */
    }
  }

  protected cancel(): void {
    this.editing.set(false);
    if (this.draftId()) this.draftId.set(null);
  }

  protected save(): void {
    if (!this.draftBody().trim()) return;
    this.saving.set(true);
    const body = { title: this.draftTitle.trim() || undefined, body: this.draftBody(), mood: this.draftMood(), tags: this.draftTags() };
    const idv = this.draftId();
    const call = idv ? this.api.put<JournalEntry>(`/journal/entries/${idv}`, body) : this.api.post<JournalEntry>('/journal/entries', body);
    call.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.editing.set(false);
        if (!idv) clearDraft();
        this.draftSaved.set(false);
        this.load();
        this.expanded.set(saved?.entryId ?? null);
        this.toasts.success(idv ? 'Entrée mise à jour.' : 'Entrée gardée dans votre journal.');
      },
      error: (e) => {
        this.saving.set(false);
        this.toasts.error(describe(e));
      },
    });
  }

  protected share(entry: JournalEntry): void {
    const therapistId = this.therapistId();
    if (!therapistId) return;
    this.api.post(`/journal/entries/${entry.entryId}/share`, { therapistId }).subscribe({
      next: () => {
        this.shared.update((set) => new Set(set).add(entry.entryId));
        this.sharing.set(null);
        this.toasts.success(`Partagée avec ${this.therapistFirst()}.`);
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected unshare(entry: JournalEntry): void {
    const therapistId = this.therapistId();
    if (!therapistId) return;
    this.api.delete(`/journal/entries/${entry.entryId}/share/${therapistId}`).subscribe({
      next: () => {
        this.shared.update((set) => {
          const next = new Set(set);
          next.delete(entry.entryId);
          return next;
        });
        this.sharing.set(null);
        this.toasts.success('Cette entrée n’est plus partagée.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected remove(entry: JournalEntry): void {
    this.api.delete(`/journal/entries/${entry.entryId}`).subscribe({
      next: () => {
        this.toDelete.set(null);
        this.load();
        this.toasts.success('Entrée supprimée.');
      },
      error: (e) => {
        this.toDelete.set(null);
        this.toasts.error(describe(e));
      },
    });
  }
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function readDraft(): { title: string; body: string; mood: number; tags: string[] } | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* nothing to clear */
  }
}
