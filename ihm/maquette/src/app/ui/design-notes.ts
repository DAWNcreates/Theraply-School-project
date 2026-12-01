import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { NOTES } from '../core/notes';
import { Icon } from './icon';

@Injectable({ providedIn: 'root' })
export class DesignNotes {
  readonly enabled = signal(false);
  toggle(): void {
    this.enabled.update((v) => !v);
  }
}

interface Pin {
  id: string;
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
}

/**
 * Le mode « Notes de conception ».
 *
 * <p>Des pastilles numérotées s'épinglent sur les éléments annotés de l'écran courant ; un panneau
 * les liste. Survoler une pastille éclaire l'élément, la cliquer ouvre la note : critères, avant,
 * après, pourquoi.
 */
@Component({
  selector: 'app-design-notes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  template: `
    @if (notes.enabled()) {
      @if (hover(); as h) {
        <div class="hl" [style.left.px]="h.x - 6" [style.top.px]="h.y - 6" [style.width.px]="h.w + 12" [style.height.px]="h.h + 12"></div>
      }
      @for (pin of pins(); track pin.id) {
        @if (pin.visible) {
          <button type="button" class="pin" [class.on]="active() === pin.id" [style.left.px]="pin.x" [style.top.px]="pin.y" [style.animation-delay.ms]="pin.n * 60"
            (mouseenter)="hoverId.set(pin.id)" (mouseleave)="hoverId.set(null)" (click)="open(pin.id)" [attr.aria-label]="'Note ' + pin.n + ' : ' + note(pin.id)?.title">{{ pin.n }}</button>
        }
      }

      <aside class="panel" role="complementary" aria-label="Notes de conception">
        <header>
          <div>
            <p class="kicker"><span class="dot"></span> Notes de conception</p>
            <h2>{{ pins().length }} choix expliqué{{ pins().length > 1 ? 's' : '' }} sur cet écran</h2>
          </div>
          <button type="button" class="close" (click)="notes.toggle()" aria-label="Fermer les notes"><app-icon name="X" [size]="18" /></button>
        </header>

        @if (active(); as id) {
          @if (note(id); as n) {
            <article class="detail">
              <button type="button" class="back" (click)="active.set(null)"><app-icon name="ArrowLeft" [size]="15" /> Toutes les notes</button>
              <p class="num">Note {{ numberOf(id) }}</p>
              <h3>{{ n.title }}</h3>
              <div class="crit">@for (c of n.criteria; track c) { <span [class]="kind(c)">{{ c }}</span> }</div>
              <div class="ba">
                <section class="before"><p class="lab">Avant</p><p>{{ n.before }}</p></section>
                <section class="after"><p class="lab">Après</p><p>{{ n.after }}</p></section>
              </div>
              <section class="why"><p class="lab">Pourquoi</p><p>{{ n.why }}</p></section>
              @if (n.mind) {
                <section class="mind"><p class="lab"><app-icon name="BrainCircuit" [size]="13" /> Perception et mémoire</p><p>{{ n.mind }}</p></section>
              }
              <a class="more" routerLink="/fondements" (click)="notes.toggle()">Les fondements : Gestalt, MCT, MLT <app-icon name="ArrowRight" [size]="14" /></a>
            </article>
          }
        } @else {
          <ol class="list">
            @for (pin of pins(); track pin.id) {
              <li>
                <button type="button" (click)="open(pin.id, true)" (mouseenter)="hoverId.set(pin.id)" (mouseleave)="hoverId.set(null)">
                  <span class="n">{{ pin.n }}</span>
                  <span class="t"><b>{{ note(pin.id)?.title }}</b><small>{{ note(pin.id)?.criteria?.slice(0, 2)?.join(' · ') }}</small></span>
                </button>
              </li>
            } @empty {
              <li class="empty">Aucune note sur cet écran.</li>
            }
          </ol>
          <p class="legend"><span class="b">B&amp;S</span> Bastien &amp; Scapin · <span class="ni">Nielsen</span> heuristiques · <span class="w">WCAG</span> accessibilité · <span class="m">Motion</span> animation utile · <span class="g">Gestalt</span> perception des formes · <span class="c">Cognition</span> mémoires et attention · <a routerLink="/fondements" (click)="notes.toggle()">les fondements</a></p>
        }
      </aside>
    }
  `,
  styles: `
    .pin {
      position: fixed; z-index: 95; width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%; border: 3px solid #fff;
      background: linear-gradient(135deg, #BBA5E6, #7E57C2); color: #fff; font-weight: 800; font-size: 13px; cursor: pointer;
      box-shadow: 0 6px 18px rgba(126, 87, 194, .45); animation: pin-in .45s cubic-bezier(.3, 1.6, .5, 1) both;
    }
    .pin::after { content: ''; position: absolute; inset: -7px; border-radius: 50%; border: 2px solid #7E57C2; animation: ring 2.2s ease-out infinite; }
    .pin.on, .pin:hover { transform: scale(1.18); }
    .hl { position: fixed; z-index: 94; border-radius: 14px; border: 2px dashed #7E57C2; background: rgba(126, 87, 194, .07); pointer-events: none; transition: all .18s ease; }
    .panel {
      position: fixed; z-index: 96; top: 12px; right: 12px; bottom: 12px; width: 380px; display: flex; flex-direction: column; overflow: hidden;
      background: color-mix(in srgb, var(--surface) 92%, transparent); backdrop-filter: blur(18px) saturate(160%); border: 1px solid var(--line);
      border-radius: 22px; box-shadow: 0 30px 80px rgba(30, 20, 70, .25); animation: panel-in .45s var(--ease-out) both;
    }
    header { display: flex; justify-content: space-between; gap: 12px; padding: 18px 20px 12px; border-bottom: 1px solid var(--line); }
    .kicker { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 750; letter-spacing: .12em; text-transform: uppercase; color: #7E57C2; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #BBA5E6; box-shadow: 0 0 0 4px rgba(187, 165, 230, .2); }
    h2 { font-size: 18px; margin-top: 6px; }
    .close { border: 0; background: var(--surface-sunken); width: 34px; height: 34px; border-radius: 10px; cursor: pointer; color: var(--ink); flex: none; }
    .list { flex: 1; overflow: auto; padding: 10px; display: grid; align-content: start; gap: 4px; }
    .list button { width: 100%; display: grid; grid-template-columns: 30px 1fr; gap: 12px; align-items: start; text-align: left; border: 0; background: none; padding: 10px; border-radius: 12px; cursor: pointer; color: var(--ink); }
    .list button:hover { background: var(--accent-wash); }
    .n { width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #BBA5E6, #7E57C2); color: #fff; font-weight: 800; font-size: 12.5px; display: grid; place-items: center; }
    .t b { display: block; font-size: 14.5px; line-height: 1.3; }
    .t small { display: block; margin-top: 3px; font-size: 12px; color: var(--ink-secondary); }
    .empty { padding: 20px; color: var(--ink-secondary); }
    .legend { padding: 12px 18px 16px; font-size: 12px; color: var(--ink-secondary); border-top: 1px solid var(--line); line-height: 1.7; }
    .detail { flex: 1; overflow: auto; padding: 16px 20px 20px; animation: detail-in .35s var(--ease-out) both; }
    .back { border: 0; background: none; color: var(--accent-ink); font-weight: 600; cursor: pointer; display: inline-flex; gap: 6px; align-items: center; padding: 0; margin-bottom: 14px; }
    .num { font-size: 12px; font-weight: 750; letter-spacing: .1em; text-transform: uppercase; color: #BBA5E6; }
    h3 { font-size: 20px; line-height: 1.25; margin: 4px 0 10px; }
    .crit { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 16px; }
    .crit span { font-size: 11.5px; font-weight: 650; padding: 4px 9px; border-radius: 999px; }
    .b, .crit .b { background: #ece7ff; color: #5a45c9; }
    .ni, .crit .ni { background: #e3f1ff; color: #1f6fb8; }
    .w, .crit .w { background: #e4f7ee; color: #1d7a52; }
    .m, .crit .m { background: #fff0e0; color: #a95e0c; }
    .e, .crit .e { background: #ffe7ee; color: #b02e57; }
    .g, .crit .g { background: #f1e6fb; color: #7a3fa0; }
    .c, .crit .c { background: #e7e3f7; color: #3b2a6b; border: 1px dashed #b3a3dc; }
    .mind { margin-top: 10px; border-radius: 14px; padding: 12px 14px; background: #f4f0fb; border: 1px dashed #c9b9ea; }
    .mind .lab { display: flex; align-items: center; gap: 5px; color: #6d4bb3; }
    .mind p:last-child { font-size: 14px; line-height: 1.55; color: var(--ink); }
    :host-context([data-theme='dark']) .mind { background: #241e3b; border-color: #4a3f73; }
    .more { display: inline-flex; align-items: center; gap: 6px; margin-top: 14px; font-size: 13px; font-weight: 650; }
    .legend span { padding: 1px 6px; border-radius: 6px; font-weight: 700; }
    .ba { display: grid; gap: 10px; }
    .ba section, .why { border-radius: 14px; padding: 12px 14px; }
    .before { background: var(--surface-sunken); }
    .after { background: var(--accent-wash); border: 1px solid var(--accent-line); }
    .why { margin-top: 10px; background: linear-gradient(135deg, #f7f2fd, #fbf8ff); border: 1px solid #e3d8f5; }
    .lab { font-size: 11.5px; font-weight: 750; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-tertiary); margin-bottom: 4px; }
    .ba p:last-child, .why p:last-child { font-size: 14px; line-height: 1.55; color: var(--ink); }
    :host-context([data-theme='dark']) .why { background: linear-gradient(135deg, #2a2342, #2c2546); border-color: #443a68; }
    @keyframes pin-in { from { opacity: 0; transform: scale(.2); } }
    @keyframes ring { 0% { opacity: .9; transform: scale(.8); } 100% { opacity: 0; transform: scale(1.6); } }
    @keyframes panel-in { from { opacity: 0; transform: translateX(30px) scale(.98); } }
    @keyframes detail-in { from { opacity: 0; transform: translateY(8px); } }
    @media (max-width: 760px) { .panel { left: 12px; width: auto; top: auto; height: 55vh; } }
  `,
})
export class DesignNotesOverlay {
  protected readonly notes = inject(DesignNotes);
  private readonly router = inject(Router);

  protected readonly pins = signal<Pin[]>([]);
  protected readonly active = signal<string | null>(null);
  protected readonly hoverId = signal<string | null>(null);
  protected readonly hover = computed(() => this.pins().find((p) => p.id === (this.hoverId() ?? this.active())) ?? null);
  private frame = 0;

  constructor() {
    const timer = setInterval(() => this.notes.enabled() && this.scan(), 700);
    const sub = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.active.set(null);
      setTimeout(() => this.scan(), 450);
    });
    // Scroll does not bubble: listen in the capture phase so inner scrollers move the pins too.
    const onScroll = () => this.onMove();
    document.addEventListener('scroll', onScroll, true);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      sub.unsubscribe();
      document.removeEventListener('scroll', onScroll, true);
    });
  }

  @HostListener('window:scroll')
  @HostListener('window:resize')
  protected onMove(): void {
    if (!this.notes.enabled()) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.scan());
  }

  protected note(id: string) {
    return NOTES[id];
  }

  protected numberOf(id: string): number {
    return this.pins().find((p) => p.id === id)?.n ?? 0;
  }

  protected kind(c: string): string {
    return c.startsWith('B&S') ? 'b' : c.startsWith('Nielsen') ? 'ni' : c.startsWith('WCAG') ? 'w' : c.startsWith('Motion') ? 'm' : c.startsWith('Gestalt') ? 'g' : c.startsWith('Cognition') ? 'c' : 'e';
  }

  protected open(id: string, scroll = false): void {
    this.active.set(id);
    if (scroll) {
      document.querySelector(`[data-note="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  private scan(): void {
    const seen = new Set<string>();
    const found: Pin[] = [];
    document.querySelectorAll<HTMLElement>('[data-note]').forEach((el) => {
      const id = el.dataset['note']!;
      if (!NOTES[id] || seen.has(id)) return;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      seen.add(id);
      found.push({ id, n: found.length + 1, x: Math.max(16, r.left + 6), y: Math.max(16, r.top + 6), w: r.width, h: r.height, visible: r.bottom > 0 && r.top < innerHeight });
    });
    this.pins.set(found);
  }
}
