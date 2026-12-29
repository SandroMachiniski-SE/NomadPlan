import { Prisma, StatusPonto } from "@prisma/client";
import prisma from "./prisma";
import { PAISES } from "./cidadesAmericaDoSul";
import { normalizarNome } from "./municipios";
import { variantesDaCidade } from "./cidades";

// Cidades dos outros países da América do Sul. Elas são sempre tratadas pelo código (e não pelo nome):
// há Buenos Aires na Argentina, na Colômbia e no Peru, e Santa Rosa em quase todos.

export interface CidadeDeFora {
  codigoIbge: number;
  cidade: string;
  /** ISO 3166-1: "AR", "PE". */
  pais: string;
  regiao: string | null;
  fuso: string | null;
  latitude: number;
  longitude: number;
  populacao: number | null;
}

/** Siglas aceitas nas rotas: o Brasil e os países de PAISES. */
export const SIGLAS_DOS_PAISES = ["BR", ...Object.keys(PAISES)] as [string, ...string[]];

// Como se escreve em português o que o GeoNames traz no idioma local.
const NOMES_EM_PORTUGUES: Record<string, string> = {
  assuncao: "asuncion",
  montevideu: "montevideo",
  caiena: "cayenne",
  cuzco: "cusco",
  "machu picchu": "machupicchu",
  "aguas calientes": "machupicchu",
  "cidade do leste": "ciudad del este",
  "colonia do sacramento": "colonia del sacramento",
  "porto iguacu": "puerto iguazu",
  "santa cruz de la serra": "santa cruz de la sierra",
  "cartagena das indias": "cartagena",
  "cartagena de indias": "cartagena",
};

const COLUNAS = Prisma.sql`m.codigo_ibge AS "codigoIbge", m.nome AS cidade, m.pais, m.regiao, m.fuso, m.latitude, m.longitude, m.populacao`;

// O GeoNames escreve a região em inglês: "Cuzco Department" → "Cuzco".
function semTipoDaRegiao(cidade: CidadeDeFora): CidadeDeFora {
  return { ...cidade, regiao: cidade.regiao?.replace(/ (department|province|region)$/i, "") ?? null };
}

export async function cidadeDeFora(codigo: number): Promise<CidadeDeFora | null> {
  const [cidade] = await prisma.$queryRaw<CidadeDeFora[]>`
    SELECT ${COLUNAS} FROM municipio m WHERE m.codigo_ibge = ${codigo} AND m.pais <> 'BR'
  `;

  return cidade ? semTipoDaRegiao(cidade) : null;
}

/** Cidades do país com o texto no começo de alguma palavra do nome ("bariloche"); as maiores vêm primeiro. */
export async function buscarCidadesDoPais(pais: string, texto: string, limite = 10): Promise<CidadeDeFora[]> {
  const digitado = normalizarNome(texto);
  const nome = NOMES_EM_PORTUGUES[digitado] ?? digitado;
  const trecho = nome.replace(/[\\%_]/g, "\\$&");

  return (
    await prisma.$queryRaw<CidadeDeFora[]>`
      SELECT ${COLUNAS} FROM municipio m
      WHERE m.pais = ${pais} AND m.pais <> 'BR'
        AND (m.nome_normalizado LIKE ${`${trecho}%`} OR m.nome_normalizado LIKE ${`% ${trecho}%`})
      ORDER BY (m.nome_normalizado = ${nome}) DESC, m.populacao DESC NULLS LAST, m.nome, m.codigo_ibge
      LIMIT ${limite}
    `
  ).map(semTipoDaRegiao);
}

const HABITANTES_DE_METROPOLE = 1_000_000;

/** Até onde vão os lugares da cidade, a partir do centro. */
export function raioDaCidadeKm(cidade: Pick<CidadeDeFora, "populacao">): number {
  return (cidade.populacao ?? 0) >= HABITANTES_DE_METROPOLE ? 15 : 10;
}

/**
 * Condição SQL (sobre `ponto_turistico p`) dos lugares da cidade: os ligados a ela e os do mesmo país
 * dentro do raio, que podem ter entrado com o nome da cidade vizinha.
 */
export function lugaresDaCidadeDeFora(cidade: CidadeDeFora): Prisma.Sql {
  return Prisma.sql`(p.codigo_municipio = ${cidade.codigoIbge} OR (
    ST_DWithin(p.geom, ST_SetSRID(ST_MakePoint(${cidade.longitude}, ${cidade.latitude}), 4326)::geography, ${raioDaCidadeKm(cidade) * 1000})
    AND EXISTS (SELECT 1 FROM municipio m WHERE m.codigo_ibge = p.codigo_municipio AND m.pais = ${cidade.pais})
  ))`;
}

/** Condição SQL dos lugares de um país. O ponto sem cidade conhecida é do Brasil (os de fora entram já ligados). */
export function lugaresDoPais(pais: string): Prisma.Sql {
  return pais === "BR"
    ? Prisma.sql`NOT EXISTS (SELECT 1 FROM municipio m WHERE m.codigo_ibge = p.codigo_municipio AND m.pais <> 'BR')`
    : Prisma.sql`EXISTS (SELECT 1 FROM municipio m WHERE m.codigo_ibge = p.codigo_municipio AND m.pais = ${pais})`;
}

/** Quantos lugares para visitar (hospedagem não conta) a cidade já tem. */
export async function contarLugaresDaCidadeDeFora(cidade: CidadeDeFora): Promise<number> {
  const [{ total }] = await prisma.$queryRaw<{ total: number }[]>`
    SELECT COUNT(*)::int AS total FROM ponto_turistico p
    WHERE p.status = 'PUBLICADO' AND p.categoria <> 'Hospedagem' AND ${lugaresDaCidadeDeFora(cidade)}
  `;

  return total;
}

export async function idsDosLugaresDaCidadeDeFora(cidade: CidadeDeFora): Promise<number[]> {
  const linhas = await prisma.$queryRaw<{ id: number }[]>`
    SELECT p.id FROM ponto_turistico p WHERE p.status = 'PUBLICADO' AND ${lugaresDaCidadeDeFora(cidade)}
  `;

  return linhas.map((l) => l.id);
}

/**
 * De que cidade fala o nome digitado, entre as que já têm pontos: os nomes gravados no Brasil ou, se
 * nenhum ponto brasileiro tem esse nome, a cidade de fora com mais pontos. Assim "Santa Rosa" não
 * mistura lugares de dois países e "Cusco" funciona sem escolher o país. Com `pais`,
 * vale a cidade de lá.
 */
export async function cidadeDigitada(texto: string, pais?: string): Promise<{ variantes: string[]; deFora: CidadeDeFora | null }> {
  const variantes = await variantesDaCidade(texto);

  if (variantes.length === 0) return { variantes, deFora: null };

  const grupos = await prisma.$queryRaw<{ codigo: number | null; pais: string }[]>`
    SELECT CASE WHEN m.pais <> 'BR' THEN m.codigo_ibge END AS codigo, COALESCE(m.pais, 'BR') AS pais
    FROM ponto_turistico p LEFT JOIN municipio m ON m.codigo_ibge = p.codigo_municipio
    WHERE p.status = ${StatusPonto.PUBLICADO}::"StatusPonto" AND p.cidade IN (${Prisma.join(variantes)})
    GROUP BY 1, 2
    ORDER BY COUNT(*) DESC, 1
  `;

  const escolhido = (pais && grupos.find((g) => g.pais === pais)) || grupos.find((g) => g.pais === "BR") || grupos[0];

  return { variantes, deFora: escolhido?.codigo ? await cidadeDeFora(escolhido.codigo) : null };
}

