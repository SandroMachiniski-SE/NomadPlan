import { expect, test } from "@playwright/test";
import { cadastrar } from "../suporte/ajudantes";

test.describe("América do Sul", () => {
  test("o país escolhido antes da busca leva à cidade certa e fica guardado no endereço", async ({ page }) => {
    await page.goto("/");
    const paises = page.getByRole("group", { name: "País do destino" });
    await expect(paises.getByRole("button", { name: "Brasil" })).toHaveAttribute("aria-pressed", "true");

    await paises.getByRole("button", { name: "Uruguai" }).click();
    await page.getByLabel("Cidade", { exact: true }).fill("Montevidéu");
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Qualquer cidade: Uruguai" })).toBeVisible();
    await page.getByRole("button", { name: "Ver lugares" }).click();

    await expect(page.getByRole("link", { name: /Teatro Solís E2E/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "3 resultados" })).toBeVisible();

    await page.reload();
    await expect(paises.getByRole("button", { name: "Uruguai" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("link", { name: /Teatro Solís E2E/ })).toBeVisible();
  });

  test("a busca no Brasil não traz lugares de fora", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Buscar por nome ou descrição").fill("E2E");
    await page.getByRole("button", { name: "Buscar", exact: true }).click();

    await expect(page.getByRole("link", { name: /Museu Nacional da Imigração E2E/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Teatro Solís E2E/ })).toHaveCount(0);
  });

  test("roteiro fora do Brasil traz os documentos, a cotação e o orçamento em outra moeda", async ({ page }) => {
    await cadastrar(page);
    await page.goto("/roteiros/gerar");
    await page.getByLabel("Cidade *").fill("");
    await page.getByRole("button", { name: "Buscar outra cidade ou país" }).click();
    await page.getByRole("button", { name: "Uruguai" }).click();
    await page.getByLabel("Nome da cidade").fill("Montevideo");
    await page.getByRole("button", { name: "Buscar cidade" }).click();
    await page.getByRole("button", { name: "Usar no roteiro" }).click();
    await page.getByRole("button", { name: /^Gerar roteiro/ }).click();
    await page.getByRole("button", { name: "Salvar como meu roteiro" }).click();

    const documentos = page.getByRole("region", { name: "Documentos para cruzar a fronteira" });
    await expect(documentos.getByRole("heading", { name: "Uruguai" })).toBeVisible();
    await documentos.getByLabel("Carteira de identidade ou passaporte").check();
    await expect(documentos.getByText("1 de 1")).toBeVisible();
    await page.reload();
    await expect(documentos.getByLabel("Carteira de identidade ou passaporte")).toBeChecked();

    await page.getByRole("button", { name: "Período, observação e custo" }).first().click();
    await page.getByPlaceholder("0,00", { exact: true }).fill("100");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText(/Cerca de UYU 725,00/).first()).toBeVisible();

    await page.getByLabel("Ver valores em").selectOption("USD");
    await expect(page.getByTestId("orcamento-total")).toHaveText("USD 20,00");
  });
});
