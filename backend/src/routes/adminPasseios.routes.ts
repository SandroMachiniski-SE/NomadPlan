import { Router } from "express";
import { Prisma, StatusInteresse, StatusPublicacao } from "@prisma/client";
import { z } from "zod";
import prisma from "../lib/prisma";
import { receberImagem } from "../middleware/upload";
import { registrarAuditoria } from "../lib/auditoria";
import { objetosParaCsv } from "../lib/csv";
import { antes, idSchema, invalido, ler, lerId, naoEncontrado, rota, textoOpcional, trocarImagem } from "../lib/requisicao";
import { acaoDoStatus } from "../lib/vitrine";

// Parceiros, passeios e interesses recebidos. O papel (administrador) é conferido em admin.routes.ts.

const adminPasseiosRouter = Router();
const PASTA = "passeios";
const SEM_PARCEIRO = "Parceiro não encontrado.";
const SEM_PASSEIO = "Passeio não encontrado.";
const SEM_INTERESSE = "Interesse não encontrado.";

const enderecoWeb = textoOpcional(300).refine((url) => !url || /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url), {
  message: "O endereço precisa começar com http:// ou https://.",
});

const camposDoParceiro = {
  nome: z.string().trim().min(1).max(160),
  descricao: textoOpcional(2000),
  contatoNome: textoOpcional(160),
  contatoEmail: textoOpcional(254).refine((email) => !email || z.email().safeParse(email).success, {
    message: "O e-mail do contato não é válido.",
  }),
  contatoTelefone: textoOpcional(40),
  site: enderecoWeb,
  ativo: z.boolean().optional(),
  observacoes: textoOpcional(4000),
};

const camposDoPasseio = {
  idParceiro: idSchema,
  titulo: z.string().trim().min(1).max(160),
  resumo: z.string().trim().min(1).max(300),
  descricao: textoOpcional(8000),
  destino: z.string().trim().min(1).max(160),
  duracaoDias: z.number().int().min(1).max(365).nullable().optional(),
  duracaoTexto: textoOpcional(60),
  precoDesdeCentavos: z.number().int().min(1).max(100_000_000).nullable().optional(),
  precoObservacao: textoOpcional(120),
  etiquetas: z
    .array(z.string().trim().min(1).max(40))
    .max(10)
    .transform((etiquetas) => [...new Set(etiquetas)])
    .optional(),
  incluso: textoOpcional(4000),
  naoIncluso: textoOpcional(4000),
  organizadorTexto: z.string().trim().min(1).max(1000),
  imagemCredito: textoOpcional(200),
  imagemFonte: enderecoWeb,
  destaque: z.boolean().optional(),
  ordem: z.number().int().min(0).max(100_000).optional(),
};

const criarParceiro = z.object(camposDoParceiro);
const editarParceiro = z.object(camposDoParceiro).partial();
const criarPasseio = z.object(camposDoPasseio);
const editarPasseio = z.object(camposDoPasseio).partial();
const statusDoPasseio = z.object({ status: z.nativeEnum(StatusPublicacao) });
const statusDoInteresse = z.object({ status: z.nativeEnum(StatusInteresse) });
const filtroDePasseios = z.object({ status: z.nativeEnum(StatusPublicacao).optional() });
const filtroDeInteresses = z.object({ status: z.nativeEnum(StatusInteresse).optional(), passeioId: idSchema.optional() });

const comParceiro = { parceiro: { select: { id: true, nome: true, ativo: true } } } satisfies Prisma.PasseioInclude;
const comPasseio = {
  passeio: { select: { id: true, titulo: true, parceiro: { select: { id: true, nome: true } } } },
} satisfies Prisma.InteressePasseioInclude;

async function buscarPasseio(id: number) {
  const passeio = await prisma.passeio.findUnique({ where: { id } });

  if (!passeio) throw naoEncontrado(SEM_PASSEIO);

  return passeio;
}

