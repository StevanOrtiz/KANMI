import { describe, expect, it } from "vitest";
import { projectSummary } from "@/lib/projectSummary";
import { todayItems } from "@/lib/today";
import { project } from "./factory";

const now = new Date(2026, 11, 13, 12);

describe("today", () => {
  it("lists deliveries within 7 days and skips finished work", () => {
    const items = todayItems(
      [
        project({ id: "soon", estimatedDeliveryDate: "2026-12-20" }),
        project({ id: "late", estimatedDeliveryDate: "2026-12-01" }),
        project({ id: "far", estimatedDeliveryDate: "2026-12-21" }),
        project({ id: "done", status: "completed", estimatedDeliveryDate: "2026-12-14" }),
      ],
      [],
      now,
    );
    expect(items.map((i) => i.project.id)).toEqual(["late", "soon"]);
  });
});

describe("project summary", () => {
  it("flags delivery and payment state", () => {
    const summary = projectSummary(
      project({ estimatedDeliveryDate: "2026-12-16", paidAmount: 100 }),
      [],
      now,
    );
    expect(summary).toMatchObject({ daysLeft: 3, deliveryTone: "warning", fullyPaid: true });
  });
});
