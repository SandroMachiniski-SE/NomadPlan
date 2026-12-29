import { expect, test, type Page } from "@playwright/test";
import { entrarComo, sair } from "../suporte/ajudantes";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function abrirPainel(page: Page, secao: string) {
  await page.goto("/admin");
  await page.getByRole("group", { name: "Seção da administração" }).getByRole("button", { name: secao }).click();
}

test.describe("dicas e passeios", () => {
  test("o administrador publica uma dica e o visitante filtra, abre e chega ao Instagram", async ({ page }) => {
    await entrarComo(page, "admin");
    await abrirPainel(page, "Dicas");

    await page.getByLabel("Link do Reel").fill("https://www.instagram.com/reel/E2eDicaUm/?igsh=abc");
    await page.getByLabel("Título").fill("Pôr do sol no mirante");
    await page.getByLabel(/Anotação/).fill("Leve casaco.");
    await page.getByLabel("Capa", { exact: true }).setInputFiles({ name: "capa.png", mimeType: "image/png", buffer: PNG });
    await page.getByLabel("Mostrar em destaque").check();
    await page.getByRole("button", { name: "Salvar dica" }).click();
    await expect(page.getByText("Dica salva como rascunho.")).toBeVisible();

    // Rascunho ainda não aparece para o público.
    await page.goto("/dicas");
    await expect(page.getByText("Ainda não há dicas por aqui.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Instagram/ })).toHaveCount(0);

    await abrirPainel(page, "Dicas");
    await page.getByRole("button", { name: "Publicar: Pôr do sol no mirante" }).click();
    await expect(page.getByRole("button", { name: "Arquivar: Pôr do sol no mirante" })).toBeVisible();

    await abrirPainel(page, "Configurações");
    await page.getByRole("textbox", { name: /^Perfil/ }).fill("@nomadplan");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Perfil salvo. O botão já aparece no app.")).toBeVisible();
    await sair(page);

    await page.goto("/dicas");
    await expect(page.locator("main").getByRole("link", { name: /Instagram/ })).toHaveAttribute("href", /instagram\.com\/nomadplan/);

    await page.getByRole("button", { name: "Vinculadas a pontos" }).click();
    await expect(page.getByText("Nenhuma dica encontrada.")).toBeVisible();
    await page.getByRole("button", { name: "Destaques" }).click();
    await page.getByLabel("Buscar dicas").fill("por do sol");
    await page.getByRole("link", { name: /Pôr do sol no mirante/ }).click();

    await expect(page).toHaveURL(/\/dicas\/\d+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Pôr do sol no mirante" })).toBeVisible();
    await expect(page.locator('a[href="https://www.instagram.com/reel/E2eDicaUm/"]')).toHaveAttribute("target", "_blank");
  });

  test("o visitante só pede informação de um passeio com o consentimento, e o pedido chega ao painel", async ({ page }) => {
    await entrarComo(page, "admin");
    await abrirPainel(page, "Parceiros");
    await page.getByLabel("Nome", { exact: true }).fill("Serra Viva");
    await page.getByRole("button", { name: "Salvar parceiro" }).click();
    await expect(page.getByText("Parceiro salvo.")).toBeVisible();

    await abrirPainel(page, "Passeios");
    await page.getByLabel("Parceiro").selectOption({ label: "Serra Viva" });
    await page.getByLabel("Título").fill("Travessia da serra");
    await page.getByLabel("Resumo").fill("Dois dias de caminhada.");
    await page.getByLabel("Destino").fill("Urubici");
    await page.getByLabel(/Preço a partir de/).fill("450,00");
    await page.getByLabel("Quem organiza e cobra").fill("A Serra Viva organiza e cobra.");
    await page.getByRole("button", { name: "Salvar passeio" }).click();
    await page.getByRole("button", { name: "Publicar: Travessia da serra" }).click();
    await expect(page.getByRole("button", { name: "Arquivar: Travessia da serra" })).toBeVisible();
    await sair(page);

    await page.goto("/passeios");
    await page.getByRole("link", { name: /Travessia da serra/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Travessia da serra" })).toBeVisible();
    await expect(page.getByText(/450,00/)).toBeVisible();

    await page.getByRole("button", { name: "Quero saber mais" }).click();
    await page.getByLabel("Nome").fill("Ana Souza");
    await page.getByLabel("E-mail").fill("ana.souza@e2e.test");
    const enviar = page.getByRole("button", { name: "Enviar pedido de informação" });
    await expect(enviar).toBeDisabled();

    await page.getByLabel(/Autorizo o NomadPlan/).check();
    await enviar.click();
    await expect(page.getByText("Recebemos seu interesse. A empresa entra em contato.")).toBeVisible();

    await entrarComo(page, "admin");
    await abrirPainel(page, "Interesses");
    await expect(page.getByRole("link", { name: "ana.souza@e2e.test" })).toBeVisible();
    await page.getByRole("button", { name: "Marcar como enviado ao parceiro" }).click();
    await expect(page.getByText(/Enviado ao parceiro em/)).toBeVisible();

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar CSV" }).click();
    expect((await download).suggestedFilename()).toBe("interesses-nomadplan.csv");
  });
});
