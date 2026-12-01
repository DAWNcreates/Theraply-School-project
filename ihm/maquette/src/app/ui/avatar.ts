import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { LOOKS } from '../core/mock/data';

export type Expression = 'smile' | 'happy' | 'calm' | 'neutral' | 'focused' | 'worried' | 'sad' | 'tearful' | 'surprised';

interface Look {
  skin: string;
  hair?: 'short' | 'long' | 'bun' | 'white';
  hairColor?: string;
  curly?: boolean;
  hijab?: string;
  top: string;
  collar?: 'shirt' | 'hoodie' | 'cardigan' | 'round';
  beard?: boolean;
  mustache?: boolean;
  glasses?: boolean;
  old?: boolean;
  earrings?: boolean;
}

/** The cast of the storyboards, drawn the same way here. */
const CAST: Record<string, Look> = {
  youssef: { skin: '#D9A27E', hair: 'short', hairColor: '#2B2028', top: '#5867C9', collar: 'shirt', beard: true },
  lina: { skin: '#E6B593', hair: 'long', curly: true, hairColor: '#3A2622', top: '#E58FA6', collar: 'hoodie', earrings: true },
  habib: { skin: '#C98F6B', hair: 'white', hairColor: '#ECE9F2', top: '#8C7660', collar: 'cardigan', glasses: true, mustache: true, old: true },
  amel: { skin: '#E2B18E', hijab: '#9D7FD6', top: '#3FA796', collar: 'round' },
  salma: { skin: '#E9BC98', hair: 'long', hairColor: '#6B4232', top: '#E9A93C', collar: 'round', earrings: true },
  mehdi: { skin: '#C68E6A', hair: 'short', hairColor: '#1E1A22', top: '#3FA796', collar: 'round' },
  nour: { skin: '#DDA884', hair: 'bun', hairColor: '#4A2E26', top: '#E07A8B', collar: 'round', earrings: true },
  karim: { skin: '#CF9670', hair: 'short', hairColor: '#3B2A22', top: '#6A8FD8', collar: 'hoodie' },
  ines: { skin: '#EBC2A0', hair: 'bun', hairColor: '#7A4A2E', top: '#9C7FD6', collar: 'round', earrings: true },
  sami: { skin: '#B98463', hair: 'short', hairColor: '#141018', top: '#E9A93C', collar: 'shirt', beard: true },
  neutral: { skin: '#E0B08C', hair: 'short', hairColor: '#4A3A44', top: '#9C7FD6', collar: 'round' },
  // Amel's other patients.
  mounira: { skin: '#D7A07A', hijab: '#C9B6E8', top: '#7A8FBF', collar: 'cardigan', glasses: true, old: true },
  slim: { skin: '#C99472', hair: 'short', hairColor: '#6E6670', top: '#5F6B7A', collar: 'shirt', mustache: true, glasses: true },
  hela: { skin: '#E4B392', hair: 'long', hairColor: '#2E1F1C', top: '#3FA796', collar: 'round', earrings: true },
};

const shade = (hex: string, pct: number) => {
  const n = parseInt(hex.slice(1), 16), f = pct < 0 ? 0 : 255, p = Math.abs(pct) / 100;
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round((f - v) * p + v).toString(16).padStart(2, '0')).join('');
};
const INK = '#2A2140';

function face(e: Expression, o: Look): string {
  const dot = (x: number, y: number) => `<ellipse cx="${x}" cy="${y}" rx="4.2" ry="4.8" fill="${INK}"/><circle cx="${x + 1.4}" cy="${y - 1.7}" r="1.4" fill="#fff"/>`;
  const up = (x: number, y: number) => `<path d="M${x - 6} ${y + 2} Q${x} ${y - 6} ${x + 6} ${y + 2}" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  const down = (x: number, y: number) => `<path d="M${x - 6} ${y - 1} Q${x} ${y + 5} ${x + 6} ${y - 1}" stroke="${INK}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
  const bc = o.hijab ? shade(o.skin, -45) : o.hair === 'white' ? '#9C94A8' : o.hairColor ?? INK;
  const brow = (d: string) => `<path d="${d}" stroke="${bc}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
  const lip = '#8E3B55', line = (d: string, w = 3) => `<path d="${d}" stroke="${lip}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  const sadBrows = brow('M76 93 Q84 87 92 89') + brow('M108 89 Q116 87 124 93');
  const m: Record<Expression, string> = {
    smile: brow('M76 92 Q84 88 92 91') + brow('M108 91 Q116 88 124 92') + dot(84, 104) + dot(116, 104) + line('M87 126 Q100 137 113 126', 3.2),
    happy: brow('M76 89 Q84 84 92 88') + brow('M108 88 Q116 84 124 89') + up(84, 104) + up(116, 104) + `<path d="M85 123 Q100 145 115 123 Z" fill="#7A2E45"/><path d="M92 133 Q100 139 108 133 Q100 130 92 133 Z" fill="#E77D8F"/>`,
    calm: brow('M76 93 Q84 90 92 92') + brow('M108 92 Q116 90 124 93') + down(84, 105) + down(116, 105) + line('M90 127 Q100 133 110 127'),
    neutral: brow('M76 92 Q84 90 92 92') + brow('M108 92 Q116 90 124 92') + dot(84, 104) + dot(116, 104) + line('M91 129 Q100 131 109 129'),
    focused: brow('M76 94 L92 92') + brow('M108 92 L124 94') + dot(84, 105) + dot(116, 105) + line('M93 129 L107 129'),
    worried: brow('M76 93 Q84 86 92 88') + brow('M108 88 Q116 86 124 93') + dot(84, 105) + dot(116, 105) + line('M89 131 Q94 126 100 130 Q106 134 111 129'),
    sad: sadBrows + dot(84, 106) + dot(116, 106) + line('M90 133 Q100 125 110 133'),
    tearful: sadBrows + dot(84, 105) + dot(116, 105) + line('M90 128 Q100 133 110 128') + `<path d="M79 114 q4 8 0 12 q-4 -4 0 -12z" fill="#8EC5EE"/>`,
    surprised: brow('M76 87 Q84 82 92 86') + brow('M108 86 Q116 82 124 87') + dot(84, 103) + dot(116, 103) + `<ellipse cx="100" cy="129" rx="7" ry="8" fill="#7A2E45"/>`,
  };
  return m[e];
}

