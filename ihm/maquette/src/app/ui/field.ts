import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { Icon } from './icon';

/**
 * A labelled form field.
 *
 * <p>Labels sit above their control and are always present — placeholder-as-label disappears the
 * moment someone starts typing, which is when they most need to know what they are filling in.
 * Errors appear under the field, are announced, and say what to do — a red border alone says
 * something is wrong without saying what. Maquette : le champ actif s'éclaire (halo lavande), l'erreur
 * glisse en place avec une légère secousse pour attirer l'œil sans alarmer.
 */
@Component({
  selector: 'app-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <label class="field" [class.invalid]="!!error()">
      <span class="label">
        {{ label() }}
        @if (optional()) { <span class="opt">facultatif</span> }
      </span>
      @if (hint() && !error()) { <span class="hint">{{ hint() }}</span> }
      <span class="control"><ng-content /></span>
      @if (error()) {
        <span class="error" role="alert"><app-icon name="CircleAlert" [size]="14" />{{ error() }}</span>
      }
    </label>
  `,
  styles: `
    :host { display: block; }
    .field { display: flex; flex-direction: column; gap: var(--s-2); }
    .label { font-size: var(--t-small); font-weight: 650; color: var(--ink); display: flex; align-items: center; gap: var(--s-2); }
    .opt { font-weight: 500; color: var(--ink-tertiary); font-size: var(--t-caption); background: var(--surface-sunken); padding: 1px 8px; border-radius: 999px; }
    .hint { font-size: var(--t-small); color: var(--ink-secondary); margin-top: -4px; }
    .control { display: block; }
    .error { display: flex; align-items: center; gap: var(--s-1); font-size: var(--t-small); color: var(--critical-ink); animation: nudge .42s var(--ease-out); }
    @keyframes nudge { 0% { opacity: 0; transform: translateX(-6px); } 40% { opacity: 1; transform: translateX(3px); } 70% { transform: translateX(-1px); } 100% { transform: none; } }

    .control ::ng-deep input,
    .control ::ng-deep textarea,
    .control ::ng-deep select {
      width: 100%; background: var(--surface); border: 1.5px solid var(--line-strong); border-radius: 13px; padding: 0 var(--s-4); height: 46px;
      font-size: var(--t-body); color: var(--ink);
      transition: border-color var(--fast) var(--ease), box-shadow var(--base) var(--ease), background var(--fast) var(--ease);
    }
    .control ::ng-deep textarea { height: auto; min-height: 110px; padding: var(--s-3) var(--s-4); resize: vertical; line-height: 1.6; }
    .control ::ng-deep select {
      appearance: none; cursor: pointer; padding-right: var(--s-8);
      background-image: linear-gradient(45deg, transparent 50%, var(--ink-tertiary) 50%), linear-gradient(135deg, var(--ink-tertiary) 50%, transparent 50%);
      background-position: calc(100% - 19px) 20px, calc(100% - 14px) 20px; background-size: 5px 5px, 5px 5px; background-repeat: no-repeat;
    }
    .control ::ng-deep input::placeholder, .control ::ng-deep textarea::placeholder { color: var(--ink-tertiary); }
    .control ::ng-deep input:hover, .control ::ng-deep textarea:hover, .control ::ng-deep select:hover { border-color: color-mix(in srgb, var(--accent) 35%, var(--line-strong)); }
    .control ::ng-deep input:focus, .control ::ng-deep textarea:focus, .control ::ng-deep select:focus {
      outline: none; border-color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 16%, transparent); background: var(--surface);
    }
    .control ::ng-deep input:disabled, .control ::ng-deep textarea:disabled, .control ::ng-deep select:disabled { background: var(--surface-sunken); color: var(--ink-tertiary); cursor: not-allowed; }
    .invalid .control ::ng-deep input, .invalid .control ::ng-deep textarea, .invalid .control ::ng-deep select { border-color: var(--critical); }
    .invalid .control ::ng-deep input:focus, .invalid .control ::ng-deep textarea:focus { box-shadow: 0 0 0 5px rgba(210, 69, 63, 0.14); }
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
 * <p>Showing the whole set beats a dropdown when the set is small and the choice matters
 * (reconnaissance plutôt que rappel). Maquette : la coche apparaît avec un rebond, la pastille
 * choisie prend le dégradé doux — l'état sélectionné ne dépend pas de la seule couleur.
 */
@Component({
  selector: 'app-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="chips" role="group">
      @for (option of options(); track option.value) {
        <button type="button" class="chip" [class.on]="selected().includes(option.value)" [attr.aria-pressed]="selected().includes(option.value)" (click)="toggle(option.value)">
          <span class="tick"><app-icon name="Check" [size]="13" /></span>
          {{ option.label }}
        </button>
      }
    </div>
  `,
  styles: `
    .chips { display: flex; flex-wrap: wrap; gap: var(--s-2); }
    .chip {
      display: inline-flex; align-items: center; gap: 4px; height: 38px; padding: 0 var(--s-4) 0 var(--s-3); border-radius: 999px; border: 1.5px solid var(--line-strong);
      background: var(--surface); color: var(--ink-secondary); font-size: var(--t-small); font-weight: 550; cursor: pointer;
      transition: background var(--fast) var(--ease), border-color var(--fast) var(--ease), color var(--fast) var(--ease), transform .3s var(--ease-spring), box-shadow var(--base) var(--ease);
    }
    .chip:hover { border-color: var(--accent-line); color: var(--ink); transform: translateY(-1px); }
    .chip:active { transform: scale(0.96); }
    .tick { display: inline-flex; width: 0; overflow: hidden; opacity: 0; transform: scale(0.4); transition: width .3s var(--ease-spring), opacity .2s, transform .35s var(--ease-spring); }
    .chip.on { background: var(--grad-soft); border-color: var(--accent); color: var(--accent-ink); box-shadow: 0 4px 12px color-mix(in srgb, var(--accent) 16%, transparent); }
    .chip.on .tick { width: 16px; opacity: 1; transform: scale(1); }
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
    this.changed()(current.includes(value) ? current.filter((v) => v !== value) : [...current, value]);
  }
}

/** A switch for a setting that takes effect immediately. */
@Component({
  selector: 'app-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="toggle" role="switch" [attr.aria-checked]="checked()" [attr.aria-label]="label()" [disabled]="disabled()" (click)="changed()(!checked())">
      <span class="track" [class.on]="checked()"><span class="knob"></span></span>
    </button>
  `,
  styles: `
    .toggle { background: none; border: 0; padding: 0; cursor: pointer; display: inline-flex; }
    .toggle:disabled { opacity: 0.45; cursor: not-allowed; }
    .track { width: 50px; height: 30px; border-radius: 999px; background: var(--line-strong); display: inline-flex; align-items: center; padding: 3px; transition: background var(--base) var(--ease), box-shadow var(--base) var(--ease); }
    .track.on { background: var(--grad); box-shadow: 0 4px 12px color-mix(in srgb, var(--accent) 30%, transparent); }
    .knob { width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(20, 10, 60, 0.2); transition: transform .38s var(--ease-spring), width .2s var(--ease); }
    .toggle:active .knob { width: 28px; }
    .track.on .knob { transform: translateX(20px); }
    .toggle:active .track.on .knob { transform: translateX(16px); }
  `,
})
export class Toggle {
  readonly checked = input.required<boolean>();
  readonly label = input('');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly changed = input.required<(value: boolean) => void>();
}
