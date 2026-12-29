import { Router, Request, Response } from "express";
import { cotacoes } from "../lib/cambio";

const cambioRouter = Router();

// Quanto vale 1 real nas moedas dos países atendidos. Lista vazia quando ainda não há cotação:
// a tela mostra só os valores em reais.
cambioRouter.get("/", async (_req: Request, res: Response) => {
  try {
    return res.json({ base: "BRL", fonte: "Frankfurter (bancos centrais)", dados: await cotacoes() });
  } catch (error) {
    console.error("Erro ao consultar as cotações:", error);

    return res.status(500).json({ erro: "Erro interno ao consultar as cotações." });
  }
});

export default cambioRouter;
