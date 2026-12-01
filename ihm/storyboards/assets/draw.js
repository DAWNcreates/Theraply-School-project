// Theraply storyboards — drawing kit. Characters and rooms are SVG; the app screens are HTML
// inside drawn devices, so their text wraps like a real interface. No dependency, works from file://.
(function () {
  const shade = (hex, pct) => {
    const n = parseInt(hex.slice(1), 16), f = pct < 0 ? 0 : 255, p = Math.abs(pct) / 100;
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round((f - v) * p + v));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  const INK = '#2A2140';

  // ------------------------------------------------------------------ people (busts, 200×246 frame)
  function eyesAndMouth(e, o) {
    const dot = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="4.2" ry="4.8" fill="${INK}"/><circle cx="${x + 1.4}" cy="${y - 1.7}" r="1.4" fill="#fff"/>`;
    const arcUp = (x, y) => `<path d="M${x - 6} ${y + 2} Q${x} ${y - 6} ${x + 6} ${y + 2}" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    const arcDown = (x, y) => `<path d="M${x - 6} ${y - 1} Q${x} ${y + 5} ${x + 6} ${y - 1}" stroke="${INK}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
    const browC = o.hijab ? shade(o.skin, -45) : shade(o.hairColor === '#ECE9F2' ? '#9C94A8' : o.hairColor, 0);
    const brow = (d) => `<path d="${d}" stroke="${browC}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
    const lip = '#8E3B55';
    const m = {
      smile: { eyes: dot(84, 104) + dot(116, 104), brows: brow('M76 92 Q84 88 92 91') + brow('M108 91 Q116 88 124 92'), mouth: `<path d="M87 126 Q100 137 113 126" stroke="${lip}" stroke-width="3.2" fill="none" stroke-linecap="round"/>` },
      happy: { eyes: arcUp(84, 104) + arcUp(116, 104), brows: brow('M76 89 Q84 84 92 88') + brow('M108 88 Q116 84 124 89'), mouth: `<path d="M85 123 Q100 145 115 123 Z" fill="#7A2E45"/><path d="M92 133 Q100 139 108 133 Q100 130 92 133 Z" fill="#E77D8F"/>` },
      calm: { eyes: arcDown(84, 105) + arcDown(116, 105), brows: brow('M76 93 Q84 90 92 92') + brow('M108 92 Q116 90 124 93'), mouth: `<path d="M90 127 Q100 133 110 127" stroke="${lip}" stroke-width="3" fill="none" stroke-linecap="round"/>` },
      neutral: { eyes: dot(84, 104) + dot(116, 104), brows: brow('M76 92 Q84 90 92 92') + brow('M108 92 Q116 90 124 92'), mouth: `<path d="M91 129 Q100 131 109 129" stroke="${lip}" stroke-width="3" fill="none" stroke-linecap="round"/>` },
      focused: { eyes: dot(84, 105) + dot(116, 105), brows: brow('M76 94 L92 92') + brow('M108 92 L124 94'), mouth: `<path d="M93 129 L107 129" stroke="${lip}" stroke-width="3" stroke-linecap="round"/>` },
      worried: { eyes: dot(84, 105) + dot(116, 105), brows: brow('M76 93 Q84 86 92 88') + brow('M108 88 Q116 86 124 93'),
        mouth: `<path d="M89 131 Q94 126 100 130 Q106 134 111 129" stroke="${lip}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
        extra: o.hijab ? '' : `<path d="M140 80 q5 8 0 12 q-5 -4 0 -12z" fill="#9ED0F2"/>` },
      sad: { eyes: dot(84, 106) + dot(116, 106), brows: brow('M76 93 Q84 87 92 89') + brow('M108 89 Q116 87 124 93'), mouth: `<path d="M90 133 Q100 125 110 133" stroke="${lip}" stroke-width="3" fill="none" stroke-linecap="round"/>` },
      tearful: { eyes: dot(84, 105) + dot(116, 105), brows: brow('M76 93 Q84 87 92 89') + brow('M108 89 Q116 87 124 93'), mouth: `<path d="M90 128 Q100 133 110 128" stroke="${lip}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
        extra: `<path d="M79 114 q4 8 0 12 q-4 -4 0 -12z" fill="#8EC5EE"/>` },
      surprised: { eyes: dot(84, 103) + dot(116, 103), brows: brow('M76 87 Q84 82 92 86') + brow('M108 86 Q116 82 124 87'), mouth: `<ellipse cx="100" cy="129" rx="7" ry="8" fill="#7A2E45"/>` },
    }[e] ?? null;
    return m;
  }

  function person(o) {
    const skin = o.skin, hairC = o.hairColor ?? '#2B2028', top = o.top ?? '#7E57C2', s = o.s ?? 1, P = [];
    P.push(`<path d="M22 246 C 24 204 56 180 100 178 C 144 180 176 204 178 246 Z" fill="${top}"/>`);
    P.push(`<path d="M22 246 C 24 214 40 196 62 188 C 54 206 50 226 52 246 Z" fill="${shade(top, -14)}" opacity=".6"/>`);
    if (o.hair === 'long') {
      P.push(`<path d="M50 100 C 40 150 42 196 56 224 L144 224 C 158 196 160 150 150 100 C 152 64 130 40 100 40 C 70 40 48 64 50 100 Z" fill="${hairC}"/>`);
      if (o.curly) P.push([[52, 214], [64, 224], [138, 224], [150, 212], [46, 188], [156, 186], [44, 160], [158, 158], [46, 132], [156, 130]]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="${hairC}"/>`).join(''));
    }
    if (o.hair === 'bun') P.push(`<circle cx="100" cy="42" r="19" fill="${hairC}"/><path d="M86 52 Q100 46 114 52" stroke="${shade(o.top ?? '#888', -10)}" stroke-width="4" fill="none"/>`);
    if (o.hijab) P.push(`<path d="M48 106 C 44 62 74 32 100 32 C 126 32 156 62 152 106 C 152 138 148 158 170 198 C 138 214 62 214 30 198 C 52 158 48 138 48 106 Z" fill="${o.hijab}"/>`);
    P.push(`<path d="M86 134 L86 166 C 90 182 110 182 114 166 L114 134 Z" fill="${shade(skin, -12)}"/>`);
    const c = o.collar;
    if (c === 'shirt') P.push(`<path d="M100 196 V246" stroke="${shade(top, -18)}" stroke-width="2.5"/><path d="M82 174 L100 198 L118 174 L110 168 L100 186 L90 168 Z" fill="#fff"/>`);
    if (c === 'hoodie') P.push(`<path d="M60 194 C 64 168 82 160 100 166 C 118 160 136 168 140 194 C 124 182 112 179 100 182 C 88 179 76 182 60 194 Z" fill="${shade(top, -14)}"/><path d="M92 186 v24 M108 186 v24" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`);
    if (c === 'cardigan') P.push(`<path d="M84 176 L100 214 L116 176 Z" fill="#F3EFE6"/><path d="M86 175 L100 192 L92 171Z M114 175 L100 192 L108 171Z" fill="#fff"/><path d="M84 179 L100 246 M116 179 L100 246" stroke="${shade(top, -24)}" stroke-width="3"/><circle cx="100" cy="226" r="2.6" fill="${shade(top, -35)}"/><circle cx="100" cy="240" r="2.6" fill="${shade(top, -35)}"/>`);
    if (c === 'round') P.push(`<path d="M82 176 C 88 190 112 190 118 176" fill="none" stroke="${shade(top, -18)}" stroke-width="3"/>`);
    if (!o.hijab) P.push(`<ellipse cx="59" cy="104" rx="7.5" ry="10.5" fill="${skin}"/><ellipse cx="141" cy="104" rx="7.5" ry="10.5" fill="${skin}"/><path d="M57 100 q3 4 0 8 M143 100 q-3 4 0 8" stroke="${shade(skin, -20)}" stroke-width="1.6" fill="none"/>`);
    P.push(`<path d="M100 50 C 127 50 141 72 141 101 C 141 130 124 151 100 151 C 76 151 59 130 59 101 C 59 72 73 50 100 50 Z" fill="${skin}"/>`);
    if (o.hijab) P.push(`<path d="M57 100 C 56 64 78 44 100 44 C 122 44 144 64 143 100 C 136 76 120 60 100 60 C 80 60 64 76 57 100 Z" fill="${shade(o.hijab, -10)}"/><path d="M57 96 C 54 126 64 148 86 156 C 70 160 56 152 50 140 C 46 124 50 108 57 96 Z M143 96 C 146 126 136 148 114 156 C 130 160 144 152 150 140 C 154 124 150 108 143 96 Z" fill="${o.hijab}"/>`);
    if (o.hair === 'short') P.push(`<path d="M58 100 C 52 62 76 40 104 42 C 132 44 148 64 142 100 C 140 86 135 77 127 72 C 116 80 94 81 76 76 C 68 82 62 90 58 100 Z" fill="${hairC}"/><path d="M84 52 Q100 46 118 53" stroke="${shade(hairC, 30)}" stroke-width="3" fill="none" opacity=".55"/>`);
    if (o.hair === 'long') P.push(`<path d="M57 106 C 51 64 76 42 102 42 C 130 42 149 64 143 106 C 138 86 128 72 112 66 C 104 77 86 86 66 92 C 62 96 59 101 57 106 Z" fill="${hairC}"/>`
      + (o.curly ? `<circle cx="70" cy="62" r="10" fill="${hairC}"/><circle cx="88" cy="48" r="11" fill="${hairC}"/><circle cx="112" cy="47" r="11" fill="${hairC}"/><circle cx="131" cy="60" r="10" fill="${hairC}"/>` : ''));
    if (o.hair === 'bun') P.push(`<path d="M58 102 C 54 66 76 44 102 44 C 128 44 146 66 142 102 C 136 80 122 66 100 64 C 84 68 68 82 58 102 Z" fill="${hairC}"/>`);
    if (o.hair === 'white') P.push(`<path d="M57 110 C 55 90 59 76 70 67 C 72 80 70 95 65 112 Z M143 110 C 145 90 141 76 130 67 C 128 80 130 95 135 112 Z" fill="${hairC}"/><path d="M82 54 Q96 46 116 52" stroke="${hairC}" stroke-width="5" fill="none" stroke-linecap="round"/>`);
    if (o.old) P.push(`<g stroke="${shade(skin, -24)}" stroke-width="1.7" fill="none" stroke-linecap="round" opacity=".75"><path d="M84 70 Q100 66 116 70"/><path d="M88 77 Q100 74 112 77"/><path d="M70 108 l-6 2 M71 113 l-6 4 M130 108 l6 2 M129 113 l6 4"/><path d="M86 128 Q81 136 84 143 M114 128 Q119 136 116 143"/></g>`);
    P.push(`<path d="M100 106 Q96 116 101 119" stroke="${shade(skin, -28)}" stroke-width="2.3" fill="none" stroke-linecap="round"/>`);
    P.push(`<circle cx="77" cy="119" r="7.5" fill="#F08FA0" opacity=".28"/><circle cx="123" cy="119" r="7.5" fill="#F08FA0" opacity=".28"/>`);
    if (o.beard) P.push(`<path d="M61 110 C 63 140 82 154 100 154 C 118 154 137 140 139 110 C 134 133 118 145 100 145 C 82 145 66 133 61 110 Z" fill="${hairC}" opacity=".38"/><path d="M86 123 Q100 117 114 123 Q100 121 86 123 Z" fill="${hairC}" opacity=".45"/>`);
    const f = eyesAndMouth(o.expr ?? 'smile', { ...o, hairColor: hairC });
    P.push(f.brows, f.eyes, f.mouth, f.extra ?? '');
    if (o.mustache) P.push(`<path d="M83 121 C 89 114 98 115 100 119 C 102 115 111 114 117 121 C 110 124 104 123 100 121 C 96 123 90 124 83 121 Z" fill="${hairC}"/>`);
    if (o.glasses) P.push(`<g fill="rgba(255,255,255,.16)" stroke="#3B2A6B" stroke-width="2.6"><circle cx="84" cy="104" r="12"/><circle cx="116" cy="104" r="12"/></g><path d="M96 103 Q100 99.5 104 103 M72 102 L60 99 M128 102 L140 99" stroke="#3B2A6B" stroke-width="2.4" fill="none"/>`);
    if (o.headphones) P.push(`<path d="M56 104 C 52 54 148 54 144 104" stroke="#3B2A6B" stroke-width="6" fill="none"/><rect x="48" y="94" width="14" height="26" rx="6" fill="#3B2A6B"/><rect x="138" y="94" width="14" height="26" rx="6" fill="#3B2A6B"/>`);
    if (o.earrings) P.push(`<circle cx="59" cy="117" r="3" fill="#E9A93C"/><circle cx="141" cy="117" r="3" fill="#E9A93C"/>`);
    const tf = o.flip ? `translate(${o.x ?? 0} ${o.y ?? 0}) scale(${-s} ${s}) translate(-200 0)` : `translate(${o.x ?? 0} ${o.y ?? 0}) scale(${s})`;
    return `<g transform="${tf}">${P.join('')}</g>`;
  }
  const avatar = (o, expr = 'smile') => `<svg viewBox="20 30 160 160" xmlns="http://www.w3.org/2000/svg">${person({ ...o, expr, x: 0, y: 0, s: 1 })}</svg>`;

  // An arm (sleeve + hand), in scene coordinates.
  const arm = (x1, y1, x2, y2, top, skin, bend = 0) => {
    const cx = (x1 + x2) / 2 + bend, cy = (y1 + y2) / 2 + Math.abs(bend) * .4;
    return `<path d="M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}" stroke="${top}" stroke-width="30" stroke-linecap="round" fill="none"/><circle cx="${x2}" cy="${y2}" r="14" fill="${skin}"/>`;
  };
  const minidev = (x, y, w, h, r = 6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#241B3F"/><rect x="${x + 3}" y="${y + 4}" width="${w - 6}" height="${h - 8}" rx="${r - 2}" fill="#CFC0F2"/>`;
  const zoom = (from, to) => `<g stroke="#9C7FD6" stroke-width="2" stroke-dasharray="5 6" fill="none" opacity=".75">${from.map((p, i) => `<path d="M${p[0]} ${p[1]} L${to[i][0]} ${to[i][1]}"/>`).join('')}</g>`;

  // ------------------------------------------------------------------ rooms and props
  const DEFS = `<defs>
    <linearGradient id="wDay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F8F3FE"/><stop offset="1" stop-color="#EDE3FB"/></linearGradient>
    <linearGradient id="wEve" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9CBF2"/><stop offset="1" stop-color="#C8B6EB"/></linearGradient>
    <linearGradient id="wNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A2E68"/><stop offset="1" stop-color="#2A2150"/></linearGradient>
    <linearGradient id="skyDay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFE0FF"/><stop offset="1" stop-color="#F2F8FF"/></linearGradient>
    <linearGradient id="skyEve" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7C6BC9"/><stop offset="1" stop-color="#F3B8C4"/></linearGradient>
    <linearGradient id="skyNight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#15122F"/><stop offset="1" stop-color="#3B2F72"/></linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#FFE7A8" stop-opacity=".85"/><stop offset="1" stop-color="#FFE7A8" stop-opacity="0"/></radialGradient>
    <radialGradient id="screenGlow"><stop offset="0" stop-color="#D9CCFF" stop-opacity=".75"/><stop offset="1" stop-color="#D9CCFF" stop-opacity="0"/></radialGradient>
  </defs>`;
  const W = 730, H = 410, FLOOR = 342;
  function room(kind = 'day') {
    const wall = { day: 'url(#wDay)', eve: 'url(#wEve)', night: 'url(#wNight)' }[kind];
    const floor = { day: '#E4D8F6', eve: '#B9A6E2', night: '#231C45' }[kind];
    return `${DEFS}<rect width="${W}" height="${H}" fill="${wall}"/><rect y="${FLOOR}" width="${W}" height="${H - FLOOR}" fill="${floor}"/><rect y="${FLOOR - 4}" width="${W}" height="5" fill="${shade(floor, kind === 'night' ? 12 : -6)}"/>`;
  }
  function win(x, y, w, h, { sky = 'day', view = 'medina' } = {}) {
    const frame = sky === 'night' ? '#5A4B95' : '#FFFFFF', ix = x + 9, iy = y + 9, iw = w - 18, ih = h - 18;
    let v = `<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="6" fill="url(#${sky === 'night' ? 'skyNight' : sky === 'eve' ? 'skyEve' : 'skyDay'})"/>`;
    if (sky === 'night') v += `<circle cx="${ix + iw - 28}" cy="${iy + 26}" r="14" fill="#FFF3C9"/><circle cx="${ix + iw - 21}" cy="${iy + 21}" r="12" fill="#1E1940"/>`
      + [[.18, .2], [.35, .42], [.55, .15], [.12, .55], [.7, .5]].map(([a, b]) => `<circle cx="${ix + iw * a}" cy="${iy + ih * b}" r="1.8" fill="#fff" opacity=".9"/>`).join('');
    else if (sky === 'eve') v += `<circle cx="${ix + iw * .7}" cy="${iy + ih * .62}" r="16" fill="#FFD7A0" opacity=".9"/>`;
    else v += `<circle cx="${ix + iw - 30}" cy="${iy + 28}" r="14" fill="#FFE08A"/><ellipse cx="${ix + 40}" cy="${iy + 30}" rx="22" ry="9" fill="#fff" opacity=".9"/><ellipse cx="${ix + 56}" cy="${iy + 25}" rx="14" ry="9" fill="#fff" opacity=".9"/>`;
    if (view === 'medina') {
      const base = iy + ih, hc = sky === 'night' ? '#4A3F7E' : sky === 'eve' ? '#E9E1F6' : '#FFFFFF', dc = sky === 'night' ? '#2E6FA8' : '#2F7FC1';
      v += `<rect x="${ix}" y="${base - ih * .34}" width="${iw * .32}" height="${ih * .34}" fill="${hc}"/><rect x="${ix + iw * .3}" y="${base - ih * .24}" width="${iw * .3}" height="${ih * .24}" fill="${shade(hc, -6)}"/>`
        + `<rect x="${ix + iw * .58}" y="${base - ih * .4}" width="${iw * .42}" height="${ih * .4}" fill="${hc}"/><path d="M${ix + iw * .66} ${base - ih * .4} a${iw * .1} ${iw * .1} 0 0 1 ${iw * .2} 0 Z" fill="${hc}"/>`
        + `<rect x="${ix + iw * .1}" y="${base - ih * .2}" width="${iw * .07}" height="${ih * .2}" rx="3" fill="${dc}"/><rect x="${ix + iw * .7}" y="${base - ih * .28}" width="${iw * .08}" height="${ih * .12}" rx="2" fill="${dc}"/><rect x="${ix + iw * .84}" y="${base - ih * .28}" width="${iw * .08}" height="${ih * .12}" rx="2" fill="${dc}"/>`;
    }
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${frame}"/>${v}<rect x="${x + w / 2 - 3}" y="${iy}" width="6" height="${ih}" fill="${frame}"/><rect x="${ix}" y="${y + h / 2 - 3}" width="${iw}" height="6" fill="${frame}"/>`
      + `<path d="M${x - 14} ${y - 10} h30 c-6 ${h * .5} 4 ${h * .8} -8 ${h + 22} h-22 Z" fill="#C8B4EF" opacity=".9"/><path d="M${x + w + 14} ${y - 10} h-30 c6 ${h * .5} -4 ${h * .8} 8 ${h + 22} h22 Z" fill="#C8B4EF" opacity=".9"/>`;
  }
  const plant = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="-14" cy="-26" rx="9" ry="26" fill="#6CBF95" transform="rotate(-28 -14 -26)"/><ellipse cx="14" cy="-28" rx="9" ry="28" fill="#4FA97E" transform="rotate(24 14 -28)"/><ellipse cx="0" cy="-36" rx="9" ry="32" fill="#7FCFA6"/><path d="M-22 0 L22 0 L17 36 L-17 36 Z" fill="#B79CE6"/><rect x="-24" y="-4" width="48" height="8" rx="4" fill="#A386DB"/></g>`;
  const lamp = (x, y, on = true) => `${on ? `<circle cx="${x}" cy="${y + 20}" r="110" fill="url(#glow)"/>` : ''}<path d="M${x - 30} ${y + 34} L${x + 30} ${y + 34} L${x + 18} ${y} L${x - 18} ${y} Z" fill="${on ? '#F6D58E' : '#D8C9F0'}"/><rect x="${x - 2}" y="${y + 34}" width="4" height="${FLOOR - y - 40}" fill="#8E7BC4"/><ellipse cx="${x}" cy="${FLOOR - 4}" rx="20" ry="5" fill="#8E7BC4"/>`;
  const desk = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="16" rx="5" fill="#CDBDEB"/><rect x="${x}" y="${y + 12}" width="${w}" height="6" fill="#B8A6E0"/><rect x="${x + 24}" y="${y + 16}" width="12" height="${H - y}" fill="#B8A6E0"/><rect x="${x + w - 36}" y="${y + 16}" width="12" height="${H - y}" fill="#B8A6E0"/>`;
  const table = (x, y, w) => `<ellipse cx="${x + w / 2}" cy="${y}" rx="${w / 2}" ry="12" fill="#CDBDEB"/><rect x="${x + w / 2 - 5}" y="${y}" width="10" height="${FLOOR - y}" fill="#B8A6E0"/>`;
  const frame = (x, y, w, h, kind = 'art') => {
    let inner = '';
    if (kind === 'diploma') inner = `<rect x="${x + 8}" y="${y + 8}" width="${w - 16}" height="${h - 16}" fill="#FFFDF5"/><path d="M${x + 18} ${y + 22} h${w - 36} M${x + 22} ${y + 32} h${w - 44} M${x + 22} ${y + 40} h${w - 52}" stroke="#C9BBDF" stroke-width="3"/><circle cx="${x + w - 24}" cy="${y + h - 22}" r="8" fill="#E9A93C"/><path d="M${x + w - 28} ${y + h - 16} l-3 10 l7 -4 l7 4 l-3 -10" fill="#E07A8B"/>`;
    if (kind === 'couple') inner = `<rect x="${x + 7}" y="${y + 7}" width="${w - 14}" height="${h - 14}" fill="#F6E9D8"/><circle cx="${x + w * .36}" cy="${y + h * .45}" r="${w * .12}" fill="#C98F6B"/><path d="M${x + w * .22} ${y + h * .45} a${w * .14} ${w * .15} 0 0 1 ${w * .28} 0" fill="#ECE9F2"/><circle cx="${x + w * .64}" cy="${y + h * .47}" r="${w * .12}" fill="#E2B18E"/><path d="M${x + w * .48} ${y + h * .52} c0 -${h * .3} ${w * .32} -${h * .3} ${w * .32} 0 v${h * .22} h-${w * .32}z" fill="#9D7FD6" opacity=".9"/><circle cx="${x + w * .64}" cy="${y + h * .5}" r="${w * .1}" fill="#E2B18E"/><path d="M${x + w * .2} ${y + h - 12} q${w * .3} -${h * .22} ${w * .6} 0" fill="#B79CE6"/>`;
    if (kind === 'art') inner = `<rect x="${x + 7}" y="${y + 7}" width="${w - 14}" height="${h - 14}" fill="#F3EEFB"/><circle cx="${x + w * .38}" cy="${y + h * .45}" r="${h * .2}" fill="#BBA5E6"/><path d="M${x + 10} ${y + h - 10} L${x + w * .5} ${y + h * .4} L${x + w - 10} ${y + h - 10} Z" fill="#9C7FD6" opacity=".8"/>`;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#B38E6B"/>${inner}`;
  };
  const shelf = (x, y, w = 150) => {
    const cols = ['#9C7FD6', '#E58FA6', '#5FB88E', '#6A8FD8', '#E9A93C', '#7E57C2', '#BBA5E6'];
    let b = '', bx = x + 8;
    for (let i = 0; bx < x + w - 40; i++) { const bw = 10 + (i * 7) % 8, bh = 30 + (i * 13) % 16; b += `<rect x="${bx}" y="${y - bh}" width="${bw}" height="${bh}" rx="2" fill="${cols[i % cols.length]}"/>`; bx += bw + 3; }
    return `${b}${plant(x + w - 20, y - 36, .45)}<rect x="${x}" y="${y}" width="${w}" height="8" rx="3" fill="#B8A6E0"/>`;
  };
  const mug = (x, y, steam = true) => `<path d="M${x} ${y} h24 v22 a8 8 0 0 1 -8 8 h-8 a8 8 0 0 1 -8 -8 z" fill="#fff" stroke="#BBA5E6" stroke-width="2"/><path d="M${x + 24} ${y + 6} a7 7 0 0 1 0 13" stroke="#BBA5E6" stroke-width="3" fill="none"/>${steam ? `<path d="M${x + 7} ${y - 6} q-5 -8 0 -15 M${x + 16} ${y - 6} q5 -8 0 -15" stroke="#BBA5E6" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".8"/>` : ''}`;
  const clock = (x, y, r, hh, mm, night) => { const a = (v, m) => (v / m) * Math.PI * 2 - Math.PI / 2; return `<circle cx="${x}" cy="${y}" r="${r}" fill="${night ? '#3B3170' : '#fff'}" stroke="#9C7FD6" stroke-width="3"/><path d="M${x} ${y} L${x + Math.cos(a(hh % 12 + mm / 60, 12)) * r * .5} ${y + Math.sin(a(hh % 12 + mm / 60, 12)) * r * .5} M${x} ${y} L${x + Math.cos(a(mm, 60)) * r * .75} ${y + Math.sin(a(mm, 60)) * r * .75}" stroke="${night ? '#FFF3C9' : INK}" stroke-width="3" stroke-linecap="round"/>`; };
  const confetti = (x, y, w, h, n = 26) => { const cols = ['#7E57C2', '#E9A93C', '#E07A8B', '#3FA796', '#6A8FD8', '#BBA5E6']; let s = ''; for (let i = 0; i < n; i++) { const px = x + ((i * 97) % w), py = y + ((i * 53) % h), r = (i * 37) % 180; s += i % 3 ? `<rect x="${px}" y="${py}" width="9" height="5" rx="1.5" fill="${cols[i % cols.length]}" transform="rotate(${r} ${px} ${py})"/>` : `<circle cx="${px}" cy="${py}" r="3.5" fill="${cols[i % cols.length]}"/>`; } return s; };
  const sparkle = (x, y, s = 1, c = '#E9A93C') => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -12 C 2 -3 3 -2 12 0 C 3 2 2 3 0 12 C -2 3 -3 2 -12 0 C -3 -2 -2 -3 0 -12 Z" fill="${c}"/>`;
  const jasmine = (x, y, s = 1) => { let f = ''; [[10, 20], [40, 6], [64, 30], [24, 52], [80, 60], [50, 78]].forEach(([fx, fy]) => { f += [0, 72, 144, 216, 288].map((r) => `<ellipse cx="${fx}" cy="${fy - 5}" rx="3" ry="6" fill="#fff" transform="rotate(${r} ${fx} ${fy})"/>`).join('') + `<circle cx="${fx}" cy="${fy}" r="2.2" fill="#F2C94C"/>`; }); return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0 C 30 10 40 40 70 50 S 90 90 60 110 M30 14 C 20 40 30 60 20 90" stroke="#5FA97E" stroke-width="3.5" fill="none"/>${[[18, 10], [52, 40], [72, 76], [26, 64], [44, 96]].map(([lx, ly], i) => `<ellipse cx="${lx}" cy="${ly}" rx="5" ry="10" fill="#6CBF95" transform="rotate(${i * 50} ${lx} ${ly})"/>`).join('')}${f}</g>`; };
  const papers = (x, y) => `<rect x="${x}" y="${y}" width="70" height="12" rx="2" fill="#fff" transform="rotate(-6 ${x} ${y})" stroke="#DDD3F1"/><rect x="${x + 6}" y="${y - 6}" width="70" height="12" rx="2" fill="#FAF7FE" stroke="#DDD3F1"/>`;
  const books = (x, y) => `<rect x="${x}" y="${y - 12}" width="70" height="12" rx="3" fill="#E58FA6"/><rect x="${x + 6}" y="${y - 24}" width="62" height="12" rx="3" fill="#6A8FD8"/><rect x="${x + 2}" y="${y - 35}" width="58" height="11" rx="3" fill="#E9A93C"/>`;
  const armchair = (x, y, w = 260, c = '#A08AD8') => ({
    back: `<rect x="${x}" y="${y}" width="${w}" height="${FLOOR - y + 20}" rx="44" fill="${c}"/><rect x="${x + 18}" y="${y + 18}" width="${w - 36}" height="${FLOOR - y}" rx="34" fill="${shade(c, 10)}"/>`,
    front: `<rect x="${x - 10}" y="${y + 120}" width="56" height="${FLOOR - y - 100}" rx="24" fill="${shade(c, -8)}"/><rect x="${x + w - 46}" y="${y + 120}" width="56" height="${FLOOR - y - 100}" rx="24" fill="${shade(c, -8)}"/>`,
  });
  const bed = (x, y, w) => ({
    back: `<rect x="${x}" y="${y}" width="${w}" height="170" rx="30" fill="#5B4B97"/><rect x="${x + 22}" y="${y + 40}" width="${w - 44}" height="70" rx="26" fill="#E9E1FA"/>`,
    front: `<path d="M${x - 20} ${y + 200} C ${x + w * .3} ${y + 170} ${x + w * .6} ${y + 210} ${x + w + 20} ${y + 180} L${x + w + 20} ${H} L${x - 20} ${H} Z" fill="#8E7BD1"/><path d="M${x - 20} ${y + 200} C ${x + w * .3} ${y + 170} ${x + w * .6} ${y + 210} ${x + w + 20} ${y + 180}" stroke="#B3A3EA" stroke-width="6" fill="none"/>`,
  });
  const qmarks = (x, y, c = '#BBA5E6') => `<text x="${x}" y="${y}" font-family="Segoe Print, cursive" font-size="30" font-weight="700" fill="${c}">?</text><text x="${x + 26}" y="${y - 22}" font-family="Segoe Print, cursive" font-size="22" font-weight="700" fill="${c}" opacity=".8">?</text>`;
  const heart = (x, y, s = 1, c = '#E07A8B') => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 6 C -10 -4 -22 4 -12 14 L0 26 L12 14 C 22 4 10 -4 0 6 Z" fill="${c}"/>`;

  // ------------------------------------------------------------------ devices with HTML screens
  const phone = (x, y, w, h, html, cls = '') => `<div class="dev phone" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><div class="scr ${cls}">${html}</div></div>`;
  const tablet = (x, y, w, h, html, cls = '') => `<div class="dev tablet" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><div class="scr ${cls}">${html}</div></div>`;
  const laptop = (x, y, w, sh, html, cls = '') => `<div class="dev laptop" style="left:${x}px;top:${y}px;width:${w}px"><div class="lid"><div class="scr ${cls}" style="height:${sh}px;border-radius:6px">${html}</div></div><div class="base"></div></div>`;
  const bubble = (x, y, text, { think = false, w = 270, tx = 46 } = {}) => `<div class="bubble ${think ? 'think' : ''}" style="left:${x}px;top:${y}px;max-width:${w}px;--tx:${tx}px">${text}</div>`;
  const ICON = {
    check: 'M5 12.5l4.5 4.5L19 7.5', bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20a2 2 0 0 0 4 0', cal: 'M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5',
    heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z', phone: 'M6 3h4l2 5-2.5 1.5a11 11 0 0 0 5 5L16 12l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', msg: 'M4 5h16v11H9l-5 4z', lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  };
  const icon = (k, c = '#fff', s = 2.2) => `<svg viewBox="0 0 24 24"><path d="${ICON[k]}" fill="none" stroke="${c}" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const toast = (x, y, w, title, text, ic = 'bell', bg = '#7E57C2') => `<div class="toast" style="left:${x}px;top:${y}px;width:${w}px"><div class="ic" style="background:${bg}">${icon(ic)}</div><div><b>${title}</b>${text}</div></div>`;

  // Flower of the Theraply cover, small: the app's logo in every screen.
  const flower = (size = 18) => `<svg viewBox="-32 -32 64 64" width="${size}" height="${size}">${['#7E57C2', '#B79CE6', '#6D4BB3', '#C6B1EE', '#9C7FD6', '#A98BE0']
    .map((c, i) => `<ellipse cx="0" cy="-14" rx="9" ry="16" fill="${c}" opacity=".9" transform="rotate(${i * 60})"/>`).join('')}<circle r="5" fill="#5B3E9E"/></svg>`;

  // ------------------------------------------------------------------ app UI pieces (HTML)
  const U = {
    ab: (t, r = '') => `<div class="ab">${flower(17)}<span>${t}</span>${r ? `<span class="r">${r}</span>` : ''}</div>`,
    ui: (...items) => `<div class="ui">${items.join('')}</div>`,
    cols: (...cols) => `<div class="ui cols">${cols.map((c) => `<div class="col">${c.join('')}</div>`).join('')}</div>`,
    h: (t) => `<div class="uh">${t}</div>`, p: (t) => `<div class="up">${t}</div>`, mini: (t) => `<div class="mini">${t}</div>`,
    in: (l, v) => `<div class="in"><span>${l}</span><b>${v}</b></div>`,
    seg: (opts, on) => `<div class="seg">${opts.map((o, i) => `<i class="${i === on ? 'on' : ''}">${o}</i>`).join('')}</div>`,
    chips: (list) => `<div class="chips">${list.map((c) => (c.endsWith('*') ? `<i class="on">${c.slice(0, -1)}</i>` : `<i>${c}</i>`)).join('')}</div>`,
    btn: (t, cls = '') => `<div class="btn ${cls}">${t}</div>`, btn2: (t) => `<div class="btn2">${t}</div>`,
    ck: (t) => `<div class="ck">${t}</div>`, tg: (t, on = true) => `<div class="tg ${on ? '' : 'off'}">${t}</div>`,
    box: (html, cls = '') => `<div class="box ${cls}">${html}</div>`, row: (...h) => `<div class="row">${h.join('')}</div>`,
    sl: (l, v, max, shown, c) => `<div class="sl"><span>${l}</span><s><i style="width:${v / max * 100}%;${c ? `--c:${c}` : ''}"></i></s><b>${shown ?? v}</b></div>`,
    prog: (p) => `<div class="prog"><i style="width:${p}%"></i></div>`,
    otp: (digits) => `<div class="otp">${digits.map((d) => `<i class="${d ? '' : 'e'}">${d || '&nbsp;'}</i>`).join('')}</div>`,
    tag: (t, cls = '') => `<span class="tag ${cls}">${t}</span>`,
    av: (o, e = 'smile') => `<div class="av">${avatar(o, e)}</div>`,
    file: (name) => `<div class="row box ok"><span style="font-weight:800;color:#23865E">✓</span><span class="grow" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${name}</span><span class="mini">PDF</span></div>`,
    slots(days, hours, on) {
      return `<div class="slots" style="grid-template-columns:28px repeat(${days.length},1fr)"><span></span>${days.map((d) => `<span class="h">${d}</span>`).join('')}${hours.map((h, r) => `<span class="t">${h}</span>${days.map((_, c) => `<i class="${on(r, c) ? 'on' : ''}"></i>`).join('')}`).join('')}</div>`;
    },
    chart(points, { h = 60, color = '#7E57C2', labels = [] } = {}) {
      const w = 200, max = Math.max(...points), min = Math.min(...points), sx = w / (points.length - 1);
      const pts = points.map((v, i) => [i * sx, h - 8 - ((v - min) / (max - min || 1)) * (h - 18)]);
      const d = pts.map((p, i) => (i ? `L${p[0].toFixed(1)} ${p[1].toFixed(1)}` : `M${p[0]} ${p[1]}`)).join(' ');
      return `<svg viewBox="-4 0 208 ${h + (labels.length ? 12 : 0)}" style="width:100%;display:block"><path d="${d} L${w} ${h} L0 ${h} Z" fill="${color}" opacity=".14"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="2.8" fill="#fff" stroke="${color}" stroke-width="2"/>`).join('')}${labels.map((l, i) => `<text x="${i * sx}" y="${h + 10}" font-size="8" fill="#6E6880" text-anchor="middle">${l}</text>`).join('')}</svg>`;
    },
    video(big, pip, label) {
      return `<div class="vid"><div class="lbl">${label}</div><div class="big"><svg viewBox="20 30 160 200">${person({ ...big.o, expr: big.e ?? 'smile' })}</svg></div><div class="pip"><svg viewBox="20 30 160 160">${person({ ...pip.o, expr: pip.e ?? 'smile' })}</svg></div><div class="bar2"><i></i><i></i><i class="r"></i></div></div>`;
    },
    msg: (t, me = false) => `<div class="msg ${me ? 'me' : ''}">${t}</div>`,
  };

  // ------------------------------------------------------------------ emotion faces and the journey curve
  function face(expr, color) {
    const d = INK, m = {
      happy: `<path d="M12 18 q3 -4 6 0 M22 18 q3 -4 6 0" stroke="${d}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M12 24 q8 10 16 0 z" fill="${d}"/>`,
      smile: `<circle cx="15" cy="17" r="2.3" fill="${d}"/><circle cx="25" cy="17" r="2.3" fill="${d}"/><path d="M13 24 q7 6 14 0" stroke="${d}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
      calm: `<path d="M12 17 q3 3 6 0 M22 17 q3 3 6 0" stroke="${d}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M14 25 q6 4 12 0" stroke="${d}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
      neutral: `<circle cx="15" cy="17" r="2.3" fill="${d}"/><circle cx="25" cy="17" r="2.3" fill="${d}"/><path d="M14 26 h12" stroke="${d}" stroke-width="2.2" stroke-linecap="round"/>`,
      focused: `<circle cx="15" cy="18" r="2.3" fill="${d}"/><circle cx="25" cy="18" r="2.3" fill="${d}"/><path d="M11 13 l7 1 M29 13 l-7 1 M15 26 h10" stroke="${d}" stroke-width="2" stroke-linecap="round"/>`,
      worried: `<circle cx="15" cy="18" r="2.3" fill="${d}"/><circle cx="25" cy="18" r="2.3" fill="${d}"/><path d="M11 14 l6 -3 M29 14 l-6 -3 M13 27 q3.5 -3 7 0 q3.5 3 7 0" stroke="${d}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
      sad: `<circle cx="15" cy="18" r="2.3" fill="${d}"/><circle cx="25" cy="18" r="2.3" fill="${d}"/><path d="M11 14 l6 -2 M29 14 l-6 -2 M14 28 q6 -6 12 0" stroke="${d}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
      tearful: `<circle cx="15" cy="17" r="2.3" fill="${d}"/><circle cx="25" cy="17" r="2.3" fill="${d}"/><path d="M14 25 q6 4 12 0" stroke="${d}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M13 21 q2 4 0 6 q-2 -2 0 -6z" fill="#6FB2E8"/>`,
      surprised: `<circle cx="15" cy="16" r="2.4" fill="${d}"/><circle cx="25" cy="16" r="2.4" fill="${d}"/><ellipse cx="20" cy="26" rx="3.6" ry="4.2" fill="${d}"/>`,
    }[expr];
    return `<circle cx="20" cy="20" r="18" fill="${shade(color, 62)}" stroke="${color}" stroke-width="2.5"/>${m}`;
  }
  const faceSvg = (expr, color) => `<svg viewBox="0 0 40 40">${face(expr, color)}</svg>`;

  function curve(panels) {
    const w = 900, h = 560, x0 = 60, x1 = w - 60, yOf = (v) => 430 - (v - 1) / 4 * 350;
    const pts = panels.map((p, i) => [x0 + i * (x1 - x0) / (panels.length - 1), yOf(p.mood.score)]);
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2, t = .18;
      d += ` C${p1[0] + (p2[0] - p0[0]) * t} ${p1[1] + (p2[1] - p0[1]) * t} ${p2[0] - (p3[0] - p1[0]) * t} ${p2[1] - (p3[1] - p1[1]) * t} ${p2[0]} ${p2[1]}`;
    }
    const grid = [[5, 'Très bien'], [3, 'Mitigé'], [1, 'Très mal']].map(([v, l]) => `<path d="M${x0 - 30} ${yOf(v)} H${x1 + 30}" stroke="#E6DEF5" stroke-dasharray="4 7"/><text x="${x0 - 34}" y="${yOf(v) + 4}" text-anchor="end" font-size="15" fill="#9A93AC">${l}</text>`).join('');
    return `<svg viewBox="-40 0 ${w + 40} ${h}"><defs><linearGradient id="cv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9C7FD6" stop-opacity=".35"/><stop offset="1" stop-color="#9C7FD6" stop-opacity="0"/></linearGradient></defs>${grid}
      <path d="${d} L${x1} 452 L${x0} 452 Z" fill="url(#cv)"/><path d="${d}" fill="none" stroke="#7E57C2" stroke-width="5" stroke-linecap="round"/>
      ${pts.map((p, i) => `<g transform="translate(${p[0] - 30} ${p[1] - 30}) scale(1.5)">${face(panels[i].mood.face, panels[i].mood.color)}</g>
        <circle cx="${p[0]}" cy="484" r="15" fill="#F3EEFB"/><text x="${p[0]}" y="490" text-anchor="middle" font-size="16" font-weight="800" fill="#5B3E9E">${i + 1}</text>
        <text x="${p[0]}" y="522" text-anchor="middle" font-size="18" font-weight="700" fill="${shade(panels[i].mood.color, -25)}">${panels[i].mood.label}</text>`).join('')}</svg>`;
  }

  // ------------------------------------------------------------------ the page
  function renderBoard(B, all) {
    const P = B.persona;
    const nav = all.map((b) => `<a href="${b.file}" class="${b.file === B.file ? 'on' : ''}"><b>${b.no}</b>${b.short}</a>`).join('');
    const panels = B.panels.map((p, i) => `<article class="card panel">
      <div class="scene ${p.night ? 'night' : ''}"><svg class="bg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${p.svg}</svg>${p.html ?? ''}
        ${p.front ? `<svg class="bg" style="z-index:4;pointer-events:none" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${p.front}</svg>` : ''}
        <div class="feat">${p.feature}</div>${p.bubble ? bubble(...p.bubble) : ''}</div>
      <div class="pbody"><div class="pt"><span class="num">${i + 1}</span><h4>${p.title}</h4></div><p class="txt">${p.text}</p>
        <div class="mood"><span class="lab">Ressenti</span><span class="chip" style="--c:${p.mood.color}">${faceSvg(p.mood.face, p.mood.color)}${p.mood.label}</span></div></div>
    </article>`).join('');
    document.body.innerHTML = `<div class="page">
      <header class="top"><a class="brand" href="index.html">${flower(46)}<span>Theraply<small>Storyboards</small></span></a><nav class="boards">${nav}</nav></header>
      <div class="kicker">${B.kicker}</div><h1>${B.title}</h1><p class="sub">${B.subtitle}</p>
      <section class="intro">
        <div class="card persona"><div class="avatar">${avatar(P.look, P.expr ?? 'smile')}</div>
          <div class="who"><h2>${P.name}</h2><div class="meta">${P.age} ans · ${P.place}</div><span class="role">${P.role}</span></div>
          <div class="facts"><div class="sit">${P.situation}</div>
            <div><div class="lab">Ce qu'${P.she ? 'elle' : 'il'} cherche</div><ul class="goals">${P.goals.map((g) => `<li>${g}</li>`).join('')}</ul></div>
            <div><div class="lab">Ce qui l'inquiète</div><ul class="fears">${P.fears.map((g) => `<li>${g}</li>`).join('')}</ul></div>
            <div class="tech"><span class="lab" style="margin:0">À l'aise avec le numérique</span>${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= P.tech ? 'on' : ''}"></i>`).join('')}</div></div>
          <div class="pq">« ${P.quote} »</div></div>
        <div class="card journey"><h3>Le parcours, en ressentis</h3><p>${B.journey}</p><div class="curve">${curve(B.panels)}</div></div>
      </section>
      <section class="panels">${panels}</section>
      <section class="card feedback">
        <div><h3>Ce qu'${P.she ? 'elle' : 'il'} en dit</h3><div class="quotes">${B.feedback.quotes.map((q) => `<div>${q}</div>`).join('')}</div></div>
        <div><h3>Ce que Theraply lui apporte</h3><ul class="gives">${B.feedback.gives.map((g) => `<li>${g}</li>`).join('')}</ul>
          <div class="feats">${B.panels.map((p) => `<span>${p.feature}</span>`).join('')}</div></div>
      </section>
      <footer class="foot"><span>Personas, noms et données fictifs · parcours idéal, tel que l'application est conçue.</span><a href="index.html">← Tous les storyboards</a></footer>
    </div>`;
  }

  window.D = { bubble, shade, person, avatar, arm, minidev, zoom, room, win, plant, lamp, desk, table, frame, shelf, mug, clock, confetti, sparkle, jasmine, papers, books, armchair, bed, qmarks, heart,
    phone, tablet, laptop, toast, icon, flower, faceSvg, curve, renderBoard, W, H, FLOOR };
  window.U = U;
})();
