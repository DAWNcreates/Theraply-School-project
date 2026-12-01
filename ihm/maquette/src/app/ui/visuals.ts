import { ChangeDetectionStrategy, Component, Injectable, OnDestroy, afterNextRender, computed, effect, inject, input, signal } from '@angular/core';
import { Prefs } from '../core/prefs';

/* ================================================================== progress ring */

/** Un anneau de progression qui se dessine. */
@Component({
  selector: 'app-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" [attr.viewBox]="'0 0 ' + size() + ' ' + size()" role="img" [attr.aria-label]="label()">
      <defs><linearGradient [attr.id]="gid" x1="0" y1="0" x2="1" y2="1"><stop offset="0" [attr.stop-color]="from()" /><stop offset="1" [attr.stop-color]="to()" /></linearGradient></defs>
      <circle [attr.cx]="c()" [attr.cy]="c()" [attr.r]="r()" fill="none" stroke="var(--surface-sunken)" [attr.stroke-width]="stroke()" />
      <circle class="arc" [attr.cx]="c()" [attr.cy]="c()" [attr.r]="r()" fill="none" [attr.stroke]="'url(#' + gid + ')'" [attr.stroke-width]="stroke()" stroke-linecap="round"
        [attr.stroke-dasharray]="len()" [style.stroke-dashoffset]="offset()" [attr.transform]="'rotate(-90 ' + c() + ' ' + c() + ')'" />
    </svg>
    <span class="inner"><ng-content /></span>
  `,
  styles: `
    :host { position: relative; display: inline-grid; place-items: center; flex: none; }
    .arc { transition: stroke-dashoffset 1.2s var(--ease-out); }
    .inner { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; }
  `,
})
export class Ring {
  readonly value = input(0);
  readonly max = input(100);
  readonly size = input(88);
  readonly stroke = input(9);
  readonly from = input('#6D4BB3');
  readonly to = input('#BBA5E6');
  readonly label = input('');
  protected readonly gid = 'ring' + Math.random().toString(36).slice(2, 8);
  protected readonly c = computed(() => this.size() / 2);
  protected readonly r = computed(() => (this.size() - this.stroke()) / 2 - 1);
  protected readonly len = computed(() => 2 * Math.PI * this.r());
  private readonly shown = signal(0);
  protected readonly offset = computed(() => this.len() * (1 - Math.min(1, this.shown() / Math.max(1, this.max()))));

  constructor() {
    // Starts empty, then fills: the stroke transition draws the arc, and follows later changes.
    effect(() => {
      const v = this.value();
      requestAnimationFrame(() => requestAnimationFrame(() => this.shown.set(v)));
    });
  }
}

/* ================================================================== mood face */

/**
 * Un visage qui reflète une note de 1 à 10.
 *
 * <p>La bouche, les sourcils, les joues et la couleur glissent d'un état à l'autre : on « voit »
 * son humeur au lieu de lire un chiffre (signifiance des codes).
 */
@Component({
  selector: 'app-mood-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 120 120" [attr.width]="size()" [attr.height]="size()" aria-hidden="true">
      <defs>
        <radialGradient [attr.id]="gid" cx="40%" cy="35%" r="70%"><stop offset="0" [attr.stop-color]="light()" /><stop offset="1" [attr.stop-color]="tone()" /></radialGradient>
      </defs>
      <circle cx="60" cy="60" r="54" [attr.fill]="'url(#' + gid + ')'" class="glow" />
      <circle cx="38" cy="72" r="9" fill="#ff7a9c" [attr.opacity]="cheeks()" />
      <circle cx="82" cy="72" r="9" fill="#ff7a9c" [attr.opacity]="cheeks()" />
      <path [attr.d]="browL()" class="feat" stroke-width="4.5" fill="none" stroke-linecap="round" />
      <path [attr.d]="browR()" class="feat" stroke-width="4.5" fill="none" stroke-linecap="round" />
      <ellipse cx="44" cy="54" rx="5.5" [attr.ry]="eye()" class="eye" />
      <ellipse cx="76" cy="54" rx="5.5" [attr.ry]="eye()" class="eye" />
      <path [attr.d]="mouth()" class="feat" stroke-width="5" fill="none" stroke-linecap="round" />
    </svg>
  `,
  styles: `
    :host { display: inline-block; line-height: 0; }
    svg { overflow: visible; }
    path, ellipse, circle { transition: d .5s var(--ease-out), ry .3s var(--ease-out), fill .6s ease, opacity .6s ease; }
    .eye { transform-box: fill-box; transform-origin: center; animation: blink 5.5s ease-in-out infinite; }
    @keyframes blink { 0%, 95%, 100% { transform: scaleY(1); } 97% { transform: scaleY(0.12); } }
    .feat { stroke: #2a2140; }
    .eye { fill: #2a2140; }
    .glow { filter: drop-shadow(0 8px 18px rgba(126, 87, 194, .3)); }
  `,
})
export class MoodFace {
  readonly value = input(5);
  readonly size = input(120);
  protected readonly gid = 'mf' + Math.random().toString(36).slice(2, 8);
  private readonly t = computed(() => (Math.max(1, Math.min(10, this.value())) - 1) / 9);
  protected readonly mouth = computed(() => {
    const c = 82 + (this.t() - 0.5) * 34;
    return `M38 82 Q60 ${c.toFixed(1)} 82 82`;
  });
  protected readonly browL = computed(() => `M34 ${40 - this.t() * 3} Q44 ${36 - (this.t() - 0.5) * 6} 54 ${40 + (0.5 - this.t()) * 4}`);
  protected readonly browR = computed(() => `M66 ${40 + (0.5 - this.t()) * 4} Q76 ${36 - (this.t() - 0.5) * 6} 86 ${40 - this.t() * 3}`);
  protected readonly eye = computed(() => (this.t() > 0.85 ? 3 : 6.5));
  protected readonly cheeks = computed(() => 0.1 + this.t() * 0.45);
  protected readonly tone = computed(() => mix(['#9aa7d8', '#b9a8ee', '#f2c46d', '#ffb37a'], this.t()));
  protected readonly light = computed(() => mix(['#e6ebff', '#f1ebff', '#fff3cf', '#ffe6cf'], this.t()));
}

