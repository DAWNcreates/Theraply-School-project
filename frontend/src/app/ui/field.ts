import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { Icon } from './icon';

/**
 * A labelled form field.
 *
 * <p>Labels sit above their control and are always present — placeholder-as-label disappears the
 * moment someone starts typing, which is when they most need to know what they are filling in.
 * Errors appear under the field and are announced, because a red border alone says something is
 * wrong without saying what.
 */
@Component({
  selector: 'app-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <label class="field" [class.invalid]="!!error()">
      <span class="label">
        {{ label() }}
        @if (optional()) {
          <span class="opt">optional</span>
        }
      </span>
      @if (hint() && !error()) {
        <span class="hint">{{ hint() }}</span>
      }
      <span class="control"><ng-content /></span>
      @if (error()) {
        <span class="error" role="alert">
          <app-icon name="CircleAlert" [size]="14" />
          {{ error() }}
        </span>
      }
    </label>
  `,
  styles: `
    :host {
      display: block;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
    }
    .label {
      font-size: var(--t-small);
      font-weight: 600;
      color: var(--ink);
      display: flex;
      align-items: center;
      gap: var(--s-2);
    }
    .opt {
      font-weight: 400;
      color: var(--ink-tertiary);
      font-size: var(--t-caption);
    }
    .hint {
      font-size: var(--t-small);
      color: var(--ink-secondary);
      margin-top: -4px;
    }
    .control {
      display: block;
    }
    .error {
      display: flex;
      align-items: center;
      gap: var(--s-1);
      font-size: var(--t-small);
      color: var(--critical-ink);
    }

    /* Controls are styled from here so every input in the product matches without
       each one having to remember to. */
    .control ::ng-deep input,
    .control ::ng-deep textarea,
    .control ::ng-deep select {
      width: 100%;
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-sm);
      padding: 0 var(--s-3);
      height: 40px;
      font-size: var(--t-body);
      color: var(--ink);
      transition:
        border-color var(--fast) var(--ease),
        box-shadow var(--fast) var(--ease),
        background var(--fast) var(--ease);
    }
    .control ::ng-deep textarea {
      height: auto;
      min-height: 96px;
      padding: var(--s-3);
      resize: vertical;
      line-height: 1.55;
    }
    .control ::ng-deep select {
      appearance: none;
      background-image: linear-gradient(45deg, transparent 50%, var(--ink-tertiary) 50%),
        linear-gradient(135deg, var(--ink-tertiary) 50%, transparent 50%);
      background-position:
        calc(100% - 17px) 17px,
        calc(100% - 12px) 17px;
      background-size:
        5px 5px,
        5px 5px;
      background-repeat: no-repeat;
      padding-right: var(--s-8);
      cursor: pointer;
    }
    .control ::ng-deep input::placeholder,
    .control ::ng-deep textarea::placeholder {
      color: var(--ink-tertiary);
    }
    .control ::ng-deep input:hover,
    .control ::ng-deep textarea:hover,
    .control ::ng-deep select:hover {
      border-color: var(--ink-tertiary);
    }
    .control ::ng-deep input:focus,
    .control ::ng-deep textarea:focus,
    .control ::ng-deep select:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: var(--ring);
    }
    .control ::ng-deep input:disabled,
    .control ::ng-deep textarea:disabled,
    .control ::ng-deep select:disabled {
      background: var(--surface-sunken);
      color: var(--ink-tertiary);
      cursor: not-allowed;
    }
    .invalid .control ::ng-deep input,
    .invalid .control ::ng-deep textarea,
    .invalid .control ::ng-deep select {
      border-color: var(--critical);
    }
    .invalid .control ::ng-deep input:focus,
    .invalid .control ::ng-deep textarea:focus {
      box-shadow: 0 0 0 4px rgba(210, 69, 63, 0.14);
    }
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly error = input('');
  readonly optional = input(false, { transform: booleanAttribute });
}

/**
 * A group of choices rendered as pills.
 *
 * <p>Used wherever the backend has a controlled vocabulary — concerns, approaches, formats,
 * scopes. Showing the whole set beats a dropdown when the set is small and the choice matters.
 */
@Component({
  selector: 'app-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="chips" role="group">
      @for (option of options(); track option.value) {
        <button
          type="button"
          class="chip"
          [class.on]="selected().includes(option.value)"
          [attr.aria-pressed]="selected().includes(option.value)"
          (click)="toggle(option.value)"
        >
          @if (selected().includes(option.value)) {
            <app-icon name="Check" [size]="14" />
          }
          {{ option.label }}
        </button>
      }
    </div>
  `,
  styles: `
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--s-2);
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: var(--s-1);
      height: 34px;
      padding: 0 var(--s-4);
      border-radius: var(--r-pill);
      border: 1px solid var(--line-strong);
      background: var(--surface);
      color: var(--ink-secondary);
      font-size: var(--t-small);
      font-weight: 500;
      cursor: pointer;
      transition:
        background var(--fast) var(--ease),
        border-color var(--fast) var(--ease),
        color var(--fast) var(--ease);
    }
    .chip:hover {
      border-color: var(--ink-tertiary);
      color: var(--ink);
    }
    .chip.on {
      background: var(--accent-tint);
      border-color: var(--accent-line);
      color: var(--accent-ink);
    }
  `,
})
export class Chips {
  readonly options = input.required<{ value: string; label: string }[]>();
  readonly selected = input.required<string[]>();
  readonly single = input(false, { transform: booleanAttribute });
  readonly changed = input.required<(values: string[]) => void>();

  protected toggle(value: string): void {
    const current = this.selected();
    if (this.single()) {
      this.changed()(current.includes(value) ? [] : [value]);
      return;
    }
    this.changed()(
      current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
    );
  }
}

/** A switch for a setting that takes effect immediately. */
@Component({
  selector: 'app-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="toggle"
      role="switch"
      [attr.aria-checked]="checked()"
      [attr.aria-label]="label()"
      [disabled]="disabled()"
      (click)="changed()(!checked())"
    >
      <span class="track" [class.on]="checked()"><span class="knob"></span></span>
    </button>
  `,
  styles: `
    .toggle {
      background: none;
      border: 0;
      padding: 0;
      cursor: pointer;
      display: inline-flex;
    }
    .toggle:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .track {
      width: 46px;
      height: 28px;
      border-radius: var(--r-pill);
      background: var(--line-strong);
      display: inline-flex;
      align-items: center;
      padding: 3px;
      transition: background var(--base) var(--ease);
    }
    .track.on {
      background: var(--accent);
    }
    .knob {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #fff;
      box-shadow: var(--shadow-sm);
      transition: transform var(--base) var(--ease);
    }
    .track.on .knob {
      transform: translateX(18px);
    }
  `,
})
export class Toggle {
  readonly checked = input.required<boolean>();
  readonly label = input('');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly changed = input.required<(value: boolean) => void>();
}
