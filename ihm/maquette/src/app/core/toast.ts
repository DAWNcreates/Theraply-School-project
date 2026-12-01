import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { Icon } from '../ui/icon';

export interface Toast {
  readonly id: number;
  readonly tone: 'info' | 'success' | 'error';
  readonly text: string;
  readonly ttl: number;
}

/**
 * Short confirmations and failures.
 *
 * <p>Deliberately limited: a toast is for "that worked" or "that did not, here is why". Anything
 * the person must act on belongs on the page, where it stays put. Maquette : une barre de temps
 * montre combien de temps le message reste (pas de disparition surprise), et le survol la met en
 * pause.
 */
@Injectable({ providedIn: 'root' })
export class Toasts {
  private next = 1;
  readonly items = signal<Toast[]>([]);
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  success(text: string): void {
    this.push('success', text);
  }

  error(text: string): void {
    this.push('error', text);
  }

  info(text: string): void {
    this.push('info', text);
  }

  dismiss(id: number): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.items.update((list) => list.filter((t) => t.id !== id));
  }

  hold(id: number): void {
    clearTimeout(this.timers.get(id));
  }

  release(id: number): void {
    this.timers.set(id, setTimeout(() => this.dismiss(id), 1800));
  }

  private push(tone: Toast['tone'], text: string): void {
    const id = this.next++;
    // Errors linger: someone who looked away should still be able to read what went wrong.
    const ttl = tone === 'error' ? 7000 : 3800;
    this.items.update((list) => [...list.slice(-3), { id, tone, text, ttl }]);
    this.timers.set(id, setTimeout(() => this.dismiss(id), ttl));
  }
}

@Component({
  selector: 'app-toaster',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="toaster" aria-live="polite">
      @for (toast of toasts.items(); track toast.id) {
        <div class="toast" [class]="'tone-' + toast.tone" (mouseenter)="toasts.hold(toast.id)" (mouseleave)="toasts.release(toast.id)">
          <span class="ico"><app-icon [name]="toast.tone === 'success' ? 'CircleCheck' : toast.tone === 'error' ? 'CircleAlert' : 'Info'" [size]="17" /></span>
          <span class="grow">{{ toast.text }}</span>
          <button type="button" (click)="toasts.dismiss(toast.id)" aria-label="Fermer"><app-icon name="X" [size]="14" /></button>
          <i class="time" [style.animation-duration.ms]="toast.ttl"></i>
        </div>
      }
    </div>
  `,
  styles: `
    .toaster { position: fixed; bottom: var(--s-6); left: 50%; transform: translateX(-50%); z-index: 80; display: flex; flex-direction: column; gap: var(--s-2); pointer-events: none; width: min(520px, calc(100vw - var(--s-8))); }
    .toast {
      pointer-events: auto; position: relative; overflow: hidden; display: flex; align-items: center; gap: var(--s-3); padding: var(--s-3) var(--s-4); border-radius: 16px;
      background: rgba(32, 24, 66, 0.92); backdrop-filter: blur(14px); color: #fff; box-shadow: var(--shadow-lg); font-size: var(--t-small); font-weight: 500;
      animation: toast-in .55s var(--ease-spring) both;
    }
    @keyframes toast-in { from { opacity: 0; transform: translateY(18px) scale(0.92); } to { opacity: 1; transform: none; } }
    .ico { width: 28px; height: 28px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; background: rgba(255, 255, 255, 0.12); flex: none; }
    .tone-success .ico { background: #2bb673; }
    .tone-error .ico { background: #e5485d; }
    .tone-info .ico { background: var(--accent); }
    button { background: none; border: 0; color: inherit; opacity: 0.7; cursor: pointer; display: inline-flex; padding: 4px; border-radius: 8px; }
    button:hover { opacity: 1; background: rgba(255, 255, 255, 0.1); }
    .time { position: absolute; left: 0; bottom: 0; height: 3px; width: 100%; background: linear-gradient(90deg, #DDD3F1, #BBA5E6); transform-origin: left; animation: deplete linear forwards; }
    .toast:hover .time { animation-play-state: paused; }
    @keyframes deplete { to { transform: scaleX(0); } }
  `,
})
export class Toaster {
  protected readonly toasts = inject(Toasts);
}
