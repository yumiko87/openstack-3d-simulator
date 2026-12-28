import * as THREE from 'three';

export interface SpriteTextureEntry {
  texture: THREE.CanvasTexture;
  aspect: number;
}

let cachedGlowTexture: THREE.CanvasTexture | null = null;
let sharedMeasureCtx: CanvasRenderingContext2D | null = null;
const labelCache = new Map<string, SpriteTextureEntry>();

function getMeasureCtx(): CanvasRenderingContext2D {
  if (!sharedMeasureCtx) {
    sharedMeasureCtx = document.createElement('canvas').getContext('2d')!;
  }
  return sharedMeasureCtx;
}

export function getGlowTexture(): THREE.CanvasTexture {
  if (cachedGlowTexture) return cachedGlowTexture;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2
    );
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.22, 'rgba(255,255,255,0.85)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  cachedGlowTexture = texture;
  return texture;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function makeCanvasTexture(canvas: HTMLCanvasElement): SpriteTextureEntry {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { texture, aspect: canvas.width / canvas.height };
}

export function getNodeLabelTexture(opts: {
  title: string;
  badges?: string[];
  accentColor: string;
  isHybrid?: boolean;
  highlighted?: boolean;
}): SpriteTextureEntry {
  const badges = (opts.badges ?? []).slice(0, opts.isHybrid ? 3 : 2);
  const key = `node|${opts.title}|${badges.join(',')}|${opts.accentColor}|${opts.isHybrid ? 1 : 0}|${opts.highlighted ? 1 : 0}`;
  const cached = labelCache.get(key);
  if (cached) return cached;

  const scale = 1.5; // crisp texture with ~44% less GPU memory & fill bandwidth
  const fontTitle = `600 ${16 * scale}px "JetBrains Mono", ui-monospace, monospace`;
  const fontBadge = `600 ${11 * scale}px Inter, system-ui, sans-serif`;

  const measure = getMeasureCtx();
  measure.font = fontTitle;
  const titleTextW = measure.measureText(opts.title).width;
  const dotPad = opts.isHybrid ? 16 * scale : 0;
  const titlePillW = Math.ceil(titleTextW + dotPad + 24 * scale);
  const titlePillH = 30 * scale;

  measure.font = fontBadge;
  const badgeWidths = badges.map((b) => Math.ceil(measure.measureText(b).width + 12 * scale));
  const badgeGap = 5 * scale;
  const totalBadgesW =
    badges.length > 0
      ? badgeWidths.reduce((a, b) => a + b, 0) + badgeGap * (badges.length - 1)
      : 0;
  const badgeH = badges.length > 0 ? 19 * scale : 0;
  const rowGap = badges.length > 0 ? 4 * scale : 0;

  const pad = 4 * scale;
  const width = Math.max(titlePillW, totalBadgesW) + pad * 2;
  const height = titlePillH + rowGap + badgeH + pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const pillX = (width - titlePillW) / 2;
  const pillY = pad;
  drawRoundedRect(ctx, pillX, pillY, titlePillW, titlePillH, 7 * scale);
  ctx.fillStyle = opts.highlighted ? 'rgba(6, 15, 36, 0.96)' : 'rgba(5, 10, 26, 0.88)';
  ctx.fill();
  ctx.lineWidth = (opts.highlighted || opts.isHybrid ? 2 : 1.3) * scale;
  ctx.strokeStyle = opts.isHybrid
    ? 'rgba(251, 191, 36, 0.88)'
    : opts.highlighted
    ? 'rgba(103, 232, 249, 0.95)'
    : 'rgba(100, 116, 139, 0.65)';
  ctx.stroke();

  let textX = pillX + 12 * scale;
  if (opts.isHybrid) {
    ctx.beginPath();
    ctx.arc(textX + 4 * scale, pillY + titlePillH / 2, 4 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    textX += dotPad;
  }

  ctx.font = fontTitle;
  ctx.fillStyle = opts.isHybrid ? '#fef3c7' : opts.highlighted ? '#cffafe' : '#f1f5f9';
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.title, textX, pillY + titlePillH / 2 + 1);

  // Badges row
  if (badges.length > 0) {
    let bx = (width - totalBadgesW) / 2;
    const by = pillY + titlePillH + rowGap;
    ctx.font = fontBadge;
    badges.forEach((b, i) => {
      const bw = badgeWidths[i];
      drawRoundedRect(ctx, bx, by, bw, badgeH, 4 * scale);
      ctx.fillStyle = 'rgba(8, 14, 32, 0.88)';
      ctx.fill();
      ctx.lineWidth = scale;
      ctx.strokeStyle = opts.isHybrid ? 'rgba(245, 158, 11, 0.5)' : `${opts.accentColor}88`;
      ctx.stroke();
      ctx.fillStyle = opts.isHybrid ? '#fde68a' : '#e2e8f0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b, bx + bw / 2, by + badgeH / 2 + 0.5);
      ctx.textAlign = 'left';
      bx += bw + badgeGap;
    });
  }

  const entry = makeCanvasTexture(canvas);
  labelCache.set(key, entry);
  return entry;
}

