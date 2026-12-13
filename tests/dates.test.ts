import { describe, expect, it } from "vitest";
import { daysUntil, parseLocalDate, toDateString } from "@/lib/dates";
import { presetRange } from "@/lib/ranges";

describe("dates in America/Bogota", () => {
  it("keeps the calendar day (UTC parsing would show the day before)", () => {
    const date = parseLocalDate("2026-12-15")!;
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 11, 15]);
    expect(toDateString(date)).toBe("2026-12-15");
  });

  it("counts whole days, even late at night", () => {
    const now = new Date(2026, 11, 13, 23, 59);
    expect(daysUntil("2026-12-13", now)).toBe(0);
    expect(daysUntil("2026-12-14", now)).toBe(1);
    expect(daysUntil("2026-12-12", now)).toBe(-1);
  });

  it("includes today in the analytics range", () => {
    expect(presetRange("quarter", new Date(2026, 0, 31, 22))).toEqual({
      from: "2025-11-01",
      to: "2026-01-31",
    });
  });
});
