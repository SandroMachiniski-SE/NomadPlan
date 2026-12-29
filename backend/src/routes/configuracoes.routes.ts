import { Router } from "express";
import { lerConfiguracoes } from "../lib/configuracoes";
import { rota } from "../lib/requisicao";

const configuracoesRouter = Router();

configuracoesRouter.get(
  "/",
  rota("ler as configurações", async (_req, res) => res.json(await lerConfiguracoes())),
);

export default configuracoesRouter;
