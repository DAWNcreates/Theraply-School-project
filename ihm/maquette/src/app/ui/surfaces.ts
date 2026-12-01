import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { Icon } from './icon';

/**
 * A card: the standard container for one idea.
 *
 * <p>Maquette : des surfaces plus douces (rayon généreux, ombre légère), et des cartes cliquables
 * qui se soulèvent au survol — l'affordance se voit avant de cliquer.
 */
@Component({
  selector: 'app-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-content />`,
  host: { '[class.pad]': 'pad()', '[class.raised]': 'raised()', '[class.interactive]': 'interactive()', '[class.accent]': 'accent()' },
  styles: `
    :host {
      display: block; position: relative; background: var(--surface); border: 1px solid var(--line); border-radius: 22px; box-shadow: var(--shadow-sm);
      transition: border-color var(--base) var(--ease), box-shadow var(--base) var(--ease), transform .35s var(--ease-out);
    }
    :host(.pad) { padding: var(--s-6); }
    :host(.raised) { box-shadow: var(--shadow-md); border-color: transparent; }
    :host(.accent) { background: var(--grad-soft); border-color: var(--accent-line); }
    :host(.interactive) { cursor: pointer; }
    :host(.interactive:hover) { border-color: var(--accent-line); box-shadow: var(--shadow-md), 0 0 0 4px color-mix(in srgb, var(--accent) 8%, transparent); transform: translateY(-3px); }
    :host(.interactive:active) { transform: translateY(-1px) scale(0.995); }
  `,
})
export class Card {
  readonly pad = input(true, { transform: booleanAttribute });
  readonly raised = input(false, { transform: booleanAttribute });
  readonly interactive = input(false, { transform: booleanAttribute });
  readonly accent = input(false, { transform: booleanAttribute });
}

/** A card's heading row: a title, optional supporting line, and room for actions. */
@Component({
  selector: 'app-card-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="head">
      @if (icon()) { <span class="glyph"><app-icon [name]="icon()" [size]="18" /></span> }
      <div class="text">
        <h3>{{ title() }}</h3>
        @if (subtitle()) { <p class="small muted">{{ subtitle() }}</p> }
      </div>
      <div class="actions"><ng-content /></div>
    </div>
  `,
  styles: `
    :host { display: block; margin-bottom: var(--s-4); }
    .head { display: flex; align-items: flex-start; gap: var(--s-3); }
    .glyph { width: 38px; height: 38px; border-radius: 12px; background: var(--grad-soft); color: var(--accent-ink); display: inline-flex; align-items: center; justify-content: center; flex: none; border: 1px solid var(--accent-line); }
    .text { flex: 1; min-width: 0; }
    h3 { font-size: var(--t-lead); letter-spacing: -0.015em; }
    .actions { display: flex; align-items: center; gap: var(--s-2); flex: none; }
  `,
})
export class CardHead {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly icon = input('');
}

/**
 * What a list shows when it has nothing to show: what would appear here, and how to make it appear.
 */
@Component({
  selector: 'app-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="empty">
      <span class="halo"><span class="glyph"><app-icon [name]="icon()" [size]="24" /></span></span>
      <p class="strong">{{ title() }}</p>
      @if (hint()) { <p class="small muted hint">{{ hint() }}</p> }
      <div class="action"><ng-content /></div>
    </div>
  `,
  styles: `
    .empty { display: flex; flex-direction: column; align-items: center; gap: var(--s-2); padding: var(--s-10) var(--s-5); text-align: center; }
    .halo { padding: 10px; border-radius: 50%; background: radial-gradient(circle, var(--accent-tint), transparent 70%); margin-bottom: var(--s-1); }
    .glyph { width: 54px; height: 54px; border-radius: 18px; background: var(--surface); color: var(--accent-ink); display: inline-flex; align-items: center; justify-content: center;
      box-shadow: var(--shadow-md); animation: float-y 3.6s ease-in-out infinite; }
    .hint { max-width: 420px; }
    .action:empty { display: none; }
    .action { margin-top: var(--s-3); }
  `,
})
export class Empty {
  readonly icon = input('Inbox');
  readonly title = input.required<string>();
  readonly hint = input('');
}

/** A small status word: a state, a level, a count. Never decorative. */
@Component({
  selector: 'app-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<i class="d"></i><ng-content />`,
  host: { '[class]': '"badge tone-" + tone()' },
  styles: `
    :host { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px 0 8px; border-radius: 999px; font-size: var(--t-caption); font-weight: 650; white-space: nowrap; }
    .d { width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .8; }
    :host(.tone-neutral) { background: var(--surface-sunken); color: var(--ink-secondary); }
    :host(.tone-accent) { background: var(--accent-tint); color: var(--accent-ink); }
    :host(.tone-positive) { background: var(--positive-tint); color: var(--positive); }
    :host(.tone-caution) { background: var(--caution-tint); color: var(--caution); }
    :host(.tone-critical) { background: var(--critical-tint); color: var(--critical-ink); }
  `,
})
export class Badge {
  readonly tone = input<'neutral' | 'accent' | 'positive' | 'caution' | 'critical'>('neutral');
}

/** Placeholder shown while something loads, sized like the content it replaces. */
@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ``,
  host: { '[style.height.px]': 'height()', '[style.width]': 'width()' },
  styles: `
    :host { display: block; border-radius: 14px; background: linear-gradient(100deg, var(--surface-sunken) 30%, color-mix(in srgb, var(--accent) 10%, var(--surface)) 50%, var(--surface-sunken) 70%);
      background-size: 200% 100%; animation: shimmer 1.4s linear infinite; }
  `,
})
export class Skeleton {
  readonly height = input(16);
  readonly width = input('100%');
}
