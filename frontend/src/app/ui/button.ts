import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { Icon } from './icon';

/**
 * The one button in the product.
 *
 * <p>Variants are about intent, not decoration: exactly one primary action per view, `quiet` for
 * everything alongside it, `danger` reserved for what cannot be undone. A button that is working
 * says so and stops accepting clicks — a second submit is almost never what someone meant.
 */
@Component({
  selector: 'app-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <button
      [type]="type()"
      [class]="'btn btn-' + variant() + ' btn-' + size()"
      [class.btn-block]="block()"
      [class.btn-busy]="busy()"
      [disabled]="disabled() || busy()"
      [attr.aria-busy]="busy() ? 'true' : null"
    >
      @if (busy()) {
        <span class="spinner" aria-hidden="true"></span>
      } @else if (icon()) {
        <app-icon [name]="icon()" [size]="size() === 'sm' ? 15 : 17" />
      }
      <span class="label"><ng-content /></span>
      @if (iconTrailing()) {
        <app-icon [name]="iconTrailing()" [size]="size() === 'sm' ? 15 : 17" />
      }
    </button>
  `,
  styles: `
    :host {
      display: contents;
    }

    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--s-2);
      border: 1px solid transparent;
      border-radius: var(--r-pill);
      font-size: var(--t-body);
      font-weight: 500;
      letter-spacing: -0.01em;
      cursor: pointer;
      white-space: nowrap;
      transition:
        background var(--fast) var(--ease),
        border-color var(--fast) var(--ease),
        color var(--fast) var(--ease),
        transform var(--fast) var(--ease),
        box-shadow var(--fast) var(--ease);
    }

    .btn:active:not(:disabled) {
      transform: scale(0.975);
    }

    .btn:disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }

    .btn-busy {
      cursor: progress;
      opacity: 1;
    }

    /* --- sizes --- */
    .btn-md {
      height: 40px;
      padding: 0 var(--s-5);
    }
    .btn-sm {
      height: 32px;
      padding: 0 var(--s-4);
      font-size: var(--t-small);
    }
    .btn-lg {
      height: 48px;
      padding: 0 var(--s-6);
      font-size: var(--t-lead);
    }

    /* --- variants --- */
    .btn-primary {
      background: var(--accent);
      color: var(--ink-inverse);
      box-shadow: var(--shadow-sm);
    }
    .btn-primary:hover:not(:disabled) {
      background: var(--accent-hover);
    }
    .btn-primary:active:not(:disabled) {
      background: var(--accent-active);
    }

    .btn-secondary {
      background: var(--surface);
      border-color: var(--line-strong);
      color: var(--ink);
    }
    .btn-secondary:hover:not(:disabled) {
      background: var(--surface-hover);
      border-color: var(--ink-tertiary);
    }

    .btn-quiet {
      background: transparent;
      color: var(--ink-secondary);
    }
    .btn-quiet:hover:not(:disabled) {
      background: var(--surface-sunken);
      color: var(--ink);
    }

    .btn-tinted {
      background: var(--accent-tint);
      color: var(--accent-ink);
    }
    .btn-tinted:hover:not(:disabled) {
      background: var(--accent-line);
    }

    .btn-danger {
      background: var(--critical);
      color: var(--ink-inverse);
    }
    .btn-danger:hover:not(:disabled) {
      background: var(--critical-ink);
    }

    .btn-danger-quiet {
      background: transparent;
      color: var(--critical-ink);
      border-color: transparent;
    }
    .btn-danger-quiet:hover:not(:disabled) {
      background: var(--critical-tint);
    }

    .btn-block {
      width: 100%;
    }

    .label:empty {
      display: none;
    }

    .spinner {
      width: 15px;
      height: 15px;
      border-radius: 50%;
      border: 2px solid currentColor;
      border-right-color: transparent;
      opacity: 0.7;
      animation: spin 620ms linear infinite;
    }
  `,
})
export class Button {
  readonly variant = input<
    'primary' | 'secondary' | 'quiet' | 'tinted' | 'danger' | 'danger-quiet'
  >('secondary');
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly type = input<'button' | 'submit'>('button');
  readonly icon = input('');
  readonly iconTrailing = input('');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });
  readonly block = input(false, { transform: booleanAttribute });
}
