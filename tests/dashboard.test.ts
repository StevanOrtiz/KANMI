import { describe, expect, it } from "vitest";
import { projectSummary } from "@/lib/projectSummary";
import { project } from "./factory";

const now = new Date(2026, 11, 13, 12);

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
