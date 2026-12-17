import { filterCommands } from "@/lib/palette";
import { describe, expect, it } from "vitest";
import {
  RULE_TEXT,
  countBySeverity,
  diffScans,
  groupFindings,
  publishVerdict,
  sortItems,
} from "@/lib/gameRules";
import type { Finding, GameItem, ScanData } from "@/lib/types";

const finding = (rule: string, severity: string, path = "A"): Finding => ({
  path,
  line: 1,
  rule,
  severity,
});

const item = (over: Partial<GameItem>): GameItem => ({
  id: Math.random().toString(),
  gameId: "g",
  kind: "bug",
  title: "x",
  body: "",
  status: "open",
  severity: "medium",
  createdAt: "",
  updatedAt: "",
  ...over,
});

const scan = (scripts: [string, string][]): ScanData => ({
  studioName: "s",
  placeId: null,
  truncated: false,
  scripts: scripts.map(([path, hash]) => ({ path, className: "Script", lines: 1, hash })),
  remotes: [],
  findings: [],
});

describe("scan findings", () => {
  it("groups by rule with errors first, then the most frequent", () => {
    const groups = groupFindings([
      finding("deprecated-wait", "warning"),
      finding("deprecated-wait", "warning", "B"),
      finding("datastore-no-pcall", "error"),
      finding("deprecated-spawn", "warning"),
    ]);
    expect(groups.map((g) => g.rule)).toEqual([
      "datastore-no-pcall",
      "deprecated-wait",
      "deprecated-spawn",
    ]);
    expect(groups[1].findings).toHaveLength(2);
  });

  it("counts by severity and every rule the backend emits has a message", () => {
    expect(
      countBySeverity([finding("a", "error"), finding("b", "warning"), finding("c", "warning")]),
    ).toEqual({ error: 1, warning: 2, info: 0 });
    for (const rule of [
      "deprecated-wait",
      "deprecated-spawn",
      "deprecated-delay",
      "deprecated-connect",
      "instance-parent-arg",
      "server-localplayer",
      "remote-unvalidated",
      "datastore-no-pcall",
      "large-script",
      "model-empty",
      "model-triangles",
      "model-no-uv",
      "model-materials",
      "model-big-texture",
      "model-size",
      "model-scale",
      "model-ngons",
    ]) {
      expect(RULE_TEXT[rule], rule).toBeTruthy();
    }
  });

  it("diffs scans by script fingerprint", () => {
    const before = scan([
      ["A", "1"],
      ["B", "1"],
    ]);
    const after = scan([
      ["A", "2"],
      ["C", "1"],
    ]);
    expect(diffScans(before, after)).toEqual({ added: ["C"], changed: ["A"], removed: ["B"] });
    expect(diffScans(null, after)).toEqual({ added: [], changed: [], removed: [] });
  });
});

describe("game items", () => {
  it("lists open work first, worst bugs on top, finished last", () => {
    const sorted = sortItems([
      item({ title: "done", status: "done", severity: "high" }),
      item({ title: "low", severity: "low" }),
      item({ title: "high", severity: "high" }),
      item({ title: "mid" }),
    ]);
    expect(sorted.map((i) => i.title)).toEqual(["high", "mid", "low", "done"]);
  });

  it("is ready to publish only when every check is done", () => {
    const checks = [
      item({ kind: "check", status: "done" }),
      item({ kind: "check", status: "open" }),
      item({ kind: "bug" }),
    ];
    expect(publishVerdict(checks)).toEqual({ done: 1, total: 2, ready: false });
    expect(publishVerdict(checks.slice(0, 1)).ready).toBe(true);
    expect(publishVerdict([]).ready).toBe(false);
  });
});

describe("command palette", () => {
  const cmd = (label: string) => ({ id: label, label, hint: "", run: () => {} });
  const all = [cmd("Inicio"), cmd("Volcán · Nova"), cmd("Isla del Volcán"), cmd("Juegos")];

  it("matches every word, ignoring accents and case", () => {
    expect(filterCommands(all, "volcan").map((c) => c.label)).toEqual([
      "Volcán · Nova",
      "Isla del Volcán",
    ]);
    expect(filterCommands(all, "ISLA volc").map((c) => c.label)).toEqual(["Isla del Volcán"]);
    expect(filterCommands(all, "zzz")).toEqual([]);
  });

  it("shows the first ones when nothing is typed and respects the limit", () => {
    expect(filterCommands(all, "  ", 2)).toHaveLength(2);
  });
});