async function exigirParceiro(id: number) {
  if (!(await prisma.parceiro.count({ where: { id } }))) throw naoEncontrado(SEM_PARCEIRO);
}

const auditar = (idUsuario: number, acao: string, entidade: string, idEntidade: number | null) =>
  registrarAuditoria({ idUsuario, acao, entidade, idEntidade });

// ---------- Parceiros ----------

adminPasseiosRouter.get(
  "/parceiros",
  rota("listar os parceiros", async (_req, res) => {
    const parceiros = await prisma.parceiro.findMany({ orderBy: { nome: "asc" }, include: { _count: { select: { passeios: true } } } });

    return res.json({ total: parceiros.length, dados: parceiros.map(({ _count, ...p }) => ({ ...p, passeios: _count.passeios })) });
  }),
);

adminPasseiosRouter.post(
  "/parceiros",
  rota("criar o parceiro", async (req, res) => {
    const parceiro = await prisma.parceiro.create({ data: ler(criarParceiro, req.body, "Informe o nome do parceiro.") });

    await auditar(req.usuario!.id, "parceiro.criar", "parceiro", parceiro.id);

    return res.status(201).json(parceiro);
  }),
);

adminPasseiosRouter.patch(
  "/parceiros/:id",
  rota("editar o parceiro", async (req, res) => {
    const id = lerId(req, SEM_PARCEIRO);
    const dados = ler(editarParceiro, req.body, "Dados do parceiro inválidos.");

    await exigirParceiro(id);

    const parceiro = await prisma.parceiro.update({ where: { id }, data: dados });

    await auditar(req.usuario!.id, "parceiro.editar", "parceiro", id);

    return res.json(parceiro);
  }),
);

// ---------- Passeios ----------

adminPasseiosRouter.get(
  "/passeios",
  rota("listar os passeios", async (req, res) => {
    const passeios = await prisma.passeio.findMany({
      where: ler(filtroDePasseios, req.query, "Filtros inválidos."),
      orderBy: { id: "desc" },
      include: comParceiro,
    });

    return res.json({ total: passeios.length, dados: passeios });
  }),
);

adminPasseiosRouter.post(
  "/passeios",
  rota("criar o passeio", async (req, res) => {
    const dados = ler(criarPasseio, req.body, "Preencha parceiro, título, resumo, destino e quem organiza.");

    await exigirParceiro(dados.idParceiro);

    const passeio = await prisma.passeio.create({ data: dados, include: comParceiro });

    await auditar(req.usuario!.id, "passeio.criar", "passeio", passeio.id);

    return res.status(201).json(passeio);
  }),
);

adminPasseiosRouter.patch(
  "/passeios/:id",
  rota("editar o passeio", async (req, res) => {
    const { id } = await buscarPasseio(lerId(req, SEM_PASSEIO));
    const dados = ler(editarPasseio, req.body, "Dados do passeio inválidos.");

    if (dados.idParceiro) await exigirParceiro(dados.idParceiro);

    const passeio = await prisma.passeio.update({ where: { id }, data: dados, include: comParceiro });

    await auditar(req.usuario!.id, "passeio.editar", "passeio", id);

    return res.json(passeio);
  }),
);

adminPasseiosRouter.patch(
  "/passeios/:id/status",
  rota("mudar a situação do passeio", async (req, res) => {
    const { id } = await buscarPasseio(lerId(req, SEM_PASSEIO));
    const { status } = ler(statusDoPasseio, req.body, "Situação inválida.");
    const passeio = await prisma.passeio.update({ where: { id }, data: { status }, include: comParceiro });

    await auditar(req.usuario!.id, acaoDoStatus("passeio", status), "passeio", id);

    return res.json(passeio);
  }),
);

adminPasseiosRouter.post(
  "/passeios/:id/imagem",
  antes("enviar a capa", (req) => buscarPasseio(lerId(req, SEM_PASSEIO))),
  receberImagem("imagem", PASTA),
  rota("enviar a capa", async (req, res) => {
    const { id, imagemUrl: anterior } = await buscarPasseio(lerId(req, SEM_PASSEIO));
    const imagemUrl = await trocarImagem(req, PASTA, anterior, (url) => prisma.passeio.update({ where: { id }, data: { imagemUrl: url } }));

    await auditar(req.usuario!.id, "passeio.editar", "passeio", id);

    return res.json({ imagemUrl });
  }),
);