export function getClusterLabelTexture(opts: {
  title: string;
  ipRange: string;
  color: string;
  highlighted?: boolean;
}): SpriteTextureEntry {
  const key = `cluster|${opts.title}|${opts.ipRange}|${opts.color}|${opts.highlighted ? 1 : 0}`;
  const cached = labelCache.get(key);
  if (cached) return cached;

  const scale = 1.5;
  const fontTitle = `700 ${17 * scale}px Inter, system-ui, sans-serif`;
  const fontIp = `500 ${12.5 * scale}px "JetBrains Mono", ui-monospace, monospace`;

  const measure = getMeasureCtx();
  measure.font = fontTitle;
  const w1 = measure.measureText(opts.title).width;
  measure.font = fontIp;
  const w2 = measure.measureText(opts.ipRange).width;

  const padX = 16 * scale;
  const padY = 8 * scale;
  const boxW = Math.ceil(Math.max(w1, w2) + padX * 2);
  const boxH = 48 * scale;

  const canvas = document.createElement('canvas');
  canvas.width = boxW + 8 * scale;
  canvas.height = boxH + 8 * scale;
  const ctx = canvas.getContext('2d')!;

  const x = 4 * scale;
  const y = 4 * scale;
  drawRoundedRect(ctx, x, y, boxW, boxH, 10 * scale);
  ctx.fillStyle = opts.highlighted ? 'rgba(6, 15, 36, 0.96)' : 'rgba(5, 10, 26, 0.88)';
  ctx.fill();
  ctx.lineWidth = (opts.highlighted ? 2.2 : 1.5) * scale;
  ctx.strokeStyle = opts.highlighted ? 'rgba(103, 232, 249, 0.92)' : `${opts.color}aa`;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontTitle;
  ctx.fillStyle = opts.highlighted ? '#e0f2fe' : opts.color;
  ctx.fillText(opts.title, x + boxW / 2, y + padY + 9 * scale);

  ctx.font = fontIp;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(opts.ipRange, x + boxW / 2, y + boxH - padY - 5 * scale);

  const entry = makeCanvasTexture(canvas);
  labelCache.set(key, entry);
  return entry;
}

export function getZoneHeaderTexture(opts: {
  label: string;
  subtitle?: string;
  color: string;
}): SpriteTextureEntry {
  const key = `zone|${opts.label}|${opts.subtitle ?? ''}|${opts.color}`;
  const cached = labelCache.get(key);
  if (cached) return cached;

  const scale = 1.5;
  const fontTitle = `700 ${15 * scale}px Inter, system-ui, sans-serif`;
  const fontSub = `500 ${11.5 * scale}px "JetBrains Mono", ui-monospace, monospace`;

  const measure = getMeasureCtx();
  measure.font = fontTitle;
  const w1 = measure.measureText(opts.label).width;
  measure.font = fontSub;
  const w2 = opts.subtitle ? measure.measureText(opts.subtitle).width : 0;

  const pillW = Math.ceil(w1 + 26 * scale);
  const pillH = 26 * scale;
  const subH = opts.subtitle ? 18 * scale : 0;
  const width = Math.max(pillW, Math.ceil(w2 + 12 * scale)) + 8 * scale;
  const height = pillH + subH + 8 * scale;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const px = (width - pillW) / 2;
  const py = 3 * scale;
  drawRoundedRect(ctx, px, py, pillW, pillH, pillH / 2);
  ctx.fillStyle = 'rgba(5, 8, 20, 0.8)';
  ctx.fill();
  ctx.lineWidth = 1.4 * scale;
  ctx.strokeStyle = `${opts.color}88`;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontTitle;
  ctx.fillStyle = opts.color;
  ctx.fillText(opts.label, width / 2, py + pillH / 2 + 0.5);

  if (opts.subtitle) {
    ctx.font = fontSub;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.92)';
    ctx.fillText(opts.subtitle, width / 2, py + pillH + subH / 2 + 2 * scale);
  }

  const entry = makeCanvasTexture(canvas);
  labelCache.set(key, entry);
  return entry;
}

export function getSimplePillTexture(text: string, borderColor = '#38bdf8'): SpriteTextureEntry {
  const key = `pill|${text}|${borderColor}`;
  const cached = labelCache.get(key);
  if (cached) return cached;

  const scale = 1.5;
  const font = `600 ${15 * scale}px "JetBrains Mono", ui-monospace, monospace`;
  const measure = getMeasureCtx();
  measure.font = font;
  const tw = measure.measureText(text).width;

  const w = Math.ceil(tw + 24 * scale);
  const h = 28 * scale;
  const canvas = document.createElement('canvas');
  canvas.width = w + 6 * scale;
  canvas.height = h + 6 * scale;
  const ctx = canvas.getContext('2d')!;

  drawRoundedRect(ctx, 3 * scale, 3 * scale, w, h, 8 * scale);
  ctx.fillStyle = 'rgba(5, 12, 30, 0.94)';
  ctx.fill();
  ctx.lineWidth = 1.8 * scale;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  ctx.font = font;
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 0.5);

  const entry = makeCanvasTexture(canvas);
  labelCache.set(key, entry);
  return entry;
}
