import * as THREE from "three";

export const COLORS = {
  red: "#ff4655",
  navy: "#0f1923",
  ink: "#0b1118",
  bone: "#ece8e1",
  teal: "#3cf2c4",
  gold: "#f5c451",
};

/** "#rrggbb" → "rgba(r,g,b,a)" for canvas gradients. */
export function withAlpha(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

interface LabelOpts {
  width?: number;
  height?: number;
  title: string;
  subtitle?: string;
  kicker?: string;
  accent?: string;
  background?: string;
  align?: "left" | "center";
}

/** Canvas-drawn sign texture. Uses the page's web fonts, so build it after document.fonts has loaded. */
export function labelTexture({
  width = 1024,
  height = 256,
  title,
  subtitle,
  kicker,
  accent = COLORS.red,
  background = "rgba(15,25,35,0.92)",
  align = "left",
}: LabelOpts) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d")!;

  g.fillStyle = background;
  g.fillRect(0, 0, width, height);

  // Angled accent block, the recurring tactical-shooter UI motif.
  g.fillStyle = accent;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(height * 0.12, 0);
  g.lineTo(height * 0.12, height);
  g.lineTo(0, height);
  g.fill();
  g.globalAlpha = 0.18;
  g.beginPath();
  g.moveTo(width * 0.78, 0);
  g.lineTo(width, 0);
  g.lineTo(width, height);
  g.lineTo(width * 0.7, height);
  g.fill();
  g.globalAlpha = 1;

  g.strokeStyle = "rgba(236,232,225,0.25)";
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, width - 3, height - 3);

  const x = align === "center" ? width / 2 : height * 0.26;
  g.textAlign = align;
  g.textBaseline = "alphabetic";

  let y = height * 0.62;
  if (kicker) {
    g.fillStyle = accent;
    g.font = `600 ${Math.round(height * 0.13)}px Rajdhani, sans-serif`;
    g.fillText(kicker.toUpperCase().split("").join(String.fromCharCode(8202)), x, height * 0.27);
    y = height * 0.7;
  }

  g.fillStyle = COLORS.bone;
  g.font = `${Math.round(height * (subtitle ? 0.42 : 0.55))}px "Bebas Neue", Impact, sans-serif`;
  g.fillText(title.toUpperCase(), x, subtitle ? y - height * 0.05 : y + height * 0.06);

  if (subtitle) {
    g.fillStyle = "rgba(236,232,225,0.6)";
    g.font = `500 ${Math.round(height * 0.12)}px Rajdhani, sans-serif`;
    g.fillText(subtitle, x, height * 0.86);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function floorTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1a242e";
  g.fillRect(0, 0, size, size);
  // Subtle concrete speckle.
  for (let i = 0; i < 2200; i++) {
    const v = 20 + Math.random() * 30;
    g.fillStyle = `rgba(${v},${v + 8},${v + 16},${Math.random() * 0.35})`;
    g.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  g.strokeStyle = "rgba(236,232,225,0.09)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, size, size);
  g.strokeStyle = "rgba(236,232,225,0.04)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(size / 2, 0);
  g.lineTo(size / 2, size);
  g.moveTo(0, size / 2);
  g.lineTo(size, size / 2);
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.anisotropy = 8;
  return tex;
}

export function wallTexture() {
  const w = 512;
  const h = 512;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c9c4bb";
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1600; i++) {
    const v = 170 + Math.random() * 50;
    g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`;
    g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
  }
  // Panel seams.
  g.strokeStyle = "rgba(60,60,60,0.35)";
  g.lineWidth = 4;
  g.strokeRect(0, 0, w, h);
  g.beginPath();
  g.moveTo(0, h * 0.62);
  g.lineTo(w, h * 0.62);
  g.stroke();
  // Lower band, darker like the range walls.
  g.fillStyle = "rgba(15,25,35,0.85)";
  g.fillRect(0, h * 0.62, w, h * 0.38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function radialTexture(color: string) {
  const s = 128;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Wall screen with a heading and a row of big numbers. */
export function statBoardTexture({
  title,
  kicker,
  accent,
  stats,
  footer,
}: {
  title: string;
  kicker: string;
  accent: string;
  stats: { value: string; label: string }[];
  footer?: string;
}) {
  const width = 1280;
  const height = 560;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(15,25,35,0.94)";
  g.fillRect(0, 0, width, height);
  g.fillStyle = accent;
  g.fillRect(0, 0, 18, height);
  g.globalAlpha = 0.12;
  g.beginPath();
  g.moveTo(width * 0.8, 0);
  g.lineTo(width, 0);
  g.lineTo(width, height);
  g.lineTo(width * 0.66, height);
  g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = "rgba(236,232,225,0.25)";
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, width - 3, height - 3);

  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.fillStyle = accent;
  g.font = "700 34px Rajdhani, sans-serif";
  g.fillText(kicker.toUpperCase().split("").join(String.fromCharCode(8202)), 64, 82);
  g.fillStyle = COLORS.bone;
  g.font = '120px "Bebas Neue", Impact, sans-serif';
  g.fillText(title.toUpperCase(), 62, 196);

  const colW = (width - 128) / stats.length;
  stats.forEach((s, i) => {
    const x = 64 + i * colW;
    g.fillStyle = "rgba(236,232,225,0.12)";
    g.fillRect(x, 250, colW - 24, 4);
    g.fillStyle = COLORS.bone;
    g.font = '104px "Bebas Neue", Impact, sans-serif';
    g.fillText(s.value, x, 370);
    g.fillStyle = "rgba(236,232,225,0.6)";
    g.font = "700 28px Rajdhani, sans-serif";
    g.fillText(s.label.toUpperCase(), x, 414);
  });

  if (footer) {
    g.fillStyle = "rgba(236,232,225,0.55)";
    g.font = "600 30px Rajdhani, sans-serif";
    g.fillText(footer, 64, 500);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// --- procedural surface detail (normal + roughness maps), generated once behind the loading screen

/** Tileable value noise in [0,1]: `cells` lattice points per side, smoothstep-interpolated. */
function valueNoise(size: number, cells: number, rand: () => number) {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    const r0 = (y0 % cells) * cells;
    const r1 = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const c0 = x0 % cells;
      const c1 = (x0 + 1) % cells;
      const a = lattice[r0 + c0] + (lattice[r0 + c1] - lattice[r0 + c0]) * sx;
      const b = lattice[r1 + c0] + (lattice[r1 + c1] - lattice[r1 + c0]) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}

/** Fractal noise: octaves of value noise, each twice as fine and half as strong. */
function fbm(size: number, baseCells: number, octaves: number, seed: number) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise(size, baseCells << o, rand);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function dataTexture(size: number, fill: (data: Uint8ClampedArray) => void, srgb: boolean) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const img = g.createImageData(size, size);
  fill(img.data);
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Tangent-space normal map from a wrapped height field (Sobel). */
function normalFromHeight(h: Float32Array, size: number, strength: number) {
  return dataTexture(
    size,
    (d) => {
      const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
          const dy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
          let nx = -dx * strength;
          let ny = dy * strength;
          let nz = 1;
          const len = Math.hypot(nx, ny, nz);
          nx /= len;
          ny /= len;
          nz /= len;
          const i = (y * size + x) * 4;
          d[i] = (nx * 0.5 + 0.5) * 255;
          d[i + 1] = (ny * 0.5 + 0.5) * 255;
          d[i + 2] = (nz * 0.5 + 0.5) * 255;
          d[i + 3] = 255;
        }
      }
    },
    false,
  );
}

/** Roughness lives in the green channel for three.js. */
function roughnessFrom(values: Float32Array, size: number) {
  return dataTexture(
    size,
    (d) => {
      for (let i = 0; i < values.length; i++) {
        const v = Math.max(0, Math.min(1, values[i])) * 255;
        d[i * 4] = v;
        d[i * 4 + 1] = v;
        d[i * 4 + 2] = v;
        d[i * 4 + 3] = 255;
      }
    },
    false,
  );
}

/** Carves a groove of `width` px along every tile edge and the half lines, like poured slab joints. */
function carveGrid(h: Float32Array, size: number, lines: number[], width: number, depth: number) {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let d = Infinity;
      for (const l of lines) d = Math.min(d, Math.abs(x - l), Math.abs(y - l), Math.abs(size - x - l), Math.abs(size - y - l));
      if (d < width) h[y * size + x] -= depth * (1 - d / width);
    }
  }
}

/** Polished concrete: colour with soft blotches, a fine normal map with slab joints, patchy gloss. */
export function concreteMaps() {
  const size = 512;
  const height = fbm(size, 8, 5, 11);
  carveGrid(height, size, [0, size / 2], 3, 0.35);
  const blotch = fbm(size, 4, 3, 29);
  const gloss = fbm(size, 6, 4, 47);

  const map = floorTexture();
  const g = (map.image as HTMLCanvasElement).getContext("2d")!;
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < blotch.length; i++) {
    const k = 0.86 + blotch[i] * 0.28;
    img.data[i * 4] *= k;
    img.data[i * 4 + 1] *= k;
    img.data[i * 4 + 2] *= k;
  }
  g.putImageData(img, 0, 0);
  map.needsUpdate = true;

  const rough = new Float32Array(size * size);
  for (let i = 0; i < rough.length; i++) rough[i] = 0.5 + gloss[i] * 0.38;
  const normalMap = normalFromHeight(height, size, 2.2);
  const roughnessMap = roughnessFrom(rough, size);
  normalMap.repeat.copy(map.repeat);
  roughnessMap.repeat.copy(map.repeat);
  return { map, normalMap, roughnessMap };
}

/** Wall panels: seams and a mid rail in the normal map, satin lower band, grime in the roughness. */
export function panelMaps() {
  const size = 512;
  const height = fbm(size, 16, 3, 71);
  for (let i = 0; i < height.length; i++) height[i] *= 0.25;
  carveGrid(height, size, [0], 4, 0.6);
  const rail = Math.round(size * 0.62);
  for (let y = rail - 4; y <= rail + 4; y++) for (let x = 0; x < size; x++) height[y * size + x] -= 0.5 * (1 - Math.abs(y - rail) / 5);

  const grime = fbm(size, 8, 4, 83);
  const rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const lower = y > rail;
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      rough[i] = (lower ? 0.5 : 0.78) + grime[i] * 0.2;
    }
  }
  return { normalMap: normalFromHeight(height, size, 1.6), roughnessMap: roughnessFrom(rough, size) };
}

let shadowTex: THREE.Texture | null = null;

/** Soft dark disc shared by every contact shadow. */
export function contactShadowTexture() {
  if (!shadowTex) {
    const s = 64;
    const c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(0.45, "rgba(0,0,0,0.55)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    shadowTex = new THREE.CanvasTexture(c);
  }
  return shadowTex;
}

/** Muzzle-flash starbursts: a hot core with uneven spikes, so consecutive shots never look identical. */
export function flashTextures(count = 4) {
  const out: THREE.CanvasTexture[] = [];
  for (let k = 0; k < count; k++) {
    const s = 128;
    const c = document.createElement("canvas");
    c.width = c.height = s;
    const g = c.getContext("2d")!;
    g.translate(s / 2, s / 2);
    g.globalCompositeOperation = "lighter";
    const spikes = 5 + k;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2 + Math.random() * 0.5;
      const len = s * (0.28 + Math.random() * 0.22);
      const w = s * (0.035 + Math.random() * 0.03);
      const grad = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
      grad.addColorStop(0, "rgba(255,230,170,0.95)");
      grad.addColorStop(1, "rgba(255,140,40,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(Math.cos(a + Math.PI / 2) * w, Math.sin(a + Math.PI / 2) * w);
      g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      g.lineTo(Math.cos(a - Math.PI / 2) * w, Math.sin(a - Math.PI / 2) * w);
      g.fill();
    }
    const core = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.22);
    core.addColorStop(0, "rgba(255,255,240,1)");
    core.addColorStop(0.4, "rgba(255,200,110,0.8)");
    core.addColorStop(1, "rgba(255,120,30,0)");
    g.fillStyle = core;
    g.fillRect(-s / 2, -s / 2, s, s);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    out.push(tex);
  }
  return out;
}
