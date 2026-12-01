import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import * as lucide from 'lucide';

/** Lucide's own shape: a list of [tag, attributes] pairs. */
type IconNode = [string, Record<string, string | number>][];

/**
 * A single icon, rendered from Lucide's geometry.
 *
 * <p>The Angular wrapper for Lucide does not support this Angular version yet, and forcing the
 * peer range would be pretending. Lucide's framework-agnostic package exports the same path data,
 * so this component renders it directly: authentic icons, one dependency, and only the icons
 * actually referenced end up in the bundle.
 *
 * <p>Icons are never decorative here — every one either replaces a word or reinforces it, and an
 * icon used alone carries a label for screen readers. There are no emoji anywhere in this product.
 */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      xmlns="http://www.w3.org/2000/svg"
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      [attr.stroke]="'currentColor'"
      [attr.stroke-width]="strokeWidth()"
      stroke-linecap="round"
      stroke-linejoin="round"
      [attr.aria-hidden]="label() ? null : true"
      [attr.role]="label() ? 'img' : null"
      [attr.aria-label]="label() || null"
    >
      @for (node of nodes(); track $index) {
        <svg:g>
          @switch (node[0]) {
            @case ('path') {
              <svg:path [attr.d]="$any(node[1])['d']" />
            }
            @case ('circle') {
              <svg:circle
                [attr.cx]="$any(node[1])['cx']"
                [attr.cy]="$any(node[1])['cy']"
                [attr.r]="$any(node[1])['r']"
              />
            }
            @case ('rect') {
              <svg:rect
                [attr.x]="$any(node[1])['x']"
                [attr.y]="$any(node[1])['y']"
                [attr.width]="$any(node[1])['width']"
                [attr.height]="$any(node[1])['height']"
                [attr.rx]="$any(node[1])['rx']"
                [attr.ry]="$any(node[1])['ry']"
              />
            }
            @case ('line') {
              <svg:line
                [attr.x1]="$any(node[1])['x1']"
                [attr.y1]="$any(node[1])['y1']"
                [attr.x2]="$any(node[1])['x2']"
                [attr.y2]="$any(node[1])['y2']"
              />
            }
            @case ('polyline') {
              <svg:polyline [attr.points]="$any(node[1])['points']" />
            }
            @case ('polygon') {
              <svg:polygon [attr.points]="$any(node[1])['points']" />
            }
            @case ('ellipse') {
              <svg:ellipse
                [attr.cx]="$any(node[1])['cx']"
                [attr.cy]="$any(node[1])['cy']"
                [attr.rx]="$any(node[1])['rx']"
                [attr.ry]="$any(node[1])['ry']"
              />
            }
          }
        </svg:g>
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      line-height: 0;
    }
  `,
})
export class Icon {
  /** A Lucide icon name in PascalCase, for example {@code CalendarDays}. */
  readonly name = input.required<string>();
  readonly size = input(18);
  readonly strokeWidth = input(1.75);
  /** Set when the icon stands alone; omitted when adjacent text already says it. */
  readonly label = input('');

  protected readonly nodes = computed<IconNode>(() => {
    const icon = (lucide as unknown as Record<string, IconNode>)[this.name()];
    if (!icon) {
      // A missing icon should be obvious in development and harmless in production.
      console.warn(`[icon] unknown Lucide icon: ${this.name()}`);
      return [];
    }
    return icon;
  });
}
