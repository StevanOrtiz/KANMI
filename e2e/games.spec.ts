import { expect, test, type Page } from "@playwright/test";

const shot = (page: Page, name: string) =>
  process.env.SHOTS
    ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
    : Promise.resolve();

test("game hub: add a game, log a bug, scan Studio and check the publish list", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("kanmi-splash-shown", "1");
    localStorage.setItem("kanmi-demo", "1");
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ahora no" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Juegos" }).click();
  await expect(page.getByRole("heading", { name: "Juegos", level: 2 })).toBeVisible();

  await page.getByRole("button", { name: "Agregar mi primer juego" }).click();
  const dialog = page.getByRole("dialog", { name: "Nuevo juego" });
  await dialog.getByLabel("Nombre", { exact: true }).fill("Kamehouse");
  await dialog.getByLabel(/Place ID/).fill("1");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Place 1")).toBeVisible();

  await page.getByRole("button", { name: "Bugs", exact: true }).click();
  await page.getByLabel("Qué falla").fill("Se cae al respawnear");
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(page.getByText("Se cae al respawnear")).toBeVisible();
  await expect(page.getByText("1 bugs abiertos")).toBeVisible();
  await page.getByRole("checkbox", { name: "Se cae al respawnear" }).check();
  await expect(page.getByText("0 bugs abiertos")).toBeVisible();

  await page.getByRole("button", { name: "Studio", exact: true }).click();
  await page.getByRole("button", { name: "Escanear Studio" }).click();
  await expect(page.getByText("datastore-no-pcall")).toHaveCount(0);
  await expect(page.getByText(/DataStore sin pcall/)).toBeVisible();
  await expect(page.getByText("Sin handler")).toBeVisible();
  await expect(page.getByText("Conectado")).toBeVisible();
  await expect(page.getByText("rbxassetid://777")).toBeVisible();
  await shot(page, "games-studio");
  await page.getByRole("button", { name: "Escanear de nuevo" }).click();
  await expect(page.getByText("Cambios desde el escaneo anterior")).toBeVisible();

  await page.getByRole("button", { name: "Assets", exact: true }).click();
  await page.getByLabel("Modelo 3D").setInputFiles({
    name: "Espada.fbx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("x"),
  });
  await expect(page.getByText(/Demasiados triángulos/)).toBeVisible();
  await expect(page.getByText("24,500").or(page.getByText("24.500"))).toBeVisible();
  await page.getByLabel("Nombre del asset").fill("Espada de fuego");
  await page.getByLabel("Asset ID", { exact: true }).first().fill("123456");
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(page.getByText("rbxassetid://123456")).toBeVisible();
  await shot(page, "games-assets");

  await page.getByRole("button", { name: "Publicar", exact: true }).click();
  await expect(page.getByText("Faltan 9 puntos antes de publicar")).toBeVisible();
  await page.getByRole("checkbox", { name: "Probado en móvil" }).check();
  await expect(page.getByText("Faltan 8 puntos antes de publicar")).toBeVisible();
  await shot(page, "games-publish");
  await expect(page.getByText(/Algo falló/)).toHaveCount(0);
});

test("the welcome appears once and leads to the first commission", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("kanmi-splash-shown", "1");
    localStorage.setItem("kanmi-demo", "1");
  });
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "Bienvenido a KANMI" })).toBeVisible();
  await page.getByRole("button", { name: "Crear mi primer encargo" }).click();
  await expect(page.getByRole("dialog", { name: "Nuevo proyecto" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Inicio" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Bienvenido a KANMI" })).toHaveCount(0);
});

test("tools: Robux calculator, colors and batch rename preview", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("kanmi-splash-shown", "1");
    localStorage.setItem("kanmi-demo", "1");
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ahora no" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Herramientas" }).click();

  await page.getByRole("button", { name: "Robux", exact: true }).click();
  await page.getByLabel("Precio en Robux").fill("100");
  await expect(page.getByText("70 R$", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: "Colores", exact: true }).click();
  await expect(page.getByText("Color3.fromRGB(255, 128, 0)")).toBeVisible();
  await page.getByLabel("Color", { exact: true }).fill("nada");
  await expect(page.getByRole("alert")).toBeVisible();

  await page.getByRole("button", { name: "Renombrar", exact: true }).click();
  await page.getByRole("button", { name: "Elegir archivos" }).click();
  await page.getByLabel("Prefijo").fill("Arma_");
  await expect(page.getByText("Arma_demo-1.png")).toBeVisible();

  await page.getByRole("button", { name: "Modelos 3D", exact: true }).click();
  await page.getByRole("button", { name: "Elegir carpeta" }).click();
  await expect(page.getByText("24,500").or(page.getByText("24.500"))).toBeVisible();
});
