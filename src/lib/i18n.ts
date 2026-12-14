/** Spanish is written in the code; English comes from the dictionary. */
import { EN } from "@/lib/en";

let english = false;

export function setLanguage(locale: string) {
  english = locale.startsWith("en");
  document.documentElement.lang = english ? "en" : "es";
}

const fill = (text: string, values: unknown[]) =>
  text.replace(/\{(\d)\}/g, (match, i) => String(values[Number(i)] ?? match));

export function t(text: string, ...values: unknown[]): string {
  return fill((english && EN[text]) || text, values);
}

const patterns = Object.keys(EN)
  .filter((key) => /\{\d\}/.test(key))
  // Longest first, so the most specific message wins.
  .sort((a, b) => b.length - a.length)
  .map((key) => ({
    key,
    regex: new RegExp(
      `^${key.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "(.*?)")}$`,
      "s",
    ),
  }));

/** Translates text that arrives already composed, such as backend errors. */
export function translate(message: string): string {
  if (!english) return message;
  if (EN[message]) return EN[message];
  for (const { key, regex } of patterns) {
    const found = regex.exec(message);
    if (found) return fill(EN[key], found.slice(1).map(translate));
  }
  return message;
}
