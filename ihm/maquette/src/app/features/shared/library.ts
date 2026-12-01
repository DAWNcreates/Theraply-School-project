import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api, describe } from '../../core/api';
import { humanise } from '../../core/format';
import type { ContentItem } from '../../core/models';
import { Toasts } from '../../core/toast';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Reveal, Tilt } from '../../ui/motion';
import { Empty, Skeleton } from '../../ui/surfaces';
import { Ring } from '../../ui/visuals';

interface Suggestion {
  itemId: string;
  title: string;
  summary?: string;
  type: string;
  similarity: number;
}

interface Progress {
  itemId: string;
  percent: number;
  completedAt?: string;
}

const TYPE: Record<string, { label: string; icon: string; hue: number }> = {
  ARTICLE: { label: 'Article', icon: 'BookOpen', hue: 225 },
  EXERCISE: { label: 'Exercice', icon: 'Wind', hue: 160 },
  GUIDE: { label: 'Guide', icon: 'Compass', hue: 35 },
  MEDITATION: { label: 'Méditation', icon: 'Flower2', hue: 280 },
  PODCAST: { label: 'Podcast', icon: 'Headphones', hue: 330 },
};

/**
 * La bibliothèque de ressources.
 *
 * <p>Une ressource verrouillée reste visible : on voit ce que l'abonnement apporte au lieu de le
 * deviner, et le cadenas dit pourquoi on ne peut pas l'ouvrir. Maquette : chaque format a sa
 * couleur et son icône (on repère un podcast sans lire), la progression s'affiche en anneau, et la
 * lecture se fait dans un panneau avec une barre d'avancement.
 */