export function drawPerson(o: Look, expr: Expression): string {
  const skin = o.skin, hc = o.hairColor ?? INK, top = o.top, P: string[] = [];
  P.push(`<path d="M22 246 C 24 204 56 180 100 178 C 144 180 176 204 178 246 Z" fill="${top}"/>`);
  if (o.hair === 'long') {
    P.push(`<path d="M50 100 C 40 150 42 196 56 224 L144 224 C 158 196 160 150 150 100 C 152 64 130 40 100 40 C 70 40 48 64 50 100 Z" fill="${hc}"/>`);
    if (o.curly) P.push([[52, 214], [64, 224], [138, 224], [150, 212], [46, 188], [156, 186], [44, 160], [158, 158], [46, 132], [156, 130]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="${hc}"/>`).join(''));
  }
  if (o.hair === 'bun') P.push(`<circle cx="100" cy="42" r="19" fill="${hc}"/>`);
  if (o.hijab) P.push(`<path d="M48 106 C 44 62 74 32 100 32 C 126 32 156 62 152 106 C 152 138 148 158 170 198 C 138 214 62 214 30 198 C 52 158 48 138 48 106 Z" fill="${o.hijab}"/>`);
  P.push(`<path d="M86 134 L86 166 C 90 182 110 182 114 166 L114 134 Z" fill="${shade(skin, -12)}"/>`);
  if (o.collar === 'shirt') P.push(`<path d="M82 174 L100 198 L118 174 L110 168 L100 186 L90 168 Z" fill="#fff"/>`);
  if (o.collar === 'hoodie') P.push(`<path d="M60 194 C 64 168 82 160 100 166 C 118 160 136 168 140 194 C 124 182 112 179 100 182 C 88 179 76 182 60 194 Z" fill="${shade(top, -14)}"/><path d="M92 186 v24 M108 186 v24" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`);
  if (o.collar === 'cardigan') P.push(`<path d="M84 176 L100 214 L116 176 Z" fill="#F3EFE6"/><path d="M86 175 L100 192 L92 171Z M114 175 L100 192 L108 171Z" fill="#fff"/><path d="M84 179 L100 246 M116 179 L100 246" stroke="${shade(top, -24)}" stroke-width="3"/>`);
  if (o.collar === 'round') P.push(`<path d="M82 176 C 88 190 112 190 118 176" fill="none" stroke="${shade(top, -18)}" stroke-width="3"/>`);
  if (!o.hijab) P.push(`<ellipse cx="59" cy="104" rx="7.5" ry="10.5" fill="${skin}"/><ellipse cx="141" cy="104" rx="7.5" ry="10.5" fill="${skin}"/>`);
  P.push(`<path d="M100 50 C 127 50 141 72 141 101 C 141 130 124 151 100 151 C 76 151 59 130 59 101 C 59 72 73 50 100 50 Z" fill="${skin}"/>`);
  if (o.hijab) P.push(`<path d="M57 100 C 56 64 78 44 100 44 C 122 44 144 64 143 100 C 136 76 120 60 100 60 C 80 60 64 76 57 100 Z" fill="${shade(o.hijab, -10)}"/><path d="M57 96 C 54 126 64 148 86 156 C 70 160 56 152 50 140 C 46 124 50 108 57 96 Z M143 96 C 146 126 136 148 114 156 C 130 160 144 152 150 140 C 154 124 150 108 143 96 Z" fill="${o.hijab}"/>`);
  if (o.hair === 'short') P.push(`<path d="M58 100 C 52 62 76 40 104 42 C 132 44 148 64 142 100 C 140 86 135 77 127 72 C 116 80 94 81 76 76 C 68 82 62 90 58 100 Z" fill="${hc}"/>`);
  if (o.hair === 'long') P.push(`<path d="M57 106 C 51 64 76 42 102 42 C 130 42 149 64 143 106 C 138 86 128 72 112 66 C 104 77 86 86 66 92 C 62 96 59 101 57 106 Z" fill="${hc}"/>` + (o.curly ? `<circle cx="70" cy="62" r="10" fill="${hc}"/><circle cx="88" cy="48" r="11" fill="${hc}"/><circle cx="112" cy="47" r="11" fill="${hc}"/><circle cx="131" cy="60" r="10" fill="${hc}"/>` : ''));
  if (o.hair === 'bun') P.push(`<path d="M58 102 C 54 66 76 44 102 44 C 128 44 146 66 142 102 C 136 80 122 66 100 64 C 84 68 68 82 58 102 Z" fill="${hc}"/>`);
  if (o.hair === 'white') P.push(`<path d="M57 110 C 55 90 59 76 70 67 C 72 80 70 95 65 112 Z M143 110 C 145 90 141 76 130 67 C 128 80 130 95 135 112 Z" fill="${hc}"/><path d="M82 54 Q96 46 116 52" stroke="${hc}" stroke-width="5" fill="none" stroke-linecap="round"/>`);
  if (o.old) P.push(`<g stroke="${shade(skin, -24)}" stroke-width="1.7" fill="none" stroke-linecap="round" opacity=".75"><path d="M84 70 Q100 66 116 70"/><path d="M70 108 l-6 2 M130 108 l6 2"/><path d="M86 128 Q81 136 84 143 M114 128 Q119 136 116 143"/></g>`);
  P.push(`<path d="M100 106 Q96 116 101 119" stroke="${shade(skin, -28)}" stroke-width="2.3" fill="none" stroke-linecap="round"/><circle cx="77" cy="119" r="7.5" fill="#F08FA0" opacity=".28"/><circle cx="123" cy="119" r="7.5" fill="#F08FA0" opacity=".28"/>`);
  if (o.beard) P.push(`<path d="M61 110 C 63 140 82 154 100 154 C 118 154 137 140 139 110 C 134 133 118 145 100 145 C 82 145 66 133 61 110 Z" fill="${hc}" opacity=".38"/>`);
  P.push(face(expr, o));
  if (o.mustache) P.push(`<path d="M83 121 C 89 114 98 115 100 119 C 102 115 111 114 117 121 C 110 124 104 123 100 121 C 96 123 90 124 83 121 Z" fill="${hc}"/>`);
  if (o.glasses) P.push(`<g fill="rgba(255,255,255,.16)" stroke="#3B2A6B" stroke-width="2.6"><circle cx="84" cy="104" r="12"/><circle cx="116" cy="104" r="12"/></g><path d="M96 103 Q100 99.5 104 103" stroke="#3B2A6B" stroke-width="2.4" fill="none"/>`);
  if (o.earrings) P.push(`<circle cx="59" cy="117" r="3" fill="#E9A93C"/><circle cx="141" cy="117" r="3" fill="#E9A93C"/>`);
  return P.join('');
}

export function lookOf(who: string | null | undefined): Look {
  if (!who) return CAST['neutral'];
  return CAST[who] ?? CAST[LOOKS[who] ?? ''] ?? CAST['neutral'];
}

/**
 * Un portrait dessiné, celui des storyboards.
 *
 * <p>`who` accepte un identifiant de personne ou un nom de personnage. L'expression peut changer :
 * le visage de l'écran « Comment allez-vous ? » sourit quand l'humeur monte.
 */
@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="ring" [class.live]="live()" [style.width.px]="size()" [style.height.px]="size()" [innerHTML]="svg()"></span>`,
  styles: `
    :host { display: inline-flex; flex: none; }
    .ring { display: block; border-radius: 50%; overflow: hidden; background: radial-gradient(circle at 50% 38%, #fff 0%, var(--accent-wash) 55%, var(--accent-line) 100%); box-shadow: 0 0 0 2px var(--surface), 0 4px 14px rgba(59, 42, 107, .16); }
    .ring.live { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px #3fbf8a, 0 4px 14px rgba(59, 42, 107, .16); }
    .ring :first-child { width: 100%; height: 100%; display: block; }
  `,
})
export class Avatar {
  private readonly sanitizer = inject(DomSanitizer);
  readonly who = input<string | null | undefined>('neutral');
  readonly expr = input<Expression>('smile');
  readonly size = input(40);
  readonly live = input(false);

  protected readonly svg = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(`<svg viewBox="20 30 160 160" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g class="face">${drawPerson(lookOf(this.who()), this.expr())}</g></svg>`),
  );
}
