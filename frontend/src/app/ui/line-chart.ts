import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

export interface ChartPoint {
  /** What the x position is, as a person reads it: "3 Sep". */
  readonly label: string;
  /** Null where there is no value — a gap in the line, never a zero. */
  readonly value: number | null;
  /** Optional extra line for the tooltip, for example "4 check-ins". */
  readonly note?: string;
}

const H = 200;
const PAD = { top: 16, right: 44, bottom: 26, left: 34 };

/**
 * One series over time.
 *
 * <p>Single series on purpose: the title outside the chart names it, so there is no legend box.
 * A missing value breaks the line rather than dropping to zero — for check-ins a gap means "no
 * check-in that day", and for analytics it means "withheld below the privacy threshold", and both
 * would be lies drawn as a dip. Hover reads the nearest point; the same numbers sit in a visually
 * hidden table for screen readers.
 */
@Component({
  selector: 'app-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chart" (mouseleave)="hover.set(null)">
      <svg
        [attr.viewBox]="'0 0 ' + w() + ' ' + h"
        [attr.height]="h"
        role="img"
        [attr.aria-label]="label()"
        (mousemove)="track($event)"
      >
        @for (tick of ticks(); track tick.value) {
          <line
            class="grid"
            [attr.x1]="pad.left"
            [attr.x2]="w() - pad.right"
            [attr.y1]="tick.y"
            [attr.y2]="tick.y"
          />
          <text class="axis" [attr.x]="pad.left - 8" [attr.y]="tick.y + 4" text-anchor="end">
            {{ tick.value }}
          </text>
        }
        @for (segment of segments(); track $index) {
          <path class="area" [attr.d]="segment.area" />
          <path class="line" [attr.d]="segment.line" />
        }
        @for (label of xLabels(); track label.x) {
          <text class="axis" [attr.x]="label.x" [attr.y]="h - 6" text-anchor="middle">
            {{ label.text }}
          </text>
        }
        @if (last(); as end) {
          <circle class="dot" [attr.cx]="end.x" [attr.cy]="end.y" r="4.5" />
          <text class="end" [attr.x]="end.x + 9" [attr.y]="end.y + 4">{{ format(end.value) }}</text>
        }
        @if (hovered(); as point) {
          <line
            class="cross"
            [attr.x1]="point.x"
            [attr.x2]="point.x"
            [attr.y1]="pad.top"
            [attr.y2]="h - pad.bottom"
          />
          @if (point.y !== null) {
            <circle class="dot" [attr.cx]="point.x" [attr.cy]="point.y" r="4.5" />
          }
        }
      </svg>
      @if (hovered(); as point) {
        <div class="tip" [style.left.px]="tipX(point.x)">
          <span class="caption">{{ point.label }}</span>
          <span class="strong">{{
            point.value === null ? emptyWord() : format(point.value) + unit()
          }}</span>
          @if (point.note) {
            <span class="caption">{{ point.note }}</span>
          }
        </div>
      }
      <table class="sr-only">
        <caption>
          {{
            label()
          }}
        </caption>
        <tbody>
          @for (point of points(); track $index) {
            <tr>
              <th scope="row">{{ point.label }}</th>
              <td>{{ point.value === null ? emptyWord() : format(point.value) + unit() }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .chart {
      position: relative;
    }
    svg {
      display: block;
      width: 100%;
      height: 200px;
      overflow: visible;
    }
    .grid {
      stroke: var(--line);
      stroke-width: 1;
      vector-effect: non-scaling-stroke;
    }
    .axis {
      fill: var(--ink-tertiary);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }
    .line {
      fill: none;
      stroke: var(--accent);
      stroke-width: 2;
      stroke-linejoin: round;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .area {
      fill: var(--accent);
      opacity: 0.1;
    }
    .dot {
      fill: var(--accent);
      stroke: var(--surface);
      stroke-width: 2;
      vector-effect: non-scaling-stroke;
    }
    .end {
      fill: var(--ink);
      font-size: 12px;
      font-weight: 600;
    }
    .cross {
      stroke: var(--line-strong);
      stroke-width: 1;
      vector-effect: non-scaling-stroke;
    }
    .tip {
      position: absolute;
      top: 0;
      transform: translateX(-50%);
      pointer-events: none;
      display: flex;
      flex-direction: column;
      gap: 1px;
      padding: var(--s-2) var(--s-3);
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      box-shadow: var(--shadow-md);
      white-space: nowrap;
      font-size: var(--t-small);
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
  `,
})
export class LineChart {
  readonly points = input.required<ChartPoint[]>();
  readonly label = input('Chart');
  /** Fixed bounds for a known scale, such as 1–10; otherwise taken from the data. */
  readonly min = input<number | null>(null);
  readonly max = input<number | null>(null);
  readonly unit = input('');
  readonly decimals = input(1);
  readonly emptyWord = input('No value');

  /** The rendered width in pixels, so text and strokes are drawn at their real size. */
  protected readonly w = signal(640);
  protected readonly h = H;
  protected readonly pad = PAD;
  protected readonly hover = signal<number | null>(null);

  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    const observer = new ResizeObserver(([entry]) =>
      this.w.set(Math.max(240, Math.round(entry.contentRect.width))),
    );
    afterNextRender(() => observer.observe(host));
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  private readonly bounds = computed(() => {
    const values = this.points()
      .map((p) => p.value)
      .filter((v): v is number => v !== null);
    let lo = this.min() ?? Math.min(0, ...values);
    let hi = this.max() ?? Math.max(1, ...values);
    if (hi === lo) hi = lo + 1;
    if (this.max() === null) hi = niceCeil(hi);
    return { lo, hi };
  });

  private readonly xs = computed(() => {
    const n = this.points().length;
    const span = this.w() - PAD.left - PAD.right;
    return this.points().map((_, i) => PAD.left + (n <= 1 ? span / 2 : (span * i) / (n - 1)));
  });

  private y(value: number): number {
    const { lo, hi } = this.bounds();
    return PAD.top + (H - PAD.top - PAD.bottom) * (1 - (value - lo) / (hi - lo));
  }

  protected readonly ticks = computed(() => {
    const { lo, hi } = this.bounds();
    return [0, 0.5, 1].map((f) => {
      const value = Math.round(lo + (hi - lo) * f);
      return { value, y: this.y(value) };
    });
  });

  /** Runs of consecutive values; a null starts a new run. */
  protected readonly segments = computed(() => {
    const xs = this.xs();
    const base = this.y(this.bounds().lo);
    const runs: { x: number; y: number }[][] = [];
    let current: { x: number; y: number }[] = [];
    this.points().forEach((p, i) => {
      if (p.value === null) {
        if (current.length) runs.push(current);
        current = [];
      } else {
        current.push({ x: xs[i], y: this.y(p.value) });
      }
    });
    if (current.length) runs.push(current);
    return runs.map((run) => {
      const pts =
        run.length === 1
          ? [
              { ...run[0], x: run[0].x - 2 },
              { ...run[0], x: run[0].x + 2 },
            ]
          : run;
      const line = pts
        .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join('');
      const area = `${line}L${pts[pts.length - 1].x.toFixed(1)},${base}L${pts[0].x.toFixed(1)},${base}Z`;
      return { line, area };
    });
  });

  protected readonly xLabels = computed(() => {
    const points = this.points();
    const xs = this.xs();
    if (!points.length) return [];
    const every = Math.max(1, Math.ceil(points.length / 6));
    return points.map((p, i) => ({ text: p.label, x: xs[i], i })).filter((l) => l.i % every === 0);
  });

  protected readonly last = computed(() => {
    const points = this.points();
    for (let i = points.length - 1; i >= 0; i--) {
      const v = points[i].value;
      if (v !== null) return { x: this.xs()[i], y: this.y(v), value: v };
    }
    return null;
  });

  protected readonly hovered = computed(() => {
    const i = this.hover();
    if (i === null) return null;
    const p = this.points()[i];
    if (!p) return null;
    return { ...p, x: this.xs()[i], y: p.value === null ? null : this.y(p.value) };
  });

  protected track(event: MouseEvent): void {
    const svg = event.currentTarget as SVGSVGElement;
    const box = svg.getBoundingClientRect();
    const x = event.clientX - box.left;
    const xs = this.xs();
    let best = 0;
    for (let i = 1; i < xs.length; i++) {
      if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
    }
    this.hover.set(xs.length ? best : null);
  }

  /** Keeps the tooltip inside the chart near either edge. */
  protected tipX(x: number): number {
    return Math.min(Math.max(x, 72), this.w() - 72);
  }

  protected format(value: number): string {
    return value.toLocaleString('en-GB', { maximumFractionDigits: this.decimals() });
  }
}

function niceCeil(value: number): number {
  if (value <= 10) return Math.ceil(value);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / magnitude) * magnitude;
}
