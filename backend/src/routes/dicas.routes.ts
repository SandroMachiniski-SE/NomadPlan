import { Router } from "express";
import { Prisma, StatusPonto, StatusPublicacao } from "@prisma/client";
import { z } from "zod";
import prisma from "../lib/prisma";
import { autenticarOpcional } from "../middleware/auth";
import { papelNoRoteiro } from "../lib/colaboracao";
import { idSchema, ler, lerId, naoEncontrado, rota, simOuNao } from "../lib/requisicao";
import { dicaPublica, idsComTexto, ORDEM_DAS_DICAS, selecaoDaDica } from "../lib/vitrine";

// Leitura das dicas publicadas. Quem escreve é o administrador, em adminDicas.routes.ts.

const dicasRouter = Router();

const listaSchema = z.object({
  busca: z.string().trim().max(120).optional(),
  pontoId: idSchema.optional(),
  roteiroId: idSchema.optional(),
  comPonto: simOuNao,
  destaque: simOuNao,
  limite: z.coerce.number().int().min(1).max(60).default(24),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
});

/**
 * Dicas de um roteiro, agrupadas pelo ponto de cada parada, e as ligadas ao próprio roteiro. As paradas de
 * um roteiro privado são de quem participa dele: para os outros, ele não existe.
 */
async function dicasDoRoteiro(idRoteiro: number, idUsuario: number | undefined) {
  const roteiro = await prisma.roteiro.findUnique({
    where: { id: idRoteiro },
    select: { publico: true, itens: { where: { idPonto: { not: null } }, select: { idPonto: true } } },
  });
  const podeVer = roteiro && (roteiro.publico || (idUsuario && (await papelNoRoteiro(idRoteiro, idUsuario))));

  if (!podeVer) throw naoEncontrado("Roteiro não encontrado.");

  const idsDosPontos = roteiro.itens.map((item) => item.idPonto as number);
  const dicas = await prisma.dica.findMany({
    where: {
      status: StatusPublicacao.PUBLICADO,
      OR: [{ idRoteiro }, { idPonto: { in: idsDosPontos }, ponto: { status: StatusPonto.PUBLICADO } }],
    },
    orderBy: ORDEM_DAS_DICAS,
    select: { ...selecaoDaDica, idRoteiro: true },
  });

  const porPonto = new Map<number, ReturnType<typeof dicaPublica>[]>();
  const doRoteiro: ReturnType<typeof dicaPublica>[] = [];

  for (const { idRoteiro: roteiroDaDica, ...selecionada } of dicas) {
    const dica = dicaPublica(selecionada);

    if (dica.ponto && idsDosPontos.includes(dica.ponto.id)) {
      porPonto.set(dica.ponto.id, [...(porPonto.get(dica.ponto.id) ?? []), dica]);
    } else if (roteiroDaDica === idRoteiro) {
      doRoteiro.push(dica);
    }
  }

  return { total: dicas.length, dados: [...porPonto].map(([idPonto, lista]) => ({ idPonto, dicas: lista })), doRoteiro };
}

dicasRouter.get(
  "/",
  autenticarOpcional,
  rota("listar as dicas", async (req, res) => {
    const filtros = ler(listaSchema, req.query, "Filtros inválidos.");

    if (filtros.roteiroId) return res.json(await dicasDoRoteiro(filtros.roteiroId, req.usuario?.id));

    const where: Prisma.DicaWhereInput = {
      status: StatusPublicacao.PUBLICADO,
      ...(filtros.destaque === undefined ? {} : { destaque: filtros.destaque }),
      ...(filtros.busca ? { id: { in: await idsComTexto("dica", ["titulo", "anotacao"], filtros.busca) } } : {}),
      ...(filtros.pontoId || filtros.comPonto
        ? { ponto: { status: StatusPonto.PUBLICADO, ...(filtros.pontoId ? { id: filtros.pontoId } : {}) } }
        : {}),
    };

    const [total, dicas] = await Promise.all([
      prisma.dica.count({ where }),
      prisma.dica.findMany({
        where,
        orderBy: ORDEM_DAS_DICAS,
        skip: (filtros.pagina - 1) * filtros.limite,
        take: filtros.limite,
        select: selecaoDaDica,
      }),
    ]);

    return res.json({ total, dados: dicas.map(dicaPublica) });
  }),
);

dicasRouter.get(
  "/:id",
  rota("buscar a dica", async (req, res) => {
    const id = lerId(req, "Dica não encontrada.");
    const dica = await prisma.dica.findFirst({ where: { id, status: StatusPublicacao.PUBLICADO }, select: selecaoDaDica });

    if (!dica) throw naoEncontrado("Dica não encontrada.");

    return res.json(dicaPublica(dica));
  }),
);

export default dicasRouter;
