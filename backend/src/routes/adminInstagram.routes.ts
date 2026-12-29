import { Router } from "express";
import { z } from "zod";
import { registrarAuditoria } from "../lib/auditoria";
import { gravarConfiguracoes, lerConfiguracoes } from "../lib/configuracoes";
import { conectar, desconectar, importarReel, listarReels, situacaoDaConexao } from "../lib/instagram";
import { ler, rota } from "../lib/requisicao";
import { normalizarPerfil } from "../lib/validacaoInstagram";

// Perfil público do NomadPlan e ligação com a conta dele, para escolher os Reels que viram dica.
// O papel (administrador) é conferido em admin.routes.ts.

const adminInstagramRouter = Router();
const MAXIMO_POR_VEZ = 12;

const perfilSchema = z.object({
  instagramUrl: z.string().transform((texto, contexto) => {
    if (texto.trim() === "") return { instagramUrl: null, instagramUsuario: null };

    const perfil = normalizarPerfil(texto);

    if (!perfil) {
      contexto.addIssue({ code: "custom", message: "Informe o perfil do Instagram, como @nomadplan, e não o link de um post." });
      return z.NEVER;
    }

    return perfil;
  }),
});
const tokenSchema = z.object({ token: z.string().trim().regex(/^[\w.|-]{20,1000}$/) });
const paginaSchema = z.object({ apos: z.string().trim().regex(/^[\w=+/-]{1,500}$/).optional() });
const importarSchema = z.object({ ids: z.array(z.string().regex(/^\d{1,30}$/)).min(1).max(MAXIMO_POR_VEZ) });

adminInstagramRouter.get(
  "/configuracoes",
  rota("ler as configurações", async (_req, res) => res.json(await lerConfiguracoes())),
);

adminInstagramRouter.patch(
  "/configuracoes",
  rota("salvar as configurações", async (req, res) => {
    const { instagramUrl: perfil } = ler(perfilSchema, req.body, "Informe o perfil do Instagram.");
    const configuracoes = await gravarConfiguracoes(perfil);

    await registrarAuditoria({ idUsuario: req.usuario!.id, acao: "configuracao.editar", entidade: "configuracao_site", idEntidade: 1 });

    return res.json(configuracoes);
  }),
);

adminInstagramRouter.get(
  "/instagram",
  rota("consultar a conexão", async (_req, res) => res.json(await situacaoDaConexao())),
);

adminInstagramRouter.put(
  "/instagram",
  rota("conectar o Instagram", async (req, res) => {
    const { token } = ler(tokenSchema, req.body, "Cole o token inteiro, como o painel da Meta mostra.");
    const situacao = await conectar(token);

    await registrarAuditoria({ idUsuario: req.usuario!.id, acao: "instagram.conectar", entidade: "conexao_instagram" });

    return res.json(situacao);
  }),
);

adminInstagramRouter.delete(
  "/instagram",
  rota("desconectar o Instagram", async (req, res) => {
    await desconectar();
    await registrarAuditoria({ idUsuario: req.usuario!.id, acao: "instagram.desconectar", entidade: "conexao_instagram" });

    return res.status(204).end();
  }),
);

adminInstagramRouter.get(
  "/instagram/reels",
  rota("listar os Reels", async (req, res) => res.json(await listarReels(ler(paginaSchema, req.query, "Página inválida.").apos))),
);

adminInstagramRouter.post(
  "/instagram/reels/importar",
  rota("importar os Reels", async (req, res) => {
    const { ids } = ler(importarSchema, req.body, `Escolha de 1 a ${MAXIMO_POR_VEZ} Reels.`);
    const criadas = [];

    // Um de cada vez, para não disparar muitas chamadas juntas na API do Instagram.
    for (const id of new Set(ids)) {
      const dica = await importarReel(id, req.usuario!.id);

      if (!dica) continue;

      criadas.push(dica);
      await registrarAuditoria({ idUsuario: req.usuario!.id, acao: "dica.importar", entidade: "dica", idEntidade: dica.id });
    }

    return res.status(201).json({ total: criadas.length, dados: criadas });
  }),
);

export default adminInstagramRouter;
