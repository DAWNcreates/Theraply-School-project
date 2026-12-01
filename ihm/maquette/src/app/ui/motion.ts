import { Directive, ElementRef, OnDestroy, afterNextRender, effect, inject, input } from '@angular/core';

/** Accepts `appReveal`, `appReveal="3"` and `[appReveal]="i"` alike. */
const toNumber = (v: unknown): number => Number(v) || 0;
import { Prefs } from '../core/prefs';

/**
 * Le mouvement, avec une fonction.
 *
 * <p>Chaque directive ici répond à une règle : l'animation guide le regard (révélation en cascade),
 * confirme une action (onde au clic), ou rend une grandeur sensible (compteur). Aucune ne bloque
 * l'interaction, et toutes s'effacent quand les animations sont réduites.
 */

/** Révèle l'élément quand il entre à l'écran, avec un décalage selon son rang. */
@Directive({ selector: '[appReveal]', host: { class: 'reveal' } })
export class Reveal implements OnDestroy {
  readonly appReveal = input(0, { transform: toNumber });
  private readonly el = inject(ElementRef<HTMLElement>);
  private observer?: IntersectionObserver;

  constructor() {
    afterNextRender(() => {
      const node = this.el.nativeElement;
      const index = this.appReveal();
      node.style.setProperty('--i', String(index));
      this.observer = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) {
              node.classList.add('in');
              this.observer?.disconnect();
            }
          }
        },
        { threshold: 0.08, rootMargin: '0px 0px -4% 0px' },
      );
      this.observer.observe(node);
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}

/** Fait défiler un nombre jusqu'à sa valeur. */
@Directive({ selector: '[appCountUp]' })
export class CountUp {
  readonly appCountUp = input<number | null | undefined>(0);
  readonly decimals = input(0, { transform: toNumber });
  readonly suffix = input('');
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly prefs = inject(Prefs);
  private from = 0;

  constructor() {
    effect(() => {
      const target = Number(this.appCountUp() ?? 0);
      const node = this.el.nativeElement;
      const format = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: this.decimals(), maximumFractionDigits: this.decimals() }) + this.suffix();
      if (this.prefs.reduced()) {
        node.textContent = format(target);
        this.from = target;
        return;
      }
      const start = performance.now(), from = this.from, span = 900 + Math.min(700, Math.abs(target - from) * 20);
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / span), eased = 1 - Math.pow(1 - p, 4);
        node.textContent = format(from + (target - from) * eased);
        if (p < 1) requestAnimationFrame(step);
        else this.from = target;
      };
      requestAnimationFrame(step);
    });
  }
}

/** Incline légèrement une carte sous le pointeur, avec un reflet qui suit. */
@Directive({ selector: '[appTilt]', host: { class: 'tilt', '(pointermove)': 'move($event)', '(pointerleave)': 'leave()' } })
export class Tilt {
  readonly appTilt = input(6, { transform: (v: unknown) => (v === '' || v == null ? 6 : toNumber(v)) });
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly prefs = inject(Prefs);

  protected move(e: PointerEvent): void {
    if (this.prefs.reduced() || e.pointerType !== 'mouse') return;
    const node = this.el.nativeElement, r = node.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, k = this.appTilt();
    node.style.setProperty('--rx', `${(0.5 - y) * k}deg`);
    node.style.setProperty('--ry', `${(x - 0.5) * k}deg`);
    node.style.setProperty('--mx', `${x * 100}%`);
    node.style.setProperty('--my', `${y * 100}%`);
  }

  protected leave(): void {
    const node = this.el.nativeElement;
    node.style.setProperty('--rx', '0deg');
    node.style.setProperty('--ry', '0deg');
  }
}

/** Une onde part du point de clic : la confirmation visuelle que l'action est prise en compte. */
@Directive({ selector: '[appRipple]', host: { '(pointerdown)': 'ripple($event)', class: 'has-ripple' } })
export class Ripple {
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly prefs = inject(Prefs);

  protected ripple(e: PointerEvent): void {
    if (this.prefs.reduced()) return;
    const node = this.el.nativeElement, r = node.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const wave = document.createElement('span');
    wave.className = 'ripple';
    wave.style.width = wave.style.height = `${size}px`;
    wave.style.left = `${e.clientX - r.left - size / 2}px`;
    wave.style.top = `${e.clientY - r.top - size / 2}px`;
    node.appendChild(wave);
    setTimeout(() => wave.remove(), 650);
  }
}

export const MOTION = [Reveal, CountUp, Tilt, Ripple] as const;
