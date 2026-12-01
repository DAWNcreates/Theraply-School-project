import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { Icon } from './icon';
import { Ripple } from './motion';

/**
 * The one button in the product.
 *
 * <p>Variants are about intent, not decoration: exactly one primary action per view, `quiet` for
 * everything alongside it, `danger` reserved for what cannot be undone. A button that is working
 * says so and stops accepting clicks. Maquette : le bouton principal porte le dégradé de la marque,
 * un reflet le traverse au survol, une onde part du point de clic (retour immédiat).
 */
@Component({
  selector: 'app-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, Ripple],
  template: `
    <button appRipple [type]="type()" [class]="'btn btn-' + variant() + ' btn-' + size()" [class.btn-block]="block()" [class.btn-busy]="busy()"
      [disabled]="disabled() || busy()" [attr.aria-busy]="busy() ? 'true' : null">
      @if (busy()) {
        <span class="spinner" aria-hidden="true"></span>
      } @else if (icon()) {
        <app-icon [name]="icon()" [size]="size() === 'sm' ? 15 : 17" />
      }
      <span class="label"><ng-content /></span>
      @if (iconTrailing()) {
        <app-icon class="trail" [name]="iconTrailing()" [size]="size() === 'sm' ? 15 : 17" />
      }
    </button>
  `,
  styles: `
    :host { display: contents; }
    .btn {
      position: relative; isolation: isolate; display: inline-flex; align-items: center; justify-content: center; gap: var(--s-2); border: 1px solid transparent;
      border-radius: 14px; font-size: var(--t-body); font-weight: 600; letter-spacing: -0.01em; cursor: pointer; white-space: nowrap; overflow: hidden;
      transition: background var(--fast) var(--ease), border-color var(--fast) var(--ease), color var(--fast) var(--ease), transform .25s var(--ease-spring), box-shadow var(--base) var(--ease);
    }
    .btn:hover:not(:disabled) { transform: translateY(-1px); }
    .btn:active:not(:disabled) { transform: translateY(0) scale(0.97); transition-duration: 80ms; }
    .btn:disabled { cursor: not-allowed; opacity: 0.45; }
    .btn-busy { cursor: progress; opacity: 1; }
    .btn-md { height: 42px; padding: 0 var(--s-5); }
    .btn-sm { height: 34px; padding: 0 var(--s-4); font-size: var(--t-small); border-radius: 11px; }
    .btn-lg { height: 52px; padding: 0 var(--s-6); font-size: var(--t-lead); border-radius: 16px; }

    .btn-primary { background: var(--grad); color: #fff; box-shadow: 0 8px 20px rgba(126, 87, 194, 0.28); }
    .btn-primary::before { content: ''; position: absolute; inset: 0; z-index: -1; background: linear-gradient(110deg, transparent 30%, rgba(255, 255, 255, 0.38) 50%, transparent 70%); transform: translateX(-120%); }
    .btn-primary:hover:not(:disabled) { box-shadow: 0 12px 28px rgba(126, 87, 194, 0.4); }
    .btn-primary:hover:not(:disabled)::before { transform: translateX(120%); transition: transform 0.8s var(--ease-out); }
    :host-context([data-theme='contrast']) .btn-primary { background: var(--accent); }

    .btn-secondary { background: var(--surface); border-color: var(--line-strong); color: var(--ink); box-shadow: var(--shadow-sm); }
    .btn-secondary:hover:not(:disabled) { border-color: var(--accent-line); box-shadow: var(--ring); }
    .btn-quiet { background: transparent; color: var(--ink-secondary); }
    .btn-quiet:hover:not(:disabled) { background: var(--surface-sunken); color: var(--ink); }
    .btn-tinted { background: var(--accent-tint); color: var(--accent-ink); }
    .btn-tinted:hover:not(:disabled) { background: var(--accent-line); }
    .btn-danger { background: linear-gradient(135deg, #e5485d, #d63f4f); color: #fff; box-shadow: 0 8px 18px rgba(214, 63, 79, 0.28); }
    .btn-danger:hover:not(:disabled) { filter: brightness(1.05); }
    .btn-danger-quiet { background: transparent; color: var(--critical-ink); }
    .btn-danger-quiet:hover:not(:disabled) { background: var(--critical-tint); }
    .btn-block { width: 100%; }
    .label:empty { display: none; }
    .trail { transition: transform .3s var(--ease-spring); }
    .btn:hover:not(:disabled) .trail { transform: translateX(3px); }
    .spinner { width: 16px; height: 16px; border-radius: 50%; border: 2.5px solid currentColor; border-right-color: transparent; opacity: 0.8; animation: spin 620ms linear infinite; }
  `,
})
export class Button {
  readonly variant = input<'primary' | 'secondary' | 'quiet' | 'tinted' | 'danger' | 'danger-quiet'>('secondary');
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly type = input<'button' | 'submit'>('button');
  readonly icon = input('');
  readonly iconTrailing = input('');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });
  readonly block = input(false, { transform: booleanAttribute });
}
