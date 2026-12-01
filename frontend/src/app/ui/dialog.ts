import { ChangeDetectionStrategy, Component, booleanAttribute, input, output } from '@angular/core';
import { Button } from './button';
import { Icon } from './icon';

/**
 * A modal sheet for one focused task.
 *
 * <p>Used sparingly: a dialog interrupts, so it is reserved for a decision that cannot sensibly
 * live on the page — confirming something irreversible, or a short form that would otherwise lose
 * the reader's place. Escape and the backdrop both close it, because a modal that traps people is
 * a bug.
 */
@Component({
  selector: 'app-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="scrim" (click)="dismissed.emit()" aria-hidden="true"></div>
    <div
      class="sheet"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="title()"
      (keydown.escape)="dismissed.emit()"
    >
      <header>
        <div>
          <h2>{{ title() }}</h2>
          @if (subtitle()) {
            <p class="small muted">{{ subtitle() }}</p>
          }
        </div>
        <button type="button" class="close" (click)="dismissed.emit()" aria-label="Close">
          <app-icon name="X" [size]="18" />
        </button>
      </header>
      <div class="body"><ng-content /></div>
      <footer><ng-content select="[footer]" /></footer>
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 60;
      display: grid;
      place-items: center;
      padding: var(--s-4);
    }
    .scrim {
      position: absolute;
      inset: 0;
      background: rgba(28, 28, 40, 0.32);
      backdrop-filter: saturate(140%) blur(3px);
      animation: fade var(--base) var(--ease) both;
    }
    .sheet {
      position: relative;
      width: min(560px, 100%);
      max-height: min(86vh, 760px);
      display: flex;
      flex-direction: column;
      background: var(--surface);
      border-radius: var(--r-xl);
      box-shadow: var(--shadow-lg);
      animation: rise var(--base) var(--ease) both;
      overflow: hidden;
    }
    header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--s-4);
      padding: var(--s-6) var(--s-6) var(--s-4);
    }
    h2 {
      font-size: var(--t-title);
    }
    .close {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      border: 0;
      background: var(--surface-sunken);
      color: var(--ink-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex: none;
      transition: background var(--fast) var(--ease);
    }
    .close:hover {
      background: var(--line);
      color: var(--ink);
    }
    .body {
      padding: 0 var(--s-6) var(--s-2);
      overflow-y: auto;
      flex: 1;
    }
    footer {
      display: flex;
      justify-content: flex-end;
      gap: var(--s-2);
      padding: var(--s-5) var(--s-6);
      border-top: 1px solid var(--line);
      margin-top: var(--s-4);
      background: var(--bg-sunken);
    }
    footer:empty {
      display: none;
    }
  `,
})
export class Dialog {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly dismissed = output<void>();
}

/**
 * The confirmation shown before something that cannot be undone.
 *
 * <p>It states the consequence in plain words rather than asking "are you sure?", and the
 * destructive action is never the default focus.
 */
@Component({
  selector: 'app-confirm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog, Button],
  template: `
    <app-dialog [title]="title()" (dismissed)="cancelled.emit()">
      <p class="muted">{{ message() }}</p>
      @if (consequence()) {
        <div class="notice notice-critical" style="margin-top: var(--s-4)">
          {{ consequence() }}
        </div>
      }
      <div footer>
        <app-button variant="quiet" (click)="cancelled.emit()">Cancel</app-button>
        <app-button
          [variant]="destructive() ? 'danger' : 'primary'"
          [busy]="busy()"
          (click)="confirmed.emit()"
          >{{ confirmLabel() }}</app-button
        >
      </div>
    </app-dialog>
  `,
})
export class Confirm {
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly consequence = input('');
  readonly confirmLabel = input('Confirm');
  readonly destructive = input(true, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}
