import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { Icon } from './icon';

/**
 * A card: the standard container for one idea.
 *
 * <p>Flat by default — a hairline and a radius, no shadow — because a page of shadowed boxes is
 * noisier than a page of quiet ones. Elevation is reserved for things that float above the page.
 */
@Component({
  selector: 'app-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-content />`,
  host: {
    '[class.pad]': 'pad()',
    '[class.raised]': 'raised()',
    '[class.interactive]': 'interactive()',
    '[class.accent]': 'accent()',
  },
  styles: `
    :host {
      display: block;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      transition:
        border-color var(--fast) var(--ease),
        box-shadow var(--fast) var(--ease),
        transform var(--fast) var(--ease);
    }
    :host(.pad) {
      padding: var(--s-5);
    }
    :host(.raised) {
      box-shadow: var(--shadow-md);
      border-color: transparent;
    }
    :host(.accent) {
      background: var(--accent-wash);
      border-color: var(--accent-line);
    }
    :host(.interactive) {
      cursor: pointer;
    }
    :host(.interactive:hover) {
      border-color: var(--line-strong);
      box-shadow: var(--shadow-sm);
    }
    :host(.interactive:active) {
      transform: scale(0.995);
    }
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
      @if (icon()) {
        <span class="glyph"><app-icon [name]="icon()" [size]="17" /></span>
      }
      <div class="text">
        <h3>{{ title() }}</h3>
        @if (subtitle()) {
          <p class="small muted">{{ subtitle() }}</p>
        }
      </div>
      <div class="actions"><ng-content /></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: var(--s-4);
    }
    .head {
      display: flex;
      align-items: flex-start;
      gap: var(--s-3);
    }
    .glyph {
      width: 34px;
      height: 34px;
      border-radius: var(--r-sm);
      background: var(--accent-tint);
      color: var(--accent-ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
    }
    .text {
      flex: 1;
      min-width: 0;
    }
    h3 {
      font-size: var(--t-lead);
      letter-spacing: -0.015em;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      flex: none;
    }
  `,
})
export class CardHead {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly icon = input('');
}

/**
 * What a list shows when it has nothing to show.
 *
 * <p>Empty states say what would appear here and how to make it appear. "No data" tells someone
 * nothing they did not already know.
 */
@Component({
  selector: 'app-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="empty">
      <span class="glyph"><app-icon [name]="icon()" [size]="22" /></span>
      <p class="strong">{{ title() }}</p>
      @if (hint()) {
        <p class="small muted">{{ hint() }}</p>
      }
      <div class="action"><ng-content /></div>
    </div>
  `,
  styles: `
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--s-2);
      padding: var(--s-10) var(--s-5);
      text-align: center;
    }
    .glyph {
      width: 48px;
      height: 48px;
      border-radius: var(--r-md);
      background: var(--surface-sunken);
      color: var(--ink-tertiary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-bottom: var(--s-1);
    }
    .action:empty {
      display: none;
    }
    .action {
      margin-top: var(--s-3);
    }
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
  template: `<ng-content />`,
  host: { '[class]': '"badge tone-" + tone()' },
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--s-1);
      height: 22px;
      padding: 0 var(--s-2);
      border-radius: var(--r-xs);
      font-size: var(--t-caption);
      font-weight: 600;
      letter-spacing: 0.01em;
      white-space: nowrap;
    }
    :host(.tone-neutral) {
      background: var(--surface-sunken);
      color: var(--ink-secondary);
    }
    :host(.tone-accent) {
      background: var(--accent-tint);
      color: var(--accent-ink);
    }
    :host(.tone-positive) {
      background: var(--positive-tint);
      color: var(--positive);
    }
    :host(.tone-caution) {
      background: var(--caution-tint);
      color: var(--caution);
    }
    :host(.tone-critical) {
      background: var(--critical-tint);
      color: var(--critical-ink);
    }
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
    :host {
      display: block;
      border-radius: var(--r-sm);
      background: linear-gradient(
        90deg,
        var(--surface-sunken) 25%,
        #eeeef2 37%,
        var(--surface-sunken) 63%
      );
      background-size: 200% 100%;
      animation: shimmer 1.3s linear infinite;
    }
  `,
})
export class Skeleton {
  readonly height = input(16);
  readonly width = input('100%');
}