function mix(stops: string[], t: number): string {
  const p = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), f = p - i;
  const a = parseInt(stops[i].slice(1), 16), b = parseInt(stops[i + 1].slice(1), 16);
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f);
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

/* ================================================================== guided breathing */

type Phase = 'inhale' | 'hold' | 'exhale' | 'rest';
const PATTERNS: Record<string, { name: string; steps: [Phase, number][] }> = {
  '478': { name: '4-7-8 · pour s’endormir', steps: [['inhale', 4], ['hold', 7], ['exhale', 8]] },
  box: { name: 'Carré · pour se recentrer', steps: [['inhale', 4], ['hold', 4], ['exhale', 4], ['rest', 4]] },
  coherence: { name: 'Cohérence · 5 secondes', steps: [['inhale', 5], ['exhale', 5]] },
};
const WORDS: Record<Phase, string> = { inhale: 'Inspirez', hold: 'Retenez', exhale: 'Expirez', rest: 'Pause' };

/**
 * Une respiration guidée : un orbe qui gonfle et se vide au rythme choisi.
 *
 * <p>L'animation n'est pas décorative : c'est elle qui donne le rythme. Avec les animations
 * réduites, le même guidage passe par le texte et une barre de progression.
 */
@Component({
  selector: 'app-breathing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage" [class.running]="running()" [attr.data-phase]="phase()" [style.--dur.s]="seconds()">
      <div class="halo h1"></div><div class="halo h2"></div><div class="halo h3"></div>
      <div class="orb"><div class="core"></div></div>
      <div class="label" aria-live="polite">
        <b>{{ running() ? words[phase()] : 'Prêt ?' }}</b>
        <span>{{ running() ? left() + ' s' : pattern().name }}</span>
      </div>
      @for (p of particles; track $index) {
        <i class="mote" [style.--a.deg]="p.a" [style.--d.s]="p.d" [style.--r.px]="p.r"></i>
      }
    </div>
    <div class="bar" aria-hidden="true"><i [style.width.%]="progress()"></i></div>
    <div class="ctrl">
      <div class="seg" role="radiogroup" aria-label="Rythme">
        @for (k of keys; track k) {
          <button type="button" role="radio" [attr.aria-checked]="key() === k" [class.on]="key() === k" (click)="choose(k)">{{ names[k] }}</button>
        }
      </div>
      <button type="button" class="go" (click)="running() ? stop() : start()">{{ running() ? 'Arrêter' : 'Commencer' }}</button>
    </div>
    <p class="cycles">{{ cycles() }} cycle{{ cycles() > 1 ? 's' : '' }} · {{ running() ? 'gardez les épaules relâchées' : 'environ une minute suffit' }}</p>
  `,
  styles: `
    :host { display: block; }
    .stage { position: relative; height: 300px; display: grid; place-items: center; overflow: hidden; border-radius: 24px;
      background: radial-gradient(circle at 50% 45%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 62%), linear-gradient(160deg, var(--accent-wash), var(--surface)); }
    .orb { width: 120px; height: 120px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #ffffff, #BBA5E6 35%, #7E57C2 70%, #5B3E9E);
      box-shadow: 0 20px 60px rgba(126, 87, 194, .45), inset 0 -10px 30px rgba(60, 30, 140, .35); transform: scale(.72); transition: transform var(--dur) cubic-bezier(.45, 0, .55, 1); display: grid; place-items: center; }
    .core { width: 38%; height: 38%; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.9), rgba(255,255,255,0)); }
    .running[data-phase='inhale'] .orb { transform: scale(1.55); }
    .running[data-phase='hold'] .orb { transform: scale(1.55); animation: shimmer-orb 1.6s ease-in-out infinite; }
    .running[data-phase='exhale'] .orb { transform: scale(.72); }
    .running[data-phase='rest'] .orb { transform: scale(.72); }
    .halo { position: absolute; width: 120px; height: 120px; border-radius: 50%; border: 2px solid rgba(126, 87, 194, .35); transform: scale(.8); opacity: 0; }
    .running .halo { animation: halo 3.2s ease-out infinite; }
    .running .h2 { animation-delay: 1.05s; } .running .h3 { animation-delay: 2.1s; }
    .label { position: absolute; bottom: 22px; display: grid; justify-items: center; gap: 2px; }
    .label b { font-size: 24px; letter-spacing: -.02em; color: var(--accent-ink); }
    .label span { font-size: 13px; color: var(--ink-secondary); }
    .mote { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: #DDD3F1; opacity: 0; }
    .running .mote { animation: mote var(--d) linear infinite; }
    .bar { height: 5px; border-radius: 4px; background: var(--surface-sunken); margin: 14px 4px 0; overflow: hidden; }
    .bar i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, #6D4BB3, #BBA5E6); transition: width .25s linear; }
    .ctrl { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin-top: 14px; }
    .seg { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 14px; background: var(--surface-sunken); }
    .seg button { border: 0; background: none; padding: 7px 12px; border-radius: 10px; font-size: 13px; font-weight: 600; color: var(--ink-secondary); cursor: pointer; }
    .seg button.on { background: var(--surface); color: var(--accent-ink); box-shadow: var(--shadow-sm); }
    .go { border: 0; padding: 11px 22px; border-radius: 14px; font-weight: 700; color: #fff; cursor: pointer; background: linear-gradient(135deg, #5B3E9E, #9C7FD6); box-shadow: 0 10px 24px rgba(126, 87, 194, .35); }
    .cycles { margin-top: 8px; font-size: 13px; color: var(--ink-tertiary); text-align: center; }
    @keyframes halo { 0% { opacity: .8; transform: scale(.9); } 100% { opacity: 0; transform: scale(2.6); } }
    @keyframes shimmer-orb { 50% { filter: brightness(1.08) saturate(1.15); } }
    @keyframes mote { 0% { opacity: 0; transform: rotate(var(--a)) translateX(40px) scale(.4); } 30% { opacity: .9; } 100% { opacity: 0; transform: rotate(calc(var(--a) + 40deg)) translateX(var(--r)) scale(1); } }
    :host-context([data-motion='reduced']) .orb { transition: none; transform: scale(1) !important; }
    :host-context([data-motion='reduced']) .halo, :host-context([data-motion='reduced']) .mote { display: none; }
  `,
})
export class Breathing implements OnDestroy {
  private readonly prefs = inject(Prefs);
  protected readonly words = WORDS;
  protected readonly keys = Object.keys(PATTERNS);
  protected readonly names = Object.fromEntries(Object.entries(PATTERNS).map(([k, v]) => [k, v.name.split(' · ')[0]]));
  protected readonly particles = Array.from({ length: 14 }, (_, i) => ({ a: i * 26, d: 3 + (i % 5) * 0.6, r: 110 + (i % 4) * 22 }));
  protected readonly key = signal('478');
  protected readonly pattern = computed(() => PATTERNS[this.key()]);
  protected readonly running = signal(false);
  protected readonly phase = signal<Phase>('rest');
  protected readonly seconds = signal(4);
  protected readonly left = signal(0);
  protected readonly cycles = signal(0);
  protected readonly progress = signal(0);
  /** Starts on arrival — used by the "Respirer" shortcut, where the person asked for exactly this. */
  readonly autostart = input(false);
  private timer = 0;
  private step = 0;

  constructor() {
    afterNextRender(() => {
      if (this.autostart()) setTimeout(() => this.start(), 900);
    });
  }

  protected choose(k: string): void {
    this.key.set(k);
    if (this.running()) {
      this.stop();
      this.start();
    }
  }

  protected start(): void {
    this.running.set(true);
    this.step = 0;
    this.cycles.set(0);
    this.enter();
  }

  protected stop(): void {
    this.running.set(false);
    this.phase.set('rest');
    this.progress.set(0);
    clearInterval(this.timer);
  }

  private enter(): void {
    const steps = this.pattern().steps;
    const [phase, secs] = steps[this.step % steps.length];
    this.phase.set(phase);
    this.seconds.set(secs);
    this.left.set(secs);
    const total = steps.reduce((s, [, d]) => s + d, 0), before = steps.slice(0, this.step % steps.length).reduce((s, [, d]) => s + d, 0);
    let tick = 0;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      tick += 0.25;
      this.left.set(Math.max(1, Math.ceil(secs - tick)));
      this.progress.set(((before + tick) / total) * 100);
      if (tick >= secs) {
        this.step++;
        if (this.step % steps.length === 0) this.cycles.update((c) => c + 1);
        this.enter();
      }
    }, 250);
    void this.prefs;
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }
}

/* ================================================================== celebration */

/** Une gerbe de confettis, pour les vraies victoires (un objectif atteint). */
@Injectable({ providedIn: 'root' })
export class Celebrate {
  private readonly prefs = inject(Prefs);

  burst(x = innerWidth / 2, y = innerHeight / 2): void {
    if (this.prefs.reduced()) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'confetti';
    canvas.width = innerWidth * devicePixelRatio;
    canvas.height = innerHeight * devicePixelRatio;
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    const colors = ['#7E57C2', '#9C7FD6', '#BBA5E6', '#DDD3F1', '#E9A93C', '#5FB88E'];
    const parts = Array.from({ length: 110 }, () => {
      const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 8;
      return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, s: 4 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[(Math.random() * colors.length) | 0], round: Math.random() < 0.3 };
    });
    const start = performance.now();
    const frame = (now: number) => {
      const t = now - start;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of parts) {
        p.vy += 0.28;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - t / 1900);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.s / 2, 0, Math.PI * 2);
          ctx.fill();
        } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      }
      if (t < 1900) requestAnimationFrame(frame);
      else canvas.remove();
    };
    requestAnimationFrame(frame);
  }
}