@Component({
  selector: 'app-library',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Button, Icon, Reveal, Tilt, Empty, Skeleton, Ring],
  template: `
    <div class="page">
      <header class="lib-hero hero" appReveal data-note="library.search">
        <span class="eyebrow-row">Ressources</span>
        <h1>Bibliothèque</h1>
        <p class="lead muted">Articles, exercices et méditations choisis par l’équipe clinique. En français, sans publicité.</p>
        <label class="search">
          <app-icon name="Search" [size]="20" />
          <input type="search" [ngModel]="query()" (ngModelChange)="query.set($event)" placeholder="Sommeil, examens, solitude…" aria-label="Chercher une ressource" />
          @if (query()) { <button type="button" (click)="query.set('')" aria-label="Effacer"><app-icon name="X" [size]="16" /></button> }
        </label>
        <div class="types" role="radiogroup" aria-label="Format">
          <button type="button" role="radio" [attr.aria-checked]="!type()" [class.on]="!type()" (click)="type.set('')">Tout</button>
          @for (t of typeKeys; track t) {
            <button type="button" role="radio" [attr.aria-checked]="type() === t" [class.on]="type() === t" (click)="type.set(t)" [style.--h]="TYPE[t].hue"><app-icon [name]="TYPE[t].icon" [size]="15" />{{ TYPE[t].label }}</button>
          }
        </div>
      </header>

      @if (suggestions().length && !query() && !type()) {
        <section class="for-you" appReveal="1" data-note="library.foryou">
          <h2 class="sec"><app-icon name="Sparkles" [size]="18" /> Pour vous</h2>
          <div class="rail">
            @for (s of suggestions(); track s.itemId; let i = $index) {
              <button type="button" class="pick" (click)="openId(s.itemId)" [style.--h]="hue(s.type)" [appReveal]="i">
                <span class="pi"><app-icon [name]="icon(s.type)" [size]="22" /></span>
                <span class="grow"><span class="strong block">{{ s.title }}</span><span class="caption">{{ label(s.type) }} · proche de vos objectifs ({{ Math.round(s.similarity * 100) }} %)</span></span>
                <app-icon name="ArrowRight" [size]="18" />
              </button>
            }
          </div>
        </section>
      }

      @if (loading()) {
        <div class="grid-cards"><app-skeleton [height]="260" /><app-skeleton [height]="260" /><app-skeleton [height]="260" /></div>
      } @else if (!visible().length) {
        <app-empty icon="SearchX" title="Aucune ressource ne correspond" hint="Essayez un mot plus général, ou retirez le filtre de format." />
      } @else {
        <div class="grid-cards" data-note="library.cards">
          @for (c of visible(); track c.itemId; let i = $index) {
            <article class="item" appTilt="5" [appReveal]="i % 6" [class.locked]="c.unlocked === false" [style.--h]="hue(c.type)">
              <button type="button" class="hit" (click)="open(c)" [attr.aria-label]="'Ouvrir ' + c.title"></button>
              <div class="cover">
                <span class="pattern"></span>
                <span class="ci"><app-icon [name]="icon(c.type)" [size]="30" /></span>
                <span class="type">{{ label(c.type) }}</span>
                @if (progressFor(c.itemId) !== null) {
                  <span class="prog"><app-ring [value]="progressFor(c.itemId)!" [max]="100" [size]="40" [stroke]="5" from="#ffffff" to="#ffffff" /><b>{{ progressFor(c.itemId) === 100 ? '✓' : progressFor(c.itemId) + '%' }}</b></span>
                }
                @if (c.unlocked === false) { <span class="lock"><app-icon name="Lock" [size]="14" /> Sérénité</span> }
              </div>
              <div class="body">
                <h3>{{ c.title }}</h3>
                <p class="small muted clamp">{{ c.summary }}</p>
                <div class="foot">
                  <span class="caption"><app-icon name="Clock" [size]="13" /> {{ c.durationMinutes }} min</span>
                  @for (t of (c.topics ?? []).slice(0, 2); track t) { <span class="topic">{{ humanise(t) }}</span> }
                </div>
              </div>
            </article>
          }
        </div>
      }
    </div>

    @if (reading(); as r) {
      <div class="reader-wrap" (keydown.escape)="close()">
        <div class="scrim" (click)="close()"></div>
        <article class="reader" role="dialog" aria-modal="true" [attr.aria-label]="r.title" [style.--h]="hue(r.type)" data-note="library.reader">
          <div class="bar"><i [style.width.%]="readPct()"></i></div>
          <header class="r-cover">
            <button type="button" class="x" (click)="close()" aria-label="Fermer"><app-icon name="X" [size]="18" /></button>
            <span class="ci big"><app-icon [name]="icon(r.type)" [size]="36" /></span>
            <span class="type">{{ label(r.type) }} · {{ r.durationMinutes }} min</span>
            <h2>{{ r.title }}</h2>
          </header>
          <div class="r-body" (scroll)="onScroll($event)">
            <p class="lead">{{ r.summary }}</p>
            @for (para of paragraphs(r); track $index) { <p>{{ para }}</p> }
            @if (r.type === 'EXERCISE' && r.itemId === 'ct-respiration') {
              <a class="try" routerLink="/app/check-in" [queryParams]="{ respirer: 1 }" (click)="close()"><app-icon name="Wind" [size]="18" /> Essayer maintenant, avec le guide animé</a>
            }
          </div>
          <footer class="r-foot">
            <app-button variant="quiet" (click)="mark(r, 50)">Je reprendrai plus tard</app-button>
            <app-button variant="primary" icon="Check" (click)="mark(r, 100)">J’ai terminé</app-button>
          </footer>
        </article>
      </div>
    }
  `,
  styles: `
    .lib-hero { display: grid; gap: var(--s-3); padding: var(--s-10); margin-bottom: var(--s-6); }
    .lib-hero h1 { font-size: 40px; }
    .search { display: flex; align-items: center; gap: 12px; height: 58px; padding: 0 20px; border-radius: 18px; background: var(--surface); border: 1.5px solid var(--line); box-shadow: var(--shadow-md); color: var(--ink-tertiary); max-width: 640px; margin-top: var(--s-2); transition: border-color var(--base), box-shadow var(--base); }
    .search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 14%, transparent), var(--shadow-md); }
    .search input { flex: 1; border: 0; background: none; font-size: 17px; color: var(--ink); height: 100%; }
    .search input:focus { outline: none; }
    .search button { border: 0; background: var(--surface-sunken); border-radius: 50%; width: 28px; height: 28px; display: grid; place-items: center; cursor: pointer; color: var(--ink-secondary); }
    .types { display: flex; flex-wrap: wrap; gap: 6px; }
    .types button { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line); background: var(--glass); cursor: pointer; font-weight: 600; font-size: 13px; color: var(--ink-secondary); transition: all .25s var(--ease-spring); }
    .types button.on { background: var(--ink); color: var(--bg); border-color: transparent; transform: scale(1.04); }
    .types button[style*='--h'].on { background: hsl(var(--h) 60% 50%); color: #fff; }
    .sec { display: flex; align-items: center; gap: 8px; font-size: 20px; margin-bottom: var(--s-4); }
    .for-you { margin-bottom: var(--s-8); }
    .rail { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: var(--s-3); }
    .pick { display: flex; align-items: center; gap: 14px; text-align: left; padding: 14px 16px; border-radius: 18px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; color: var(--ink); transition: all .3s var(--ease-out); }
    .pick:hover { border-color: hsl(var(--h) 60% 70%); transform: translateY(-2px); box-shadow: var(--shadow-md); }
    .pi { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: hsl(var(--h) 80% 94%); color: hsl(var(--h) 55% 38%); flex: none; }
    .block { display: block; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: var(--s-5); }
    .item { position: relative; border-radius: 22px; background: var(--surface); border: 1px solid var(--line); overflow: hidden; box-shadow: var(--shadow-sm); transition: box-shadow var(--base); display: flex; flex-direction: column; }
    .item:hover { box-shadow: var(--shadow-lg); }
    .hit { position: absolute; inset: 0; z-index: 2; border: 0; background: none; cursor: pointer; border-radius: inherit; }
    .hit:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; }
    .cover { position: relative; height: 136px; display: grid; place-items: center; overflow: hidden; background: linear-gradient(135deg, hsl(var(--h) 85% 80%), hsl(calc(var(--h) + 40) 80% 72%)); }
    .pattern { position: absolute; inset: -40%; background: radial-gradient(circle at 20% 30%, rgba(255,255,255,.45) 0 8%, transparent 9%), radial-gradient(circle at 70% 60%, rgba(255,255,255,.3) 0 14%, transparent 15%), radial-gradient(circle at 40% 85%, rgba(255,255,255,.25) 0 6%, transparent 7%); animation: drift 16s ease-in-out infinite alternate; }
    .ci { position: relative; width: 64px; height: 64px; border-radius: 20px; display: grid; place-items: center; background: rgba(255,255,255,.85); color: hsl(var(--h) 55% 38%); box-shadow: 0 10px 24px hsl(var(--h) 50% 40% / .25); transition: transform .5s var(--ease-spring); }
    .item:hover .ci { transform: scale(1.1) rotate(-6deg); }
    .type { position: absolute; left: 12px; top: 12px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #fff; background: rgba(0,0,0,.18); padding: 3px 9px; border-radius: 999px; backdrop-filter: blur(6px); }
    .prog { position: absolute; right: 10px; top: 10px; display: grid; place-items: center; }
    .prog b { position: absolute; font-size: 10.5px; color: #fff; }
    .lock { position: absolute; right: 10px; bottom: 10px; display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: rgba(30, 20, 60, .7); color: #fff; }
    .locked .cover { filter: saturate(.55); }
    .body { padding: var(--s-4) var(--s-5) var(--s-5); display: grid; gap: 6px; flex: 1; }
    .body h3 { font-size: 16.5px; }
    .clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: auto; padding-top: 6px; }
    .foot .caption { display: inline-flex; align-items: center; gap: 4px; margin-right: 4px; }
    .topic { font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: var(--surface-sunken); color: var(--ink-secondary); }

    .reader-wrap { position: fixed; inset: 0; z-index: 60; display: flex; justify-content: flex-end; }
    .scrim { position: absolute; inset: 0; background: rgba(30, 22, 64, .34); backdrop-filter: blur(5px); animation: fade .3s both; }
    .reader { position: relative; width: min(680px, 100%); height: 100%; background: var(--surface); box-shadow: var(--shadow-lg); display: flex; flex-direction: column; animation: slide .55s var(--ease-out) both; }
    @keyframes slide { from { transform: translateX(60px); opacity: 0; } }
    .bar { height: 4px; background: var(--surface-sunken); }
    .bar i { display: block; height: 100%; background: var(--grad); transition: width .15s linear; }
    .r-cover { position: relative; padding: var(--s-8) var(--s-8) var(--s-6); background: linear-gradient(135deg, hsl(var(--h) 85% 92%), hsl(calc(var(--h) + 40) 80% 90%)); display: grid; gap: 8px; justify-items: start; }
    :host-context([data-theme='dark']) .r-cover { background: linear-gradient(135deg, hsl(var(--h) 30% 22%), hsl(calc(var(--h) + 40) 30% 20%)); }
    .r-cover .type { position: static; background: rgba(0,0,0,.12); color: var(--ink); }
    .r-cover h2 { font-size: 28px; }
    .big { width: 72px; height: 72px; }
    .x { position: absolute; right: 18px; top: 18px; width: 38px; height: 38px; border-radius: 50%; border: 0; background: rgba(255,255,255,.7); cursor: pointer; display: grid; place-items: center; transition: transform .3s var(--ease-spring); }
    .x:hover { transform: rotate(90deg); }
    .r-body { flex: 1; overflow-y: auto; padding: var(--s-6) var(--s-8); display: grid; align-content: start; gap: var(--s-4); }
    .r-body p { font-size: 17px; line-height: 1.8; max-width: 60ch; }
    .try { display: inline-flex; align-items: center; gap: 8px; padding: 14px 18px; border-radius: 16px; background: var(--grad-soft); border: 1px solid var(--accent-line); font-weight: 650; justify-self: start; }
    .r-foot { display: flex; justify-content: flex-end; gap: 8px; padding: var(--s-4) var(--s-8); border-top: 1px solid var(--line); }
  `,
})
export class Library {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);

  protected readonly humanise = humanise;
  protected readonly TYPE = TYPE;
  protected readonly typeKeys = Object.keys(TYPE);
  protected readonly Math = Math;

  protected readonly items = signal<ContentItem[]>([]);
  protected readonly suggestions = signal<Suggestion[]>([]);
  protected readonly progress = signal<Record<string, number>>({});
  protected readonly loading = signal(true);
  protected readonly reading = signal<ContentItem | null>(null);
  protected readonly readPct = signal(0);
  protected readonly query = signal('');
  protected readonly type = signal('');

  /** Filtering happens as you type, accent-insensitive: « sommeil » finds « Sommeil ». */
  protected readonly visible = computed(() => {
    const q = fold(this.query());
    return this.items().filter((c) => (!this.type() || c.type === this.type()) && (!q || fold(`${c.title} ${c.summary} ${(c.topics ?? []).map(humanise).join(' ')}`).includes(q)));
  });

  constructor() {
    this.api.get<ContentItem[]>('/content', { limit: 60 }).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        this.toasts.error(describe(e));
      },
    });
    this.api.get<Progress[]>('/content/progress').subscribe({ next: (list) => this.progress.set(Object.fromEntries(list.map((p) => [p.itemId, p.percent]))), error: () => {} });
    // Semantic suggestions are a patient-only feature, and quietly absent for anyone else.
    this.api.get<Suggestion[]>('/ai/content/recommendations', { limit: 3 }).subscribe({ next: (list) => this.suggestions.set(list), error: () => {} });
    const wanted = inject(ActivatedRoute).snapshot.queryParamMap.get('item');
    if (wanted) this.openId(wanted);
  }

  protected hue(type: string): number {
    return TYPE[type]?.hue ?? 260;
  }

  protected icon(type: string): string {
    return TYPE[type]?.icon ?? 'BookOpen';
  }

  protected label(type: string): string {
    return TYPE[type]?.label ?? humanise(type);
  }

  protected progressFor(itemId: string): number | null {
    return this.progress()[itemId] ?? null;
  }

  protected paragraphs(item: ContentItem): string[] {
    return (item.body ?? '').split(/\n+/).filter((p) => p.trim() && p.trim() !== item.summary?.trim());
  }

  protected open(item: ContentItem): void {
    if (item.unlocked === false) {
      this.toasts.info('Cette ressource fait partie de l’offre Sérénité. Voir « Abonnement » pour en savoir plus.');
      return;
    }
    this.openId(item.itemId);
  }

  protected openId(itemId: string): void {
    // The list omits bodies; fetching one is what applies the entitlement check.
    this.api.get<ContentItem>(`/content/${itemId}`).subscribe({
      next: (full) => {
        this.readPct.set(0);
        this.reading.set(full);
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }

  protected onScroll(event: Event): void {
    const el = event.target as HTMLElement;
    const max = el.scrollHeight - el.clientHeight;
    this.readPct.set(max > 0 ? Math.round((el.scrollTop / max) * 100) : 100);
  }

  protected close(): void {
    this.reading.set(null);
  }

  protected mark(item: ContentItem, percent: number): void {
    this.api.post<Progress>(`/content/${item.itemId}/progress`, { percent }).subscribe({
      next: (r) => {
        this.progress.update((map) => ({ ...map, [item.itemId]: r.percent }));
        this.reading.set(null);
        this.toasts.success(percent === 100 ? 'Ressource terminée.' : 'Vous la retrouverez où vous l’avez laissée.');
      },
      error: (e) => this.toasts.error(describe(e)),
    });
  }
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
