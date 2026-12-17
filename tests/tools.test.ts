import { describe, expect, it } from "vitest";
import { formats, paletteFromPixels, parseColor } from "@/lib/colors";
import { DEFAULT_OPTIONS, renamePlan } from "@/lib/renamePlan";
import { priceForUsd, robuxEarned, robuxToUsd, usdToRobux } from "@/lib/robux";

describe("robux", () => {
  it("keeps 70% and rounds down what you earn", () => {
    expect(robuxEarned(100)).toBe(70);
    expect(robuxEarned(99)).toBe(69);
    expect(robuxEarned(-5)).toBe(0);
  });

  it("converts both ways with the cash-out rate", () => {
    expect(robuxToUsd(1000, 0.0035)).toBeCloseTo(3.5);
    expect(usdToRobux(3.5, 0.0035)).toBe(1000);
    expect(usdToRobux(10, 0)).toBe(0);
  });

  it("prices an item so you still net the target after the cut", () => {
    const price = priceForUsd(35, 0.0035);
    expect(price).toBe(14286);
    expect(robuxToUsd(robuxEarned(price), 0.0035)).toBeGreaterThanOrEqual(34.99);
  });
});

describe("colors", () => {
  it("reads hex, rgb and Roblox forms", () => {
    const orange = { r: 255, g: 128, b: 0 };
    expect(parseColor("#ff8000")).toEqual(orange);
    expect(parseColor("FF8000")).toEqual(orange);
    expect(parseColor("#f80")).toEqual({ r: 255, g: 136, b: 0 });
    expect(parseColor("rgb(255, 128, 0)")).toEqual(orange);
    expect(parseColor("Color3.fromRGB(255,128,0)")).toEqual(orange);
    expect(parseColor("Color3.new(1, 0.5, 0)")).toEqual(orange);
    expect(parseColor('Color3.fromHex("#FF8000")')).toEqual(orange);
    expect(parseColor("nada")).toBeNull();
    expect(parseColor("rgb(1,2)")).toBeNull();
  });

  it("writes every format", () => {
    const f = Object.fromEntries(formats({ r: 255, g: 128, b: 0 }).map((x) => [x.label, x.value]));
    expect(f.Hex).toBe("#FF8000");
    expect(f["Color3.fromRGB"]).toBe("Color3.fromRGB(255, 128, 0)");
    expect(f["Color3.new"]).toBe("Color3.new(1, 0.502, 0)");
    expect(f["Color3.fromHSV"]).toBe("Color3.fromHSV(0.084, 1, 1)");
  });

  it("finds the dominant colors of an image", () => {
    const pixels: number[] = [];
    const add = (r: number, g: number, b: number, times: number) => {
      for (let i = 0; i < times; i++) pixels.push(r, g, b, 255);
    };
    add(255, 0, 0, 60);
    add(0, 0, 255, 30);
    add(0, 255, 0, 10);
    pixels.push(9, 9, 9, 0); // transparent, ignored
    const palette = paletteFromPixels(pixels, 3);
    expect(palette).toHaveLength(3);
    expect(palette[0]).toEqual({ r: 255, g: 0, b: 0 });
    expect(paletteFromPixels([], 3)).toEqual([]);
  });
});

describe("rename plan", () => {
  const plan = (files: string[], options = {}) =>
    renamePlan(files, { ...DEFAULT_OPTIONS, ...options });

  it("restyles names and keeps extensions", () => {
    const rows = plan(["hoja de fuego.png", "EspadaLarga.fbx"], { style: "pascal_snake" });
    expect(rows.map((r) => r.to)).toEqual(["Hoja_De_Fuego.png", "Espada_Larga.fbx"]);
    expect(plan(["Hoja Fuego.png"], { style: "snake" })[0].to).toBe("hoja_fuego.png");
    expect(plan(["Hoja Fuego.png"], { style: "kebab" })[0].to).toBe("hoja-fuego.png");
    expect(plan(["hoja fuego.png"], { style: "pascal" })[0].to).toBe("HojaFuego.png");
  });

  it("replaces text, adds prefix, suffix and numbers, and strips accents", () => {
    const rows = plan(["Cañón_v1.png", "Cañón_v2.png"], {
      find: "_v",
      replace: "-",
      prefix: "Arma_",
      numbering: true,
    });
    expect(rows.map((r) => r.to)).toEqual(["Arma_Canon-1_1.png", "Arma_Canon-2_2.png"]);
    expect(plan(["a.png"], { suffix: "_v2" })[0].to).toBe("a_v2.png");
  });

  it("flags names that collide, are empty or have forbidden characters", () => {
    const same = plan(["a.png", "A.png"], { style: "snake" });
    expect(same.every((r) => r.error)).toBe(true);
    expect(plan(["x.png"], { find: "x" })[0].error).not.toBe("");
    expect(plan(["x.png"], { replace: "?", find: "x" })[0].error).not.toBe("");
    expect(plan(["a.png"])[0]).toMatchObject({ changed: false, error: "" });
  });
});
