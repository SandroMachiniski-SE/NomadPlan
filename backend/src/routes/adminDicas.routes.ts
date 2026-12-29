import { Router } from "express";
import { Prisma, StatusPublicacao } from "@prisma/client";
import { z } from "zod";
import prisma from "../lib/prisma";
import { receberImagem } from "../middleware/upload";
import { removerArquivoPublico } from "../lib/arquivos";
import { registrarAuditoria } from "../lib/auditoria";
import { antes, idSchema, ler, lerId, naoEncontrado, rota, textoOpcional, trocarImagem } from "../lib/requisicao";
import { normalizarLinkDePost } from "../lib/validacaoInstagram";
import { acaoDoStatus, idsComTexto } from "../lib/vitrine";

// Curadoria das dicas. O papel (administrador) é conferido em admin.routes.ts.

const adminDicasRouter = Router();
const PASTA = "dicas";
const NAO_ENCONTRADA = "Dica não encontrada.";

const link = z.string().transform((texto, contexto) => {
  const normalizado = normalizarLinkDePost(texto);

  if (!normalizado) {
    contexto.addIssue({
      code: "custom",
      message: "Cole o link de um Reel ou post do Instagram, como https://www.instagram.com/reel/abc123/.",
    });
    return z.NEVER;
  }

  return normalizado;
});

const campos = {
  titulo: z.string().trim().min(1).max(160),
  anotacao: textoOpcional(2000),
  linkInstagram: link,
  perfilOrigem: textoOpcional(60).transform((perfil) => perfil?.replace(/^@/, "") ?? perfil),
  idPonto: idSchema.nullable().optional(),
  idRoteiro: idSchema.nullable().optional(),
  imagemCredito: textoOpcional(200),
  destaque: z.boolean().optional(),
};
const criarSchema = z.object(campos);
const editarSchema = z.object(campos).partial();
const statusSchema = z.object({ status: z.nativeEnum(StatusPublicacao) });
const listaSchema = z.object({
  status: z.nativeEnum(StatusPublicacao).optional(),
  busca: z.string().trim().max(120).optional(),
});

const comVinculos = {
  ponto: { select: { id: true, nome: true, cidade: true } },
  roteiro: { select: { id: true, nome: true } },
} satisfies Prisma.DicaInclude;

/** O ponto precisa existir, e o roteiro ser do próprio administrador ou estar compartilhado. */
async function conferirVinculos(dados: { idPonto?: number | null; idRoteiro?: number | null }, idUsuario: number) {
  if (dados.idPonto && !(await prisma.pontoTuristico.count({ where: { id: dados.idPonto } }))) {
    throw naoEncontrado("Ponto turístico não encontrado.");
  }

  if (dados.idRoteiro && !(await prisma.roteiro.count({ where: { id: dados.idRoteiro, OR: [{ idUsuario }, { publico: true }] } }))) {
    throw naoEncontrado("Roteiro não encontrado.");
  }
}

async function buscar(id: number) {
  const dica = await prisma.dica.findUnique({ where: { id } });

  if (!dica) throw naoEncontrado(NAO_ENCONTRADA);

  return dica;
}

const auditar = (idUsuario: number, acao: string, idEntidade: number) =>
  registrarAuditoria({ idUsuario, acao, entidade: "dica", idEntidade });

adminDicasRouter.get(
  "/",
  rota("listar as dicas", async (req, res) => {
    const { status, busca } = ler(listaSchema, req.query, "Filtros inválidos.");
    const dicas = await prisma.dica.findMany({
      where: { status, ...(busca ? { id: { in: await idsComTexto("dica", ["titulo", "anotacao"], busca) } } : {}) },
      orderBy: { id: "desc" },
      include: comVinculos,
    });

    return res.json({ total: dicas.length, dados: dicas });
  }),
);

adminDicasRouter.post(
  "/",
  rota("criar a dica", async (req, res) => {
    const dados = ler(criarSchema, req.body, "Preencha o título e o link do Instagram.");

    await conferirVinculos(dados, req.usuario!.id);

    const dica = await prisma.dica.create({ data: { ...dados, idAutor: req.usuario!.id }, include: comVinculos });

    await auditar(req.usuario!.id, "dica.criar", dica.id);

    return res.status(201).json(dica);
  }),
);

adminDicasRouter.patch(
  "/:id",
  rota("editar a dica", async (req, res) => {
    const atual = await buscar(lerId(req, NAO_ENCONTRADA));
    const dados = ler(editarSchema, req.body, "Dados da dica inválidos.");

    // Manter o vínculo que já estava é livre, mesmo que o roteiro tenha deixado de ser público.
    await conferirVinculos({ ...dados, idRoteiro: dados.idRoteiro === atual.idRoteiro ? null : dados.idRoteiro }, req.usuario!.id);

    const dica = await prisma.dica.update({ where: { id: atual.id }, data: dados, include: comVinculos });

    await auditar(req.usuario!.id, "dica.editar", dica.id);

    return res.json(dica);
  }),
);

adminDicasRouter.patch(
  "/:id/status",
  rota("mudar a situação da dica", async (req, res) => {
    const { id } = await buscar(lerId(req, NAO_ENCONTRADA));
    const { status } = ler(statusSchema, req.body, "Situação inválida.");
    const dica = await prisma.dica.update({ where: { id }, data: { status }, include: comVinculos });

    await auditar(req.usuario!.id, acaoDoStatus("dica", status), id);

    return res.json(dica);
  }),
);

adminDicasRouter.post(
  "/:id/imagem",
  antes("enviar a capa", (req) => buscar(lerId(req, NAO_ENCONTRADA))),
  receberImagem("imagem", PASTA),
  rota("enviar a capa", async (req, res) => {
    const { id, imagemUrl: anterior } = await buscar(lerId(req, NAO_ENCONTRADA));
    const imagemUrl = await trocarImagem(req, PASTA, anterior, (url) => prisma.dica.update({ where: { id }, data: { imagemUrl: url } }));

    await auditar(req.usuario!.id, "dica.editar", id);

    return res.json({ imagemUrl });
  }),
);

adminDicasRouter.delete(
  "/:id",
  rota("excluir a dica", async (req, res) => {
    const dica = await buscar(lerId(req, NAO_ENCONTRADA));

    await prisma.dica.delete({ where: { id: dica.id } });
    await removerArquivoPublico(dica.imagemUrl);
    await auditar(req.usuario!.id, "dica.excluir", dica.id);

    return res.status(204).end();
  }),
);

export default adminDicasRouter;
