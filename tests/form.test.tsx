import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProjectEditor } from "@/components/ProjectEditor";
import { SummaryView } from "@/components/project/SummaryView";
import { validateProject } from "@/lib/schema";
import { useNavStore } from "@/stores/navStore";
import { project } from "./factory";

afterEach(cleanup);

describe("project form", () => {
  it("shows field errors instead of saving", async () => {
    useNavStore.getState().openEditor("new");
    render(<ProjectEditor />);
    fireEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));
    expect((await screen.findAllByRole("alert")).length).toBeGreaterThanOrEqual(2);
  });

  it("lets an old date stay when editing", () => {
    const old = project({ estimatedDeliveryDate: "2020-01-01" });
    expect(validateProject(old, "2020-01-01").estimatedDeliveryDate).toBeUndefined();
    expect(validateProject(old).estimatedDeliveryDate).toBeDefined();
  });
});

describe("summary view", () => {
  it("shows the four key figures", () => {
    render(<SummaryView project={project({ stepsTotal: 2, stepsDone: 1 })} />);
    for (const label of ["Entrega", "Precio", "Cobrado", "Progreso"]) {
      expect(screen.getByText(label)).toBeDefined();
    }
  });
});
