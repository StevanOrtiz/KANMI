import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("kanmi-splash-shown", "1"));
  await page.goto("/");
  await page.getByRole("button", { name: "Ahora no" }).click();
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

test("a payment reaches Inicio and Analíticas, and the next step is offered", async ({ page }) => {
  await createProject(page, "Mapa");
  await page.getByRole("button", { name: "Registrá el anticipo" }).click();
  await page.getByLabel(/Monto/).fill("80");
  await page.getByRole("button", { name: "Guardar pago" }).click();
  await expect(page.getByText("Pago registrado")).toBeVisible();

  const nav = page.getByRole("navigation");
  await nav.getByRole("button", { name: "Inicio" }).click();
  await expect(page.getByText("Cobrado este mes")).toBeVisible();
  await expect(page.getByText(/US\$\s?80/).first()).toBeVisible();
  await expect(page.getByText("Pendiente por cobrar")).toBeVisible();
  await expect(page.getByText(/US\$\s?120/).first()).toBeVisible();
  // The Now card must suggest something concrete for this project.
  await expect(page.getByRole("heading", { name: "Ahora" })).toBeVisible();
  await expect(page.getByText("Nada urgente. Todo al día.")).toHaveCount(0);

  await nav.getByRole("button", { name: "Analíticas" }).click();
  await expect(page.getByText("Cobrado", { exact: true }).first()).toBeVisible();
  await expect(
    page
      .locator("main:not([hidden])")
      .getByText(/US\$\s?80/)
      .first(),
  ).toBeVisible();
});

test("focus time is tied to a project", async ({ page }) => {
  await createProject(page, "Arma");
  const nav = page.getByRole("navigation");
  await nav.getByRole("button", { name: "Enfoque" }).click();
  await page.locator("main:not([hidden]) select").first().selectOption({ label: "Arma" });
  await page.getByRole("button", { name: "Empezar" }).click();
  await page.waitForTimeout(2200);
  await page.getByRole("button", { name: "Pausar" }).click();
  await page.getByRole("button", { name: "Reiniciar" }).click();
  await nav.getByRole("button", { name: "Proyectos" }).click();
  await page.getByRole("button", { name: /Arma/ }).first().click();
  await expect(page.locator("main:not([hidden])").getByText(/h trabajadas/)).toBeVisible();
});
