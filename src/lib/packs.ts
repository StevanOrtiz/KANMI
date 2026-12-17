import catalog from "../../shared/packs.json";

export interface PackStep {
  es: string;
  en: string;
  h: number;
  c?: PackStep[];
}

export interface Pack {
  id: string;
  es: string;
  en: string;
  steps: PackStep[];
}

export const PACKS: Pack[] = catalog.packs;
export const PACK_PREFIX = "pack:";

export const packById = (templateId: string | null): Pack | undefined =>
  templateId?.startsWith(PACK_PREFIX)
    ? PACKS.find((p) => p.id === templateId.slice(PACK_PREFIX.length))
    : undefined;

/** Spanish text to English, for everything the packs create. */
export function packTranslations(): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (step: PackStep) => {
    out[step.es] = step.en;
    step.c?.forEach(walk);
  };
  for (const pack of PACKS) {
    out[pack.es] = pack.en;
    pack.steps.forEach(walk);
  }
  return out;
}

export function packHours(pack: Pack): number {
  return pack.steps.reduce((sum, s) => sum + s.h, 0);
}

export function packLeafCount(pack: Pack): number {
  return pack.steps.reduce((sum, s) => sum + (s.c?.length || 1), 0);
}
