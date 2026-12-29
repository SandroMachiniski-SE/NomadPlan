import { Prisma, StatusPonto, StatusPublicacao } from "@prisma/client";
import prisma from "./prisma";
import { escaparLike } from "./buscaPontos";

// O que as rotas públicas de dicas e passeios mostram. Tudo o que sai para o público passa por aqui.

const VERBO_DO_STATUS: Record<StatusPublicacao, string> = {
  PUBLICADO: "publicar",
  ARQUIVADO: "arquivar",
  RASCUNHO: "voltar_a_rascunho",
};

/** Nome da ação no log de auditoria: "dica.publicar", "passeio.arquivar"... */
export const acaoDoStatus = (entidade: string, status: StatusPublicacao) => `${entidade}.${VERBO_DO_STATUS[status]}`;

/** Ids da tabela em que alguma das colunas contém o texto, sem ligar para acentos nem maiúsculas. */
export async function idsComTexto(tabela: "dica" | "passeio", colunas: string[], texto: string): Promise<number[]> {
  const padrao = `%${escaparLike(texto)}%`;
  const condicoes = colunas.map((coluna) => Prisma.sql`unaccent(${Prisma.raw(`"${coluna}"`)}) ILIKE unaccent(${padrao})`);
  const linhas = await prisma.$queryRaw<{ id: number }[]>`
    SELECT id FROM ${Prisma.raw(`"${tabela}"`)} WHERE ${Prisma.join(condicoes, " OR ")}
  `;

  return linhas.map((linha) => linha.id);
}

export const selecaoDaDica = {
  id: true,
  titulo: true,
  anotacao: true,
  linkInstagram: true,
  perfilOrigem: true,
  imagemUrl: true,
  imagemCredito: true,
  destaque: true,
  dataCriacao: true,
  ponto: { select: { id: true, nome: true, cidade: true, categoria: true, status: true } },
  roteiro: { select: { nome: true, publico: true, slugPublico: true } },
} satisfies Prisma.DicaSelect;

type DicaSelecionada = Prisma.DicaGetPayload<{ select: typeof selecaoDaDica }>;

/** O ponto só acompanha a dica enquanto está publicado, e o roteiro, enquanto o dono o compartilha. */
export function dicaPublica({ ponto, roteiro, ...dica }: DicaSelecionada) {
  return {
    ...dica,
    ponto: ponto?.status === StatusPonto.PUBLICADO ? { id: ponto.id, nome: ponto.nome, cidade: ponto.cidade, categoria: ponto.categoria } : null,
    roteiro: roteiro?.publico && roteiro.slugPublico ? { nome: roteiro.nome, slug: roteiro.slugPublico } : null,
  };
}

export const ORDEM_DAS_DICAS = [{ destaque: "desc" }, { id: "desc" }] satisfies Prisma.DicaOrderByWithRelationInput[];

/** Do parceiro, só o nome é público. */
export const selecaoDoPasseio = {
  id: true,
  titulo: true,
  resumo: true,
  descricao: true,
  destino: true,
  duracaoDias: true,
  duracaoTexto: true,
  precoDesdeCentavos: true,
  precoObservacao: true,
  etiquetas: true,
  incluso: true,
  naoIncluso: true,
  organizadorTexto: true,
  imagemUrl: true,
  imagemCredito: true,
  imagemFonte: true,
  destaque: true,
  parceiro: { select: { id: true, nome: true } },
} satisfies Prisma.PasseioSelect;

/** Desativar o parceiro tira os passeios dele do ar. */
export const passeioNoAr = {
  status: StatusPublicacao.PUBLICADO,
  parceiro: { ativo: true },
} satisfies Prisma.PasseioWhereInput;