// ---------- Interesses recebidos (dados pessoais: nada deles vai para o log) ----------

function listarInteresses(consulta: unknown) {
  const { status, passeioId } = ler(filtroDeInteresses, consulta, "Filtros inválidos.");

  return prisma.interessePasseio.findMany({ where: { status, idPasseio: passeioId }, orderBy: { id: "desc" }, include: comPasseio });
}

adminPasseiosRouter.get(
  "/interesses",
  rota("listar os interesses", async (req, res) => {
    const interesses = await listarInteresses(req.query);

    return res.json({ total: interesses.length, dados: interesses });
  }),
);

const COLUNAS_DO_CSV = [
  "id",
  "recebidoEm",
  "status",
  "enviadoAoParceiroEm",
  "passeio",
  "parceiro",
  "nome",
  "email",
  "telefone",
  "periodoPretendido",
  "quantidadePessoas",
  "mensagem",
  "consentimentoEm",
  "consentimentoVersao",
];

adminPasseiosRouter.get(
  "/interesses.csv",
  rota("exportar os interesses", async (req, res) => {
    const interesses = await listarInteresses(req.query);
    const linhas = interesses.map((i) => ({
      ...i,
      recebidoEm: i.dataCriacao.toISOString(),
      enviadoAoParceiroEm: i.enviadoAoParceiroEm?.toISOString(),
      consentimentoEm: i.consentimentoEm.toISOString(),
      passeio: i.passeio.titulo,
      parceiro: i.passeio.parceiro.nome,
    }));

    await registrarAuditoria({
      idUsuario: req.usuario!.id,
      acao: "exportar",
      entidade: "interesse_passeio",
      detalhes: { total: interesses.length },
    });

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=interesses-nomadplan.csv");

    return res.send(objetosParaCsv(COLUNAS_DO_CSV, linhas));
  }),
);

const ACAO_DO_INTERESSE: Record<StatusInteresse, string> = {
  NOVO: "interesse.reabrir",
  ENVIADO_AO_PARCEIRO: "interesse.enviar_ao_parceiro",
  CONCLUIDO: "interesse.concluir",
  DESCARTADO: "interesse.descartar",
};

adminPasseiosRouter.patch(
  "/interesses/:id/status",
  rota("mudar a situação do interesse", async (req, res) => {
    const id = lerId(req, SEM_INTERESSE);
    const { status } = ler(statusDoInteresse, req.body, "Situação inválida.");
    const atual = await prisma.interessePasseio.findUnique({ where: { id } });

    if (!atual) throw naoEncontrado(SEM_INTERESSE);
    if (atual.status === status) throw invalido("O interesse já está nessa situação.");

    const interesse = await prisma.interessePasseio.update({
      where: { id },
      data: { status, ...(status === StatusInteresse.ENVIADO_AO_PARCEIRO ? { enviadoAoParceiroEm: new Date() } : {}) },
      include: comPasseio,
    });

    await auditar(req.usuario!.id, ACAO_DO_INTERESSE[status], "interesse_passeio", id);

    return res.json(interesse);
  }),
);

// LGPD: a pessoa pode pedir a exclusão dos dados do pedido.
adminPasseiosRouter.delete(
  "/interesses/:id",
  rota("excluir o interesse", async (req, res) => {
    const id = lerId(req, SEM_INTERESSE);
    const { count } = await prisma.interessePasseio.deleteMany({ where: { id } });

    if (count === 0) throw naoEncontrado(SEM_INTERESSE);

    await auditar(req.usuario!.id, "interesse.excluir", "interesse_passeio", id);

    return res.status(204).end();
  }),
);

export default adminPasseiosRouter;
