import { describe, expect, it } from "vitest";
import { toggled } from "@/lib/checklist";
import { nextActions } from "@/lib/next";
import { PACKS, packTranslations } from "@/lib/packs";
import { parseQuickProject, parseWhen } from "@/lib/quickAdd";
import type { ChecklistItem } from "@/lib/types";
import { project } from "./factory";

// A Sunday.
const now = new Date(2026, 11, 13, 12);

const step = (patch: Partial<ChecklistItem>): ChecklistItem => ({
  id: "s",
  projectId: "p1",
  parentId: null,
  label: "Paso",
  done: false,
  position: 0,
  createdAt: "2026-12-01T10:00:00Z",
  completedAt: null,
  description: null,
  dueDate: null,
  estimateHours: null,
  ...patch,
});

describe("quick add", () => {
  it("reads name, client, price, date and type from one line", () => {
    expect(parseQuickProject("Mapa Volcán · Nova · 850 · viernes", now)).toEqual({
      name: "Volcán",
      client: "Nova",
      totalPrice: 850,
      date: "2026-12-18",
      priority: null,
      packId: "map",
    });
  });

  it("accepts handles, symbols, priority and English", () => {
    expect(parseQuickProject("Sword pack | @kite | $120 | tomorrow | urgent", now)).toMatchObject({
      name: "pack",
      client: "kite",
      totalPrice: 120,
      date: "2026-12-14",
      priority: "high",
      packId: "weapon",
    });
  });

  it("keeps a name that only looks like a type", () => {
    expect(parseQuickProject("Mapa", now)).toMatchObject({ name: "Mapa", packId: "map" });
  });

  it("understands dates", () => {
    expect(parseWhen("en 5 días", now)).toBe("2026-12-18");
    expect(parseWhen("2 semanas", now)).toBe("2026-12-27");
    expect(parseWhen("20/12", now)).toBe("2026-12-20");
    expect(parseWhen("1/12", now)).toBe("2027-12-01");
    expect(parseWhen("domingo", now)).toBe("2026-12-20");
    expect(parseWhen("31/02", now)).toBeNull();
    expect(parseWhen("Volcán", now)).toBeNull();
  });
});

describe("checklist hierarchy", () => {
  const items = [
    step({ id: "a" }),
    step({ id: "a1", parentId: "a" }),
    step({ id: "a2", parentId: "a" }),
  ];

  it("finishes the parent with its last child and reopens it", () => {
    const one = toggled(items, "a1");
    expect(one.find((i) => i.id === "a")?.done).toBe(false);
    const both = toggled(one, "a2");
    expect(both.find((i) => i.id === "a")?.done).toBe(true);
    expect(toggled(both, "a1").find((i) => i.id === "a")?.done).toBe(false);
  });

  it("completing a parent completes its children", () => {
    expect(toggled(items, "a").every((i) => i.done)).toBe(true);
  });
});

describe("packs", () => {
  it("translates every label", () => {
    const english = packTranslations();
    for (const pack of PACKS) {
      for (const s of pack.steps) {
        expect(english[s.es]).toBeTruthy();
        s.c?.forEach((c) => expect(english[c.es]).toBeTruthy());
      }
    }
  });
});

describe("next actions", () => {
  it("puts the closest deadline first and explains why", () => {
    const actions = nextActions(
      [
        project({ id: "far", estimatedDeliveryDate: "2026-12-30" }),
        project({ id: "soon", estimatedDeliveryDate: "2026-12-14" }),
      ],
      [
        step({ id: "x", projectId: "far", label: "Lejos" }),
        step({ id: "y", projectId: "soon", label: "Cerca", estimateHours: 2 }),
      ],
      now,
    );
    expect(actions[0]).toMatchObject({ kind: "step", title: "Cerca" });
    expect(actions[0].why).toContain("mañana");
  });

  it("warns when the hours do not fit the days", () => {
    const [action] = nextActions(
      [project({ estimatedDeliveryDate: "2026-12-14" })],
      [step({ estimateHours: 10 })],
      now,
    );
    expect(action.tight).toBe(true);
  });

  it("asks for the deposit before anything else on an unpaid project", () => {
    const [action] = nextActions([project({ status: "waiting_payment" })], [], now);
    expect(action.kind).toBe("payment");
  });

  it("moves on to the work once the deposit is paid", () => {
    const [action] = nextActions(
      [project({ status: "waiting_payment", paidAmount: 50 })],
      [step({})],
      now,
    );
    expect(action.kind).toBe("step");
  });

  it("asks for the balance after delivery and nothing when paid", () => {
    const owed = nextActions([project({ status: "delivered", paidAmount: 50 })], [], now);
    expect(owed[0].kind).toBe("balance");
    const paid = nextActions([project({ status: "delivered", paidAmount: 100 })], [], now);
    expect(paid).toEqual([]);
  });

  it("suggests delivering when every step is done", () => {
    const [action] = nextActions([project()], [step({ done: true })], now);
    expect(action.kind).toBe("deliver");
  });
});
