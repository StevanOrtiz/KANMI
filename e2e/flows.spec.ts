import { expect, test, type Page } from "@playwright/test";

const shot = (page: Page, name: string) =>
  process.env.SHOTS
    ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
    : Promise.resolve();

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("kanmi-splash-shown", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(page.getByRole("heading", { name: "Inicio" })).toBeVisible();
});

async function createProject(page: Page, name: string) {
  await page.getByRole("button", { name: "Nuevo proyecto" }).click();
  const drawer = page.getByRole("dialog", { name: "Nuevo proyecto" });
  await drawer.getByLabel("Nombre", { exact: true }).fill(name);
  await drawer.getByLabel("Cliente", { exact: true }).fill("Ana");
  await drawer.getByLabel("Precio total").fill("200");
  await drawer.getByRole("button", { name: "Crear proyecto" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test("create, view, edit and delete a project", async ({ page }) => {
  await createProject(page, "Isla");
  await expect(page.getByText("Próximo paso")).toBeVisible();
  await shot(page, "summary");

  await page.getByRole("button", { name: "Editar", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Editar proyecto" });
  await drawer.getByLabel("Nombre", { exact: true }).fill("Isla Volcánica");
  await shot(page, "drawer");
  await drawer.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("heading", { name: "Isla Volcánica" })).toBeVisible();

  await page.getByRole("button", { name: "Registrá el anticipo" }).click();
  await page.getByRole("button", { name: "Guardar pago" }).click();
  await expect(page.getByText("Pago registrado")).toBeVisible();

  await page.getByRole("button", { name: "Más acciones" }).click();
  await page.getByRole("menuitem", { name: "Borrar" }).click();
  await page.getByRole("button", { name: "Borrar proyecto" }).click();
  await expect(page.getByRole("button", { name: "Deshacer" })).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByRole("button", { name: /Isla Volcánica/ }).first()).toBeVisible();
});

test("move a card on the kanban with the keyboard", async ({ page }) => {
  await createProject(page, "Puerto");
  await page.getByRole("button", { name: "← Proyectos" }).click();
  await shot(page, "kanban");
  const card = page.getByRole("button", { name: /^Puerto, / });
  const before = await card.getAttribute("aria-label");
  await card.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await expect(card).not.toHaveAttribute("aria-label", before!);
});

test("capture a note and classify it", async ({ page }) => {
  await page.keyboard.press("Control+Shift+Space");
  await page.getByLabel("Nota rápida").fill("Mapa de nieve para Luis");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Guardado en la bandeja")).toBeVisible();
  await page.getByRole("button", { name: "Convertir en proyecto" }).click();
  await expect(page.getByRole("dialog", { name: "Editar proyecto" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mapa de nieve para Luis" })).toBeVisible();
});

test("convert a file and keep it in the history", async ({ page }) => {
  await page.getByRole("navigation").getByRole("button", { name: "Herramientas" }).click();
  await page.locator('main:not([hidden]) input[type="file"]').setInputFiles({
    name: "datos.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("a,b\n1,2\n"),
  });
  await page.getByRole("button", { name: "Convertir", exact: true }).last().click();
  await expect(page.getByText("¿Guardar el archivo?")).toBeVisible();
  await expect(page.getByText(/Sin guardar/)).toBeVisible();
  await shot(page, "converter");
  await page.getByRole("button", { name: "Borrar datos.xlsx" }).click();
  await expect(page.getByText("Todavía no convertiste nada.")).toBeVisible();
});

test("every section renders", async ({ page }) => {
  await createProject(page, "Bosque");
  for (const name of ["Inicio", "Enfoque", "Analíticas", "Herramientas", "Ajustes"]) {
    await page.getByRole("navigation").getByRole("button", { name }).click();
    await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
    await page.waitForTimeout(600);
    await shot(page, name);
  }
  await expect(page.getByText(/Algo falló/)).toHaveCount(0);
});
