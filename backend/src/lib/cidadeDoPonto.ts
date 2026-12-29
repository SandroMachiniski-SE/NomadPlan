import { Prisma, PrismaClient } from "@prisma/client";
import prisma from "./prisma";
import { normalizarNome, separarUf } from "./municipios";

// Liga cada ponto à sua cidade exata (ponto_turistico.codigo_municipio). O ponto guarda o nome da cidade
// em texto, e o nome se repete: há Bom Jesus em cinco estados e Santa Rosa em vários países. Entre as
// cidades com aquele nome, vale a sede mais próxima das coordenadas do ponto. Sem coordenadas, só liga
// quando existe uma única cidade com o nome: um vínculo errado é pior do que nenhum.
//
// O vínculo é derivado do nome e das coordenadas, então não mexe na versão do ponto (bloqueio otimista)
// nem na data de atualização.

type Cliente = PrismaClient | Prisma.TransactionClient;

// Mais longe que isso da sede, o nome igual é coincidência. É folgado porque há municípios enormes na Amazônia.
const DISTANCIA_MAXIMA_DA_SEDE_METROS = 300_000;

async function ligar(quais: Prisma.Sql, cliente: Cliente): Promise<number> {
  const nomes = await cliente.$queryRaw<{ cidade: string }[]>`
    SELECT DISTINCT p.cidade FROM ponto_turistico p WHERE ${quais}
  `;
  let ligados = 0;

  for (const { cidade } of nomes) {
    const { nome, uf } = separarUf(cidade);
    const candidatas = Prisma.sql`
      SELECT m.codigo_ibge, m.geom FROM municipio m
      WHERE m.nome_normalizado = ${normalizarNome(nome)} ${uf ? Prisma.sql`AND m.uf = ${uf}` : Prisma.empty}
    `;

    ligados += await cliente.$executeRaw`
      WITH candidatas AS (${candidatas}),
      escolha AS (
        SELECT p.id, CASE
          WHEN p.geom IS NOT NULL THEN (
            SELECT c.codigo_ibge FROM candidatas c
            WHERE ST_DWithin(c.geom, p.geom, ${DISTANCIA_MAXIMA_DA_SEDE_METROS})
            ORDER BY ST_Distance(c.geom, p.geom), c.codigo_ibge
            LIMIT 1
          )
          WHEN (SELECT COUNT(*) FROM candidatas) = 1 THEN (SELECT c.codigo_ibge FROM candidatas c)
        END AS codigo
        FROM ponto_turistico p
        WHERE p.cidade = ${cidade} AND ${quais}
      )
      UPDATE ponto_turistico alvo SET codigo_municipio = escolha.codigo
      FROM escolha
      WHERE alvo.id = escolha.id AND alvo.codigo_municipio IS DISTINCT FROM escolha.codigo
    `;
  }

  return ligados;
}

/** Refaz o vínculo destes pontos: chamar depois de criar um ponto ou de mudar o nome da cidade ou o local. */
export async function ligarPontosACidade(ids: number[], cliente: Cliente = prisma): Promise<number> {
  return ids.length === 0 ? 0 : ligar(Prisma.sql`p.id = ANY(${ids}::int[])`, cliente);
}

/** Liga os pontos que ainda não têm cidade: todos ou só os que trazem um destes nomes. Devolve quantos ligou. */
export async function ligarPontosSemCidade(cidades?: string[]): Promise<number> {
  return ligar(
    cidades
      ? Prisma.sql`p.codigo_municipio IS NULL AND p.cidade = ANY(${cidades}::text[])`
      : Prisma.sql`p.codigo_municipio IS NULL`,
    prisma,
  );
}
