import { expect, test } from "@playwright/test";
import { cadastrar, entrarComo, sair } from "../suporte/ajudantes";

test.describe("blog", () => {
  test("a moderação publica um roteiro pronto e outra pessoa copia para a sua conta", async ({ page }) => {
    await entrarComo(page, "moderador");

    // O roteiro que vai anexado, com uma atividade.
    await page.goto("/roteiros/novo");
    await page.getByLabel("Nome *").fill("Base do blog");
    await page.getByLabel("Cidade").fill("Joinville");
    await page.getByRole("button", { name: "Criar roteiro" }).click();
    await expect(page).toHaveURL(/\/roteiros\/\d+$/);
    await page.getByRole("button", { name: "Atividade livre" }).click();
    await page.getByLabel("O que fazer *").fill("Passeio pelo centro");
    await page.getByRole("button", { name: "Adicionar atividade" }).click();
    await expect(page.locator(".parada__card", { hasText: "Passeio pelo centro" })).toBeVisible();

    await page.goto("/moderacao");
    await page.getByRole("button", { name: "Blog" }).click();
    await page.getByRole("button", { name: "Nova publicação" }).click();
    await page.getByLabel("Título").fill("Um dia em Joinville");
    await page.getByLabel("Tipo").selectOption("ROTEIRO");
    await page.getByLabel("Roteiro anexado").selectOption({ label: "Base do blog" });
    await page.getByLabel("Resumo").fill("Um passeio curto.");
    await page.getByLabel("Texto").fill("Comece cedo.\n\n## Onde comer\n\nNo mercado.");
    await page.getByRole("button", { name: "Publicar" }).click();
    await expect(page.getByText("Publicação salva.")).toBeVisible();
    await sair(page);

    // Visitante: vê na página inicial e lê sem entrar.
    await page.goto("/");
    await page.getByRole("link", { name: /Um dia em Joinville/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Um dia em Joinville" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Onde comer" })).toBeVisible();
    await expect(page.getByText("Passeio pelo centro")).toBeVisible();
    const endereco = page.url();

    await cadastrar(page);
    await page.goto(endereco);
    await page.getByRole("button", { name: "Usar este roteiro" }).click();

    await expect(page).toHaveURL(/\/roteiros\/\d+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Um dia em Joinville" })).toBeVisible();
    await expect(page.locator(".parada__card", { hasText: "Passeio pelo centro" })).toBeVisible();
  });
});
