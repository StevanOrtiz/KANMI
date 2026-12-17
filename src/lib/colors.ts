export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const byte = (n: number) => Math.min(255, Math.max(0, Math.round(n)));
const hex2 = (n: number) => byte(n).toString(16).padStart(2, "0");
const trim = (n: number) => String(Number(n.toFixed(3)));

/** Reads a hex code, `rgb(...)`, `Color3.fromRGB(...)`, `Color3.new(...)` or `Color3.fromHex(...)`. */
export function parseColor(text: string): Rgb | null {
  const input = text.trim();
  const hex = (digits: string): Rgb | null => {
    const full = digits.length === 3 ? [...digits].map((c) => c + c).join("") : digits;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    const n = parseInt(full, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  const call = /^(?:Color3\.(fromRGB|new|fromHex)|rgb)\s*\(\s*(.*?)\s*\)$/i.exec(input);
  if (call) {
    const kind = (call[1] ?? "rgb").toLowerCase();
    const args = call[2];
    if (kind === "fromhex") return hex(args.replace(/^["'#]+|["']+$/g, ""));
    const numbers = args.split(/\s*,\s*/).map(Number);
    if (numbers.length !== 3 || numbers.some((n) => !Number.isFinite(n))) return null;
    const scale = kind === "new" ? 255 : 1;
    return {
      r: byte(numbers[0] * scale),
      g: byte(numbers[1] * scale),
      b: byte(numbers[2] * scale),
    };
  }
  return hex(input.replace(/^#/, ""));
}

export function toHsv({ r, g, b }: Rgb): [number, number, number] {
  const [rr, gg, bb] = [r, g, b].map((v) => v / 255);
  const max = Math.max(rr, gg, bb);
  const delta = max - Math.min(rr, gg, bb);
  let h = 0;
  if (delta) {
    if (max === rr) h = ((gg - bb) / delta) % 6;
    else if (max === gg) h = (bb - rr) / delta + 2;
    else h = (rr - gg) / delta + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h / 360, max ? delta / max : 0, max];
}

export function formats(color: Rgb): { label: string; value: string }[] {
  const { r, g, b } = { r: byte(color.r), g: byte(color.g), b: byte(color.b) };
  const [h, s, v] = toHsv(color);
  const hex = `#${hex2(r)}${hex2(g)}${hex2(b)}`.toUpperCase();
  return [
    { label: "Hex", value: hex },
    { label: "RGB", value: `rgb(${r}, ${g}, ${b})` },
    { label: "Color3.fromRGB", value: `Color3.fromRGB(${r}, ${g}, ${b})` },
    {
      label: "Color3.new",
      value: `Color3.new(${trim(r / 255)}, ${trim(g / 255)}, ${trim(b / 255)})`,
    },
    { label: "Color3.fromHSV", value: `Color3.fromHSV(${trim(h)}, ${trim(s)}, ${trim(v)})` },
    { label: "Color3.fromHex", value: `Color3.fromHex("${hex}")` },
  ];
}

export const toHex = (color: Rgb) => formats(color)[0].value;

/** Dominant colors of an image by median cut, most common first. */
export function paletteFromPixels(data: ArrayLike<number>, count = 6, sample = 20000): Rgb[] {
  const pixels: Rgb[] = [];
  const step = Math.max(1, Math.floor(data.length / 4 / sample));
  for (let i = 0; i < data.length; i += 4 * step) {
    if (data[i + 3] >= 128) pixels.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
  }
  if (pixels.length === 0) return [];
  let boxes: Rgb[][] = [pixels];
  while (boxes.length < count) {
    // Split the box with the widest color range at its median.
    const ranges = boxes.map((box) => {
      const span = (key: keyof Rgb) => {
        const values = box.map((p) => p[key]);
        return Math.max(...values) - Math.min(...values);
      };
      const channels = (["r", "g", "b"] as const).map((k) => [k, span(k)] as const);
      return channels.reduce((a, b) => (b[1] > a[1] ? b : a));
    });
    let widest = 0;
    ranges.forEach((range, i) => {
      if (range[1] > ranges[widest][1] && boxes[i].length > 1) widest = i;
    });
    if (ranges[widest][1] === 0 || boxes[widest].length < 2) break;
    const key = ranges[widest][0];
    const sorted = [...boxes[widest]].sort((a, b) => a[key] - b[key]);
    const middle = sorted.length >> 1;
    boxes = [
      ...boxes.filter((_, i) => i !== widest),
      sorted.slice(0, middle),
      sorted.slice(middle),
    ];
  }
  return boxes
    .sort((a, b) => b.length - a.length)
    .map((box) => ({
      r: byte(box.reduce((s, p) => s + p.r, 0) / box.length),
      g: byte(box.reduce((s, p) => s + p.g, 0) / box.length),
      b: byte(box.reduce((s, p) => s + p.b, 0) / box.length),
    }));
}
