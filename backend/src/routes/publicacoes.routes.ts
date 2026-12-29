import { Router, Request, Response, NextFunction } from "express";
import { Prisma, StatusPonto, TipoConta, TipoPublicacao } from "@prisma/client";
import { z } from "zod";
import prisma from "../lib/prisma";
import { autenticar, autorizar } from "../middleware/auth";
import { receberImagem, caminhoPublicoImagem } from "../middleware/upload";
import { removerArquivoLocal, removerArquivoPublico } from "../lib/arquivos";
import { registrarAuditoria } from "../lib/auditoria";

// Blog da página inicial: dicas e roteiros prontos. Ler é público; escrever é da moderação.

const publicacoesRouter = Router();

const TIPOS_MODERADORES = [TipoConta.MODERADOR, TipoConta.ADMIN] as const;
const moderacao = [autenticar, autorizar(...TIPOS_MODERADORES)];
const PALAVRAS_POR_MINUTO = 200;

const idSchema = z.coerce.number().int().positive().max(2_147_483_647);

const campos = {
  tipo: z.nativeEnum(TipoPublicacao),
  titulo: z.string().trim().min(1).max(160),
  resumo: z.string().trim().min(1).max(240),
  texto: z.string().trim().min(1).max(20_000),
  idRoteiro: z.number().int().positive().max(2_147_483_647).nullable().optional(),
  publicada: z.boolean().optional(),
};
const criarSchema = z.object(campos);
const editarSchema = z.object(campos).partial();

// Só o que a leitura de um roteiro pronto precisa: nada de notas, custos ou orçamento.
const paradasVisiveis = {
  where: { OR: [{ idPonto: null }, { ponto: { status: StatusPonto.PUBLICADO } }] },
  orderBy: [{ dia: "asc" }, { pernoite: "asc" }, { ordem: "asc" }],
  select: {
    id: true,
    idPonto: true,
    dia: true,
    ordem: true,
    titulo: true,
    periodo: true,
    pernoite: true,
    observacao: true,
    latitude: true,
    longitude: true,
    ponto: {
      select: { id: true, nome: true, categoria: true, cidade: true, imagemUrl: true, latitude: true, longitude: true },
    },
  },
} satisfies Prisma.Roteiro$itensArgs;

const comRoteiro = {
  roteiro: { select: { cidade: true, itens: paradasVisiveis } },
} satisfies Prisma.PublicacaoInclude;

type PublicacaoComRoteiro = Prisma.PublicacaoGetPayload<{ include: typeof comRoteiro }>;

function resumoDe(p: PublicacaoComRoteiro) {
  const itens = p.roteiro?.itens ?? [];

  return {
    id: p.id,
    tipo: p.tipo,
    titulo: p.titulo,
    resumo: p.resumo,
    imagemUrl: p.imagemUrl,
    publicada: p.publicadaEm !== null,
    publicadaEm: p.publicadaEm,
    cidade: p.roteiro?.cidade ?? null,
    dias: itens.reduce((maior, item) => Math.max(maior, item.dia), 0),
    paradas: itens.length,
    minutosDeLeitura: Math.max(1, Math.ceil(p.texto.split(/\s+/).length / PALAVRAS_POR_MINUTO)),
  };
}

const paraLeitura = (p: PublicacaoComRoteiro) => ({
  ...resumoDe(p),
  texto: p.texto,
  roteiro: p.roteiro ? { cidade: p.roteiro.cidade, paradas: p.roteiro.itens } : null,
});

const naoEncontrada = (res: Response) => res.status(404).json({ erro: "Publicação não encontrada." });

function falha(res: Response, contexto: string, error: unknown) {
  console.error(`Erro ao ${contexto}:`, error);

  return res.status(500).json({ erro: `Erro interno ao ${contexto}.` });
}

/** Carrega a publicação do endereço em `res.locals.publicacao`, ou responde 404. */
async function carregar(req: Request, res: Response, next: NextFunction) {
  try {
    const id = idSchema.safeParse(req.params.id);
    const publicacao = id.success ? await prisma.publicacao.findUnique({ where: { id: id.data }, include: comRoteiro }) : null;

    if (!publicacao) return naoEncontrada(res);

    res.locals.publicacao = publicacao;

    return next();
  } catch (error) {
    return falha(res, "buscar a publicação", error);
  }
}

const roteiroEhDe = async (idRoteiro: number, idUsuario: number) =>
  (await prisma.roteiro.count({ where: { id: idRoteiro, idUsuario } })) > 0;

const SEM_ROTEIRO = "Um roteiro pronto precisa de um dos seus roteiros anexado.";

publicacoesRouter.get("/", async (_req: Request, res: Response) => {
  try {
    const publicacoes = await prisma.publicacao.findMany({
      where: { publicadaEm: { not: null } },
      orderBy: [{ publicadaEm: "desc" }, { id: "desc" }],
      take: 60,
      include: comRoteiro,
    });

    return res.json({ dados: publicacoes.map(resumoDe) });
  } catch (error) {
    return falha(res, "listar as publicações", error);
  }
});

publicacoesRouter.get("/moderacao", ...moderacao, async (_req: Request, res: Response) => {
  try {
    const publicacoes = await prisma.publicacao.findMany({ orderBy: { id: "desc" }, include: comRoteiro });

    return res.json({
      dados: publicacoes.map((p) => ({ ...resumoDe(p), texto: p.texto, idRoteiro: p.idRoteiro })),
    });
  } catch (error) {
    return falha(res, "listar as publicações", error);
  }
});

