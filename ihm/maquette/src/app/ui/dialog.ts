import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, booleanAttribute, inject, input, output } from '@angular/core';
import { Button } from './button';
import { Icon } from './icon';

/**
 * A modal sheet for one focused task.
 *
 * <p>Used sparingly: a dialog interrupts, so it is reserved for a decision that cannot sensibly
 * live on the page. Escape and the backdrop both close it, because a modal that traps people is a
 * bug. Maquette : la feuille monte avec un ressort, l'arrière-plan se floute (le contexte reste
 * visible, le focus est clair) et le focus est placé dans la feuille à l'ouverture.
 */
@Component({
  selector: 'app-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="scrim" (click)="dismissed.emit()" aria-hidden="true"></div>
    <div class="sheet" role="dialog" aria-modal="true" tabindex="-1" [attr.aria-label]="title()" (keydown.escape)="dismissed.emit()">
      <i class="glow" aria-hidden="true"></i>
      <header>
        <div>
          <h2>{{ title() }}</h2>
          @if (subtitle()) { <p class="small muted">{{ subtitle() }}</p> }
        </div>
        <button type="button" class="close" (click)="dismissed.emit()" aria-label="Fermer"><app-icon name="X" [size]="18" /></button>
      </header>
      <div class="body"><ng-content /></div>
      <footer><ng-content select="[footer]" /></footer>
    </div>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: var(--s-4); }
    .scrim { position: absolute; inset: 0; background: rgba(30, 22, 64, 0.34); backdrop-filter: saturate(150%) blur(6px); animation: fade .3s var(--ease) both; }
    .sheet {
      position: relative; width: min(580px, 100%); max-height: min(88vh, 780px); display: flex; flex-direction: column; background: var(--surface);
      border-radius: 26px; box-shadow: var(--shadow-lg), 0 0 0 1px var(--line); overflow: hidden; outline: none;
      animation: sheet-in .5s var(--ease-spring) both;
    }
    @keyframes sheet-in { from { opacity: 0; transform: translateY(24px) scale(0.96); } to { opacity: 1; transform: none; } }
    .glow { position: absolute; top: -120px; right: -80px; width: 280px; height: 280px; border-radius: 50%; background: radial-gradient(circle, color-mix(in srgb, var(--accent) 18%, transparent), transparent 70%); pointer-events: none; }
    header { position: relative; display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s-4); padding: var(--s-6) var(--s-6) var(--s-4); }
    h2 { font-size: var(--t-title); letter-spacing: -0.02em; }
    .close { width: 36px; height: 36px; border-radius: 50%; border: 0; background: var(--surface-sunken); color: var(--ink-secondary); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: none; transition: background var(--fast) var(--ease), transform .3s var(--ease-spring); }
    .close:hover { background: var(--line); color: var(--ink); transform: rotate(90deg); }
    .body { position: relative; padding: 0 var(--s-6) var(--s-2); overflow-y: auto; flex: 1; }
    footer { display: flex; justify-content: flex-end; gap: var(--s-2); padding: var(--s-5) var(--s-6); border-top: 1px solid var(--line); margin-top: var(--s-4); background: var(--bg-sunken); }
    footer:empty { display: none; }
  `,
})
export class Dialog {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly dismissed = output<void>();

  constructor() {
    const host = inject(ElementRef).nativeElement as HTMLElement;
    afterNextRender(() => (host.querySelector('.sheet') as HTMLElement | null)?.focus({ preventScroll: true }));
  }
}

/**
 * The confirmation shown before something that cannot be undone.
 *
 * <p>It states the consequence in plain words rather than asking "êtes-vous sûr ?", and the
 * destructive action is never the default focus.
 */
@Component({
  selector: 'app-confirm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog, Button],
  template: `
    <app-dialog [title]="title()" (dismissed)="cancelled.emit()">
      <p class="muted">{{ message() }}</p>
      @if (consequence()) { <div class="notice notice-critical" style="margin-top: var(--s-4)">{{ consequence() }}</div> }
      <div footer>
        <app-button variant="quiet" (click)="cancelled.emit()">Annuler</app-button>
        <app-button [variant]="destructive() ? 'danger' : 'primary'" [busy]="busy()" (click)="confirmed.emit()">{{ confirmLabel() }}</app-button>
      </div>
    </app-dialog>
  `,
})
export class Confirm {
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly consequence = input('');
  readonly confirmLabel = input('Confirmer');
  readonly destructive = input(true, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}
