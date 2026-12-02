// 12x12 pixel-art sprites, drawn as crisp SVG rects. One char per pixel; '.' is empty.

const COLORS: Record<string, string> = {
  Y: 'var(--px-yellow)',
  O: 'var(--px-orange)',
  W: 'var(--px-white)',
  G: 'var(--px-grey)',
  B: 'var(--px-blue)',
  P: 'var(--px-pink)',
  // huntaway: black-and-tan coat, lit just enough to show on a black screen
  K: 'var(--dog-coat)',
  H: 'var(--dog-shade)',
  T: 'var(--dog-tan)',
  N: 'var(--dog-nose)',
  E: 'var(--px-white)',
  C: 'var(--px-white)',
  R: 'var(--px-red)',
  L: 'var(--px-green)',
};

const SPRITES = {
  sun: [
    '.....YY.....',
    '.Y...YY...Y.',
    '..Y......Y..',
    '....YYYY....',
    '...YYYYYY...',
    'YY.YYYYOY.YY',
    'YY.YYYYOY.YY',
    '...YYOOOY...',
    '....YYYY....',
    '..Y......Y..',
    '.Y...YY...Y.',
    '.....YY.....',
  ],
  moon: [
    '....WWWW....',
    '..WWWW......',
    '.WWWW.......',
    '.WWW........',
    'WWWW........',
    'WWWW........',
    'WWWW........',
    'WWWWW.......',
    '.WWWWW....W.',
    '.WWWWWWWWWW.',
    '..WWWWWWWW..',
    '....WWWW....',
  ],
  partly: [
    '.Y..YY......',
    '..YYYYY.....',
    '.YYYYYYY....',
    'YYYYYWWW....',
    '.YYYWWWWW...',
    '..WWWWWWWW..',
    '.WWWWWWWWWW.',
    'WWWWWWWWWWWW',
    'WWWWWWWWWWWW',
    '.WWWWWWWWWW.',
    '............',
    '............',
  ],
  cloud: [
    '............',
    '............',
    '.....WWW....',
    '....WWWWW...',
    '..WWWWWWWW..',
    '.WWWWWWWWWW.',
    'WWWWWWWWWWWW',
    'WWWWWWWWWWWW',
    '.WWWWWWWWWW.',
    '............',
    '............',
    '............',
  ],
  rain: [
    '.....GGG....',
    '....GGGGG...',
    '..GGGGGGGG..',
    '.GGGGGGGGGG.',
    'GGGGGGGGGGGG',
    '.GGGGGGGGGG.',
    '............',
    '.B...B...B..',
    '.B...B...B..',
    '...B...B...B',
    '...B...B...B',
    '............',
  ],
  storm: [
    '.....GGG....',
    '....GGGGG...',
    '..GGGGGGGG..',
    '.GGGGGGGGGG.',
    'GGGGGGGGGGGG',
    '.GGGGYYGGGG.',
    '....YY......',
    '...YYYYY....',
    '.....YY.....',
    '....YY......',
    '...Y........',
    '............',
  ],
  snow: [
    '.....GGG....',
    '....GGGGG...',
    '..GGGGGGGG..',
    '.GGGGGGGGGG.',
    'GGGGGGGGGGGG',
    '.GGGGGGGGGG.',
    '............',
    '.W...W...W..',
    '............',
    '...W...W...W',
    '............',
    '.W...W...W..',
  ],
  fog: [
    '............',
    'GGGGGGGGG...',
    '............',
    '..GGGGGGGGGG',
    '............',
    'GGGGGGGGGGG.',
    '............',
    '...GGGGGGGGG',
    '............',
    'GGGGGGGG....',
    '............',
    '............',
  ],
  play: [
    '..W.........',
    '..WW........',
    '..WWW.......',
    '..WWWW......',
    '..WWWWW.....',
    '..WWWWWW....',
    '..WWWWWW....',
    '..WWWWW.....',
    '..WWWW......',
    '..WWW.......',
    '..WW........',
    '..W.........',
  ],
  pause: [
    '............',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '..WWW..WWW..',
    '............',
  ],
  next: [
    '............',
    '.W......WW..',
    '.WW.....WW..',
    '.WWW....WW..',
    '.WWWW...WW..',
    '.WWWWW..WW..',
    '.WWWWW..WW..',
    '.WWWW...WW..',
    '.WWW....WW..',
    '.WW.....WW..',
    '.W......WW..',
    '............',
  ],
  prev: [
    '............',
    '..WW......W.',
    '..WW.....WW.',
    '..WW....WWW.',
    '..WW...WWWW.',
    '..WW..WWWWW.',
    '..WW..WWWWW.',
    '..WW...WWWW.',
    '..WW....WWW.',
    '..WW.....WW.',
    '..WW......W.',
    '............',
  ],
  note: [
    '....PPPPPPPP',
    '....PPPPPPPP',
    '....P......P',
    '....P......P',
    '....P......P',
    '....P......P',
    '....P......P',
    '..PPP....PPP',
    '.PPPP...PPPP',
    '.PPPP...PPPP',
    '..PP.....PP.',
    '............',
  ],
} as const;

export type SpriteName = keyof typeof SPRITES;

const cache = new Map<string, string>();

/** Inline SVG for a sprite. Rows of the same colour are merged into one rect. */
export function sprite(name: SpriteName, cls = 'sprite'): string {
  return draw(name, SPRITES[name], cls);
}

/** Inline SVG from any grid of rows (one char per pixel, '.' empty). */
export function draw(id: string, rows: readonly string[], cls = 'sprite'): string {
  const key = id + '|' + cls;
  const hit = cache.get(key);
  if (hit) return hit;
  const w = Math.max(...rows.map((r) => r.length));
  let rects = '';
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      let w = 1;
      while (row[x + w] === c) w++;
      if (c !== '.') rects += `<rect x="${x}" y="${y}" width="${w}" height="1" style="fill:${COLORS[c]}"/>`;
      x += w;
    }
  });
  const svg = `<svg class="${cls}" viewBox="0 0 ${w} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
  cache.set(key, svg);
  return svg;
}

/** WMO weather code → sprite. */
export function weatherSprite(code: number, isDay: boolean): SpriteName {
  if (code <= 1) return isDay ? 'sun' : 'moon';
  if (code === 2) return isDay ? 'partly' : 'cloud';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'rain';
}
