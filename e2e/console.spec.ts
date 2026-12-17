import { expect, test } from "@playwright/test";

/** Any console error, warning or uncaught exception fails the test. */
test("the console stays clean across every section and tool", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));

  await page.addInitScript(() => {
    sessionStorage.setItem("kanmi-splash-shown", "1");
    localStorage.setItem("kanmi-demo", "1");
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Crear mi primer encargo" }).click();
  await page.keyboard.press("Escape");

  const nav = page.getByRole("navigation");
  for (const section of [
    "Proyectos",
    "Juegos",
    "Enfoque",
    "Analíticas",
    "Herramientas",
    "Ajustes",
    "Inicio",
  ]) {
    await nav.getByRole("button", { name: section }).click();
    await page.waitForTimeout(350);
  }

  await nav.getByRole("button", { name: "Herramientas" }).click();
  for (const tool of ["Modelos 3D", "Imágenes", "Renombrar", "Robux", "Colores", "Convertir"]) {
    await page.getByRole("button", { name: tool, exact: true }).first().click();
    await page.waitForTimeout(250);
  }

  await nav.getByRole("button", { name: "Juegos" }).click();
  await page.getByRole("button", { name: "Agregar mi primer juego" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo juego" });
  await dialog.getByLabel("Nombre", { exact: true }).fill("Consola");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  for (const tab of ["Sistemas", "Bugs", "Ideas", "Assets", "Versiones", "Publicar", "Studio"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    await page.waitForTimeout(250);
  }
  await page.getByRole("button", { name: "Escanear Studio" }).click();
  await expect(page.getByText("Mapa de remotes")).toBeVisible();

  await page.keyboard.press("Control+k");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  expect(problems).toEqual([]);
});