publicacoesRouter.get("/:id", carregar, (_req: Request, res: Response) => {
  const publicacao = res.locals.publicacao as PublicacaoComRoteiro;

  return publicacao.publicadaEm ? res.json(paraLeitura(publicacao)) : naoEncontrada(res);
});

publicacoesRouter.post("/", ...moderacao, async (req: Request, res: Response) => {
  try {
    const dados = criarSchema.safeParse(req.body);

    if (!dados.success) {
      return res.status(400).json({ erro: "Preencha título, resumo e texto.", detalhes: dados.error.flatten() });
    }

    const { publicada, ...publicacao } = dados.data;
    const idRoteiro = publicacao.tipo === TipoPublicacao.ROTEIRO ? (publicacao.idRoteiro ?? null) : null;

    if (publicacao.tipo === TipoPublicacao.ROTEIRO) {
      if (!idRoteiro) return res.status(400).json({ erro: SEM_ROTEIRO });
      if (!(await roteiroEhDe(idRoteiro, req.usuario!.id))) {
        return res.status(404).json({ erro: "Roteiro não encontrado." });
      }
    }

    const criada = await prisma.publicacao.create({
      data: { ...publicacao, idRoteiro, idAutor: req.usuario!.id, publicadaEm: publicada ? new Date() : null },
      include: comRoteiro,
    });

    await registrarAuditoria({ idUsuario: req.usuario!.id, acao: "criar_publicacao", entidade: "publicacao", idEntidade: criada.id });

    return res.status(201).json(paraLeitura(criada));
  } catch (error) {
    return falha(res, "criar a publicação", error);
  }
});

publicacoesRouter.patch("/:id", ...moderacao, carregar, async (req: Request, res: Response) => {
  try {
    const atual = res.locals.publicacao as PublicacaoComRoteiro;
    const dados = editarSchema.safeParse(req.body);

    if (!dados.success) {
      return res.status(400).json({ erro: "Dados da publicação inválidos.", detalhes: dados.error.flatten() });
    }

    const { publicada, idRoteiro: pedido, ...mudancas } = dados.data;
    const tipo = mudancas.tipo ?? atual.tipo;
    let idRoteiro: number | null = null;

    if (tipo === TipoPublicacao.ROTEIRO) {
      idRoteiro = pedido === undefined ? atual.idRoteiro : pedido;

      // Manter o roteiro que já estava é livre; trocar exige que o novo seja de quem está editando.
      if (pedido && pedido !== atual.idRoteiro && !(await roteiroEhDe(pedido, req.usuario!.id))) {
        return res.status(404).json({ erro: "Roteiro não encontrado." });
      }
      if (!idRoteiro && publicada !== false) return res.status(400).json({ erro: SEM_ROTEIRO });
    }

    const editada = await prisma.publicacao.update({
      where: { id: atual.id },
      data: {
        ...mudancas,
        idRoteiro,
        ...(publicada === undefined ? {} : { publicadaEm: publicada ? (atual.publicadaEm ?? new Date()) : null }),
      },
      include: comRoteiro,
    });

    await registrarAuditoria({ idUsuario: req.usuario!.id, acao: "editar_publicacao", entidade: "publicacao", idEntidade: atual.id });

    return res.json(paraLeitura(editada));
  } catch (error) {
    return falha(res, "editar a publicação", error);
  }
});

publicacoesRouter.delete("/:id", ...moderacao, carregar, async (req: Request, res: Response) => {
  try {
    const publicacao = res.locals.publicacao as PublicacaoComRoteiro;

    await prisma.publicacao.delete({ where: { id: publicacao.id } });
    await removerArquivoPublico(publicacao.imagemUrl);
    await registrarAuditoria({ idUsuario: req.usuario!.id, acao: "excluir_publicacao", entidade: "publicacao", idEntidade: publicacao.id });

    return res.status(204).end();
  } catch (error) {
    return falha(res, "excluir a publicação", error);
  }
});

publicacoesRouter.post(
  "/:id/imagem",
  ...moderacao,
  carregar,
  receberImagem("imagem", "publicacoes"),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ erro: "Nenhuma imagem enviada." });
      }

      const publicacao = res.locals.publicacao as PublicacaoComRoteiro;
      const imagemUrl = caminhoPublicoImagem(req.file, "publicacoes");

      try {
        await prisma.publicacao.update({ where: { id: publicacao.id }, data: { imagemUrl } });
      } catch (erro) {
        await removerArquivoLocal(req.file.path);
        throw erro;
      }

      await removerArquivoPublico(publicacao.imagemUrl);

      return res.json({ imagemUrl });
    } catch (error) {
      return falha(res, "enviar a imagem", error);
    }
  },
);

// "Usar este roteiro": copia os dias e as paradas para a conta de quem está lendo.
publicacoesRouter.post("/:id/usar", autenticar, carregar, async (req: Request, res: Response) => {
  try {
    const publicacao = res.locals.publicacao as PublicacaoComRoteiro;

    if (!publicacao.publicadaEm) return naoEncontrada(res);

    const paradas = publicacao.roteiro?.itens ?? [];

    if (publicacao.tipo !== TipoPublicacao.ROTEIRO || paradas.length === 0) {
      return res.status(400).json({ erro: "Esta publicação não tem um roteiro para usar." });
    }

    const copia = await prisma.roteiro.create({
      data: {
        nome: publicacao.titulo,
        descricao: publicacao.resumo,
        cidade: publicacao.roteiro!.cidade,
        idUsuario: req.usuario!.id,
        itens: { create: paradas.map(({ id: _id, ponto: _ponto, ...parada }) => parada) },
      },
      select: { id: true },
    });

    return res.status(201).json(copia);
  } catch (error) {
    return falha(res, "copiar o roteiro", error);
  }
});

export default publicacoesRouter;
