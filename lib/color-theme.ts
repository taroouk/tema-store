/* Shared colour helpers: a product page/hero is tinted by a swatch colour or, for neutral swatches, by the photo. */

const FALLBACK = "#1f2937";

export function normHex(v?: string): string {
  if (!v) return FALLBACK;
  let h = v.trim();
  if (/^#[0-9a-f]{3}$/i.test(h))
    h = "#" + [...h.slice(1)].map((c) => c + c).join("");
  return /^#[0-9a-f]{6}$/i.test(h) ? h : FALLBACK;
}
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function shade(hex: string, f: number): string {
  const c = rgb(hex).map((v) =>
    Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f),
  );
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}
export function themeOf(hexIn?: string) {
  const hex = normHex(hexIn);
  const [r, g, b] = rgb(hex);
  const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
  return {
    bg: hex,
    ink: light ? "#111111" : "#ffffff",
    acc: light ? shade(hex, -0.55) : shade(hex, 0.72),
    wm: light ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.16)",
    wmLine: light ? "rgba(0,0,0,0.28)" : "rgba(255,255,255,0.34)",
    glass: light ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.12)",
    line: light ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.3)",
  };
}

/** Neutral swatches (black/white/grey, e.g. "Default") carry no personality, so those products take their tint from the photo. */
export function isNeutral(hex: string): boolean {
  const [r, g, b] = rgb(hex);
  return Math.max(r, g, b) - Math.min(r, g, b) < 28;
}
export function pickHex(value: string | undefined, tint?: string): string {
  const hex = normHex(value);
  return isNeutral(hex) && tint ? tint : hex;
}

/** Dominant "colourful" tone of an image (saturation-weighted, lightness clamped so text stays readable). */
const tintCache = new Map<string, Promise<string | null>>();
export function sampleTint(src: string): Promise<string | null> {
  let hit = tintCache.get(src);
  if (hit) return hit;
  hit = new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 32;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 32, 32);
        const d = ctx.getImageData(0, 0, 32, 32).data;
        let R = 0,
          G = 0,
          B = 0,
          W = 0;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i] / 255,
            g = d[i + 1] / 255,
            b = d[i + 2] / 255;
          const mx = Math.max(r, g, b),
            mn = Math.min(r, g, b),
            l = (mx + mn) / 2;
          const sat = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
          const w = sat * (1 - Math.abs(2 * l - 1)) + 0.02;
          R += r * w;
          G += g * w;
          B += b * w;
          W += w;
        }
        if (!W) return resolve(null);
        // to HSL, clamp lightness, back to hex
        const r = R / W,
          g = G / W,
          b = B / W;
        const mx = Math.max(r, g, b),
          mn = Math.min(r, g, b);
        let h = 0,
          s = 0,
          l = (mx + mn) / 2;
        if (mx !== mn) {
          const dd = mx - mn;
          s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
          h =
            mx === r
              ? (g - b) / dd + (g < b ? 6 : 0)
              : mx === g
                ? (b - r) / dd + 2
                : (r - g) / dd + 4;
          h /= 6;
        }
        l = Math.min(0.4, Math.max(0.2, l));
        s = Math.max(s, 0.38);
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
          pp = 2 * l - q;
        const f = (t: number) => {
          t = (t + 1) % 1;
          return Math.round(
            255 *
              (t < 1 / 6
                ? pp + (q - pp) * 6 * t
                : t < 1 / 2
                  ? q
                  : t < 2 / 3
                    ? pp + (q - pp) * (2 / 3 - t) * 6
                    : pp),
          );
        };
        const hx = (n: number) => n.toString(16).padStart(2, "0");
        resolve(`#${hx(f(h + 1 / 3))}${hx(f(h))}${hx(f(h - 1 / 3))}`);
      } catch {
        resolve(null); // cross-origin image without CORS: keep the swatch colour
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
  tintCache.set(src, hit);
  return hit;
}

/** Colour named in the product title ("Midnight Navy Hoodie" -> navy). Beats photo sampling, which gets pulled to warm backgrounds. */
const NAMED: [RegExp, string][] = [
  [/midnight|navy/i, "#1b2a4e"],
  [/royal blue/i, "#2753b8"],
  [/petrol|teal/i, "#1f5d63"],
  [/sky|baby blue/i, "#5b8fc9"],
  [/blue/i, "#2f5fa8"],
  [/mint/i, "#4f9d83"],
  [/olive|khaki/i, "#5d6b3a"],
  [/forest|green/i, "#2f6a45"],
  [/burgundy|maroon|wine/i, "#6d1f33"],
  [/candy pink|baby pink/i, "#d86a9a"],
  [/pink|blossom|rose/i, "#cc5a85"],
  [/plum|purple|violet/i, "#5a2a6e"],
  [/lilac|lavender/i, "#8a74b8"],
  [/sand|beige|cream|oat|stone/i, "#a8896a"],
  [/brown|mocha|chocolate|coffee/i, "#6a4630"],
  [/orange|rust|terracotta/i, "#b85a2a"],
  [/yellow|mustard/i, "#c49a22"],
  [/red/i, "#a52a2a"],
  [/grey|gray|charcoal|ash/i, "#4b5058"],
  [/black/i, "#1c1c1e"],
];
export function nameTint(name: string): string | null {
  for (const [re, hex] of NAMED) if (re.test(name)) return hex;
  return null;
}
