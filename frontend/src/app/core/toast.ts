import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { Icon } from '../ui/icon';

export interface Toast {
  readonly id: number;
  readonly tone: 'info' | 'success' | 'error';
  readonly text: string;
}

/**
 * Short confirmations and failures.
 *
 * <p>Deliberately limited: a toast is for "that worked" or "that did not, here is why". Anything
 * the person must act on belongs on the page, where it stays put.
 */
@Injectable({ providedIn: 'root' })
export class Toasts {
  private next = 1;
  readonly items = signal<Toast[]>([]);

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
    this.items.update((list) => list.filter((t) => t.id !== id));
  }

  private push(tone: Toast['tone'], text: string): void {
    const id = this.next++;
    this.items.update((list) => [...list, { id, tone, text }]);
    // Errors linger: someone who looked away should still be able to read what went wrong.
    setTimeout(() => this.dismiss(id), tone === 'error' ? 7000 : 3600);
  }
}

@Component({
  selector: 'app-toaster',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="toaster" aria-live="polite">
      @for (toast of toasts.items(); track toast.id) {
        <div class="toast" [class]="'tone-' + toast.tone">
          <app-icon
            [name]="
              toast.tone === 'success'
                ? 'CircleCheck'
                : toast.tone === 'error'
                  ? 'CircleAlert'
                  : 'Info'
            "
            [size]="17"
          />
          <span class="grow">{{ toast.text }}</span>
          <button type="button" (click)="toasts.dismiss(toast.id)" aria-label="Dismiss">
            <app-icon name="X" [size]="14" />
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .toaster {
      position: fixed;
      bottom: var(--s-6);
      left: 50%;
      transform: translateX(-50%);
      z-index: 80;
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
      pointer-events: none;
      width: min(520px, calc(100vw - var(--s-8)));
    }
    .toast {
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: var(--s-3);
      padding: var(--s-3) var(--s-4);
      border-radius: var(--r-md);
      background: var(--ink);
      color: var(--ink-inverse);
      box-shadow: var(--shadow-lg);
      font-size: var(--t-small);
      animation: rise var(--base) var(--ease) both;
    }
    .tone-success {
      background: #17683f;
    }
    .tone-error {
      background: #9c2f2a;
    }
    button {
      background: none;
      border: 0;
      color: inherit;
      opacity: 0.7;
      cursor: pointer;
      display: inline-flex;
      padding: 2px;
    }
    button:hover {
      opacity: 1;
    }
  `,
})
export class Toaster {
  protected readonly toasts = inject(Toasts);
}
