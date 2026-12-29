import { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { estaAbertoNoHorario } from "./horarios";
import { cidadeDeFora, cidadeDigitada, lugaresDaCidadeDeFora, lugaresDoPais } from "./cidadesDeFora";
import { distanciaMetros } from "./geo";
import { procurarMunicipio } from "./municipios";

// Busca de pontos turísticos (RF08/RF09). Uma única consulta cobre busca por texto,
// filtros, proximidade (PostGIS) e média de avaliações.

export const RAIO_BUSCA_KM_PADRAO = 10;
export const RAIO_BUSCA_KM_MAXIMO = 200;
export const ORDENACOES = ["relevancia", "distancia", "nome", "avaliacao"] as const;

export type Ordenacao = (typeof ORDENACOES)[number];

export interface FiltrosBusca {
  cidade?: string;
  /** Cidade exata de outro país (vale no lugar do nome). */
  codigoCidade?: number;
  /** ISO 3166-1; sem ele, a busca vale para todos os países. */
  pais?: string;
  categoria?: string;
  busca?: string;
  acessibilidade?: string;
  faixaPreco?: string;
  lat?: number;
  lng?: number;
  raioKm: number;
  /**
   * Com `cidade`: traz também os pontos num raio (km) em volta do centro da cidade, e não só os dela.
   * Os da própria cidade vêm primeiro; os dos arredores, do mais perto para o mais longe.
   * Funciona mesmo para cidade sem nenhum ponto cadastrado (o centro vem do município do IBGE).
   */
  arredoresKm?: number;
  limite: number;
  /** Quantos resultados pular (a página seguinte começa em `deslocamento + limite`). */
  deslocamento?: number;
  /** Categorias do gosto de quem busca (os interesses do perfil): vêm primeiro na relevância. */
  preferir?: string[];
  notaMinima?: number;
  abertoAgora?: boolean;
  ordenar?: Ordenacao;
}

export interface PontoBusca {
  id: number;
  nome: string;
  descricao: string | null;
  categoria: string;
  cidade: string;
  /** ISO 3166-1 da cidade; nulo no ponto sem cidade conhecida. */
  pais: string | null;
  endereco: string | null;
  latitude: number | null;
  longitude: number | null;
  faixaPreco: string | null;
  acessibilidade: string | null;
  siteOficial: string | null;
  telefoneContato: string | null;
  horarioFuncionamento: string | null;
  imagemUrl: string | null;
  imagemCredito: string | null;
  status: string;
  seloVerificado: boolean;
  mediaAvaliacao: number | null;
  totalAvaliacoes: number;
  distanciaMetros?: number;
}

export interface ResultadoBusca {
  /** Todos os resultados da busca, não só os desta página. */
  total: number;
  dados: PontoBusca[];
  /** Há mais resultados depois desta página. */
  temMais: boolean;
  /** true quando a resposta veio do cache porque o banco não respondeu a tempo. */
  desatualizado?: boolean;
}

/** Faz % e _ digitados pelo usuário valerem como caracteres comuns no ILIKE. */
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}

function contem(texto: string): string {
  return `%${escaparLike(texto)}%`;
}

/** `coluna ILIKE padrão` sem diferenciar acentos: "iguacu" acha "Iguaçu" e vice-versa. */
function parecido(coluna: Prisma.Sql, padrao: string): Prisma.Sql {
  return Prisma.sql`unaccent(${coluna}) ILIKE unaccent(${padrao})`;
}

function montarOrdenacao(filtros: FiltrosBusca, comCoordenadas: boolean): Prisma.Sql {
  const ordenacao: Ordenacao = filtros.ordenar ?? (comCoordenadas ? "distancia" : "relevancia");

  switch (ordenacao) {
    case "distancia":
      return comCoordenadas
        ? Prisma.sql`"distanciaMetros" ASC, p.nome ASC`
        : Prisma.sql`p.nome ASC`;
    case "avaliacao":
      return Prisma.sql`a.media DESC NULLS LAST, a.total DESC NULLS LAST, p.nome ASC`;
    case "relevancia": {
      const peso = filtros.busca
        ? Prisma.sql`CASE
            WHEN ${parecido(Prisma.sql`p.nome`, `${escaparLike(filtros.busca)}%`)} THEN 0
            WHEN ${parecido(Prisma.sql`p.nome`, contem(filtros.busca))} THEN 1
            ELSE 2
          END,`
        : Prisma.empty;

      // Entre pontos igualmente bem avaliados, vêm primeiro os de cadastro mais completo:
      // com a base importada do OpenStreetMap, muitos ainda não têm foto nem horário.
      const completude = Prisma.sql`(
        CASE WHEN p.imagem_url IS NOT NULL THEN 2 ELSE 0 END
        + CASE WHEN p.horario_funcionamento IS NOT NULL THEN 1 ELSE 0 END
        + CASE WHEN p.site_oficial IS NOT NULL THEN 1 ELSE 0 END
        + CASE WHEN p.acessibilidade IS NOT NULL THEN 1 ELSE 0 END
      )`;

      // Logado, os lugares das categorias do seu gosto vêm primeiro (sem tirar os outros).
      const gosto =
        filtros.preferir && filtros.preferir.length > 0
          ? Prisma.sql`CASE WHEN lower(p.categoria) IN (${Prisma.join(filtros.preferir.map((c) => c.toLowerCase()))}) THEN 0 ELSE 1 END,`
          : Prisma.empty;

      return Prisma.sql`${peso} ${gosto} p.selo_verificado DESC, a.media DESC NULLS LAST, ${completude} DESC, p.nome ASC`;
    }
    default:
      return Prisma.sql`p.nome ASC`;
  }
}

/**
 * Centro da cidade digitada: onde estão os pontos dela (que também diz de qual cidade se fala quando
 * há homônimas) ou, sem pontos, a sede do município no IBGE. Nulo se não for uma cidade conhecida.
 */
export async function centroDaCidade(
  texto: string,
  variantes: string[],
): Promise<{ latitude: number; longitude: number } | null> {
  const municipios = await procurarMunicipio(texto);
  let dosPontos: { latitude: number; longitude: number } | null = null;

  if (variantes.length > 0) {
    const [media] = await prisma.$queryRaw<{ latitude: number | null; longitude: number | null }[]>`
      SELECT AVG(latitude)::float8 AS latitude, AVG(longitude)::float8 AS longitude
      FROM ponto_turistico
      WHERE status = 'PUBLICADO' AND cidade IN (${Prisma.join(variantes)})
        AND latitude IS NOT NULL AND longitude IS NOT NULL
    `;

    if (media?.latitude != null && media.longitude != null) {
      dosPontos = { latitude: media.latitude, longitude: media.longitude };
    }
  }

  if (municipios.length === 0) return dosPontos;
  if (!dosPontos) return { latitude: municipios[0].latitude, longitude: municipios[0].longitude };

  const { latitude: lat, longitude: lng } = dosPontos;
  const sede = municipios.reduce(
    (melhor, atual) =>
      distanciaMetros(lat, lng, atual.latitude, atual.longitude) < distanciaMetros(lat, lng, melhor.latitude, melhor.longitude)
        ? atual
        : melhor,
    municipios[0],
  );

  return { latitude: sede.latitude, longitude: sede.longitude };
}

export async function buscarPontos(filtros: FiltrosBusca): Promise<ResultadoBusca> {
  const comCoordenadas = filtros.lat !== undefined && filtros.lng !== undefined;

  const condicoes: Prisma.Sql[] = [Prisma.sql`p.status = 'PUBLICADO'`];
  // Cidade + arredores: o que a ordenação precisa para pôr a cidade na frente e depois o mais perto.
  let regiao: { naCidade: Prisma.Sql; centro: Prisma.Sql } | null = null;

  if (comCoordenadas) {
    condicoes.push(
      Prisma.sql`p.geom IS NOT NULL`,
      Prisma.sql`ST_DWithin(p.geom, ST_SetSRID(ST_MakePoint(${filtros.lng}, ${filtros.lat}), 4326)::geography, ${filtros.raioKm * 1000})`,
    );
  }

  if (filtros.pais) condicoes.push(lugaresDoPais(filtros.pais));

  const digitada = filtros.cidade ? await cidadeDigitada(filtros.cidade, filtros.pais) : null;
  // O código de um município do Brasil é ignorado aqui: a busca de lá continua pelo nome, com os arredores.
  const deFora = (filtros.codigoCidade !== undefined ? await cidadeDeFora(filtros.codigoCidade) : null) ?? digitada?.deFora ?? null;

  if (deFora) {
    condicoes.push(lugaresDaCidadeDeFora(deFora));
  } else if (filtros.cidade) {
    // "Florianopolis" ou "Joinville, SC" acham a cidade certa; o que não corresponde a uma
    // cidade inteira continua valendo como trecho do nome ("Florian").
    const variantes = digitada!.variantes;

    const naCidade =
      variantes.length > 0
        ? Prisma.sql`(p.cidade IN (${Prisma.join(variantes)}) AND ${lugaresDoPais("BR")})`
        : parecido(Prisma.sql`p.cidade`, contem(filtros.cidade));
    const centro =
      filtros.arredoresKm !== undefined && !comCoordenadas ? await centroDaCidade(filtros.cidade, variantes) : null;

    if (centro) {
      const ponto = Prisma.sql`ST_SetSRID(ST_MakePoint(${centro.longitude}, ${centro.latitude}), 4326)::geography`;

      condicoes.push(Prisma.sql`(${naCidade} OR ST_DWithin(p.geom, ${ponto}, ${filtros.arredoresKm! * 1000}))`);
      regiao = { naCidade, centro: ponto };
    } else {
      condicoes.push(naCidade);
    }
  }
  if (filtros.categoria) condicoes.push(parecido(Prisma.sql`p.categoria`, contem(filtros.categoria)));
  if (filtros.acessibilidade) {
    condicoes.push(parecido(Prisma.sql`p.acessibilidade`, contem(filtros.acessibilidade)));
  }
  if (filtros.faixaPreco) condicoes.push(parecido(Prisma.sql`p.faixa_preco`, contem(filtros.faixaPreco)));
  if (filtros.busca) {
    const padrao = contem(filtros.busca);

    condicoes.push(Prisma.sql`(${parecido(Prisma.sql`p.nome`, padrao)} OR ${parecido(Prisma.sql`p.descricao`, padrao)})`);
  }
  if (filtros.notaMinima !== undefined) {
    condicoes.push(Prisma.sql`COALESCE(a.media, 0) >= ${filtros.notaMinima}`);
  }

  // "Aberto agora" depende do texto livre de horário, que só o código sabe interpretar:
  // busca mais linhas do que o pedido e filtra depois.
  const limiteConsulta = filtros.abertoAgora ? Math.min(filtros.limite * 5, 500) : filtros.limite;
  // Com "aberto agora" o filtro final é feito aqui, então não há como saber o total nem paginar.
  const deslocamento = filtros.abertoAgora ? 0 : (filtros.deslocamento ?? 0);

  const distancia = comCoordenadas
    ? Prisma.sql`, ST_Distance(p.geom, ST_SetSRID(ST_MakePoint(${filtros.lng}, ${filtros.lat}), 4326)::geography) AS "distanciaMetros"`
    : Prisma.empty;

  const deOndeBuscar = Prisma.sql`
    FROM ponto_turistico p
    LEFT JOIN (
      SELECT id_ponto, AVG(nota)::float8 AS media, COUNT(*)::int AS total
      FROM avaliacao
      WHERE status = 'APROVADA'
      GROUP BY id_ponto
    ) a ON a.id_ponto = p.id
    WHERE ${Prisma.join(condicoes, " AND ")}
  `;

  const ordemDaRegiao = regiao
    ? Prisma.sql`CASE WHEN ${regiao.naCidade} THEN 0 ELSE 1 END,
      CASE WHEN ${regiao.naCidade} THEN 0 ELSE ST_Distance(p.geom, ${regiao.centro}) END, `
    : Prisma.empty;

  const linhas = await prisma.$queryRaw<(PontoBusca & { totalGeral: number; fuso: string | null })[]>`
    SELECT
      p.id, p.nome, p.descricao, p.categoria, p.cidade, p.endereco, p.latitude, p.longitude,
      p.faixa_preco AS "faixaPreco", p.acessibilidade, p.site_oficial AS "siteOficial",
      p.telefone_contato AS "telefoneContato", p.horario_funcionamento AS "horarioFuncionamento",
      p.imagem_url AS "imagemUrl", p.imagem_credito AS "imagemCredito", p.status::text AS status, p.selo_verificado AS "seloVerificado",
      a.media AS "mediaAvaliacao", COALESCE(a.total, 0) AS "totalAvaliacoes",
      (SELECT m.fuso FROM municipio m WHERE m.codigo_ibge = p.codigo_municipio) AS fuso,
      (SELECT m.pais FROM municipio m WHERE m.codigo_ibge = p.codigo_municipio) AS pais,
      COUNT(*) OVER()::int AS "totalGeral"
      ${distancia}
    ${deOndeBuscar}
    ORDER BY ${ordemDaRegiao}${montarOrdenacao(filtros, comCoordenadas)}, p.id ASC
    LIMIT ${limiteConsulta}
    OFFSET ${deslocamento}
  `;

  const agora = new Date();

  const dados = (
    filtros.abertoAgora
      ? linhas.filter((linha) => estaAbertoNoHorario(linha.horarioFuncionamento, agora, linha.fuso ?? undefined))
      : linhas
  )
    .slice(0, filtros.limite)
    .map(({ totalGeral: _total, fuso: _fuso, ...linha }) => ({
      ...linha,
      totalAvaliacoes: Number(linha.totalAvaliacoes),
      ...(linha.distanciaMetros !== undefined ? { distanciaMetros: Number(linha.distanciaMetros) } : {}),
    }));

  if (filtros.abertoAgora) {
    return { total: dados.length, dados, temMais: false };
  }

  // Página depois do fim não traz linhas (nem o total junto): conta à parte.
  const total =
    linhas.length > 0
      ? Number(linhas[0].totalGeral)
      : deslocamento === 0
        ? 0
        : (await prisma.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS total ${deOndeBuscar}`)[0].total;

  return { total, dados, temMais: deslocamento + dados.length < total };
}

// AF02: se a busca demorar demais ou o banco falhar, devolve o último resultado igual
// (se houver, e ainda recente) marcado como desatualizado, em vez de só dar erro.

export class ErroTempoEsgotado extends Error {
  constructor() {
    super("A busca excedeu o tempo limite.");
  }
}

interface OpcoesBuscador {
  executar: (filtros: FiltrosBusca) => Promise<ResultadoBusca>;
  tempoLimiteMs: number;
  validadeCacheMs?: number;
  maxEntradas?: number;
  agora?: () => number;
}

export function criarBuscador(opcoes: OpcoesBuscador) {
  const validade = opcoes.validadeCacheMs ?? 5 * 60 * 1000;
  const maxEntradas = opcoes.maxEntradas ?? 200;
  const agora = opcoes.agora ?? Date.now;
  const cache = new Map<string, { valor: ResultadoBusca; em: number }>();

  return async function buscar(filtros: FiltrosBusca): Promise<ResultadoBusca> {
    const chave = JSON.stringify(
      Object.entries(filtros)
        .filter(([, valor]) => valor !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
    );

    let temporizador: NodeJS.Timeout | undefined;

    try {
      const resultado = await Promise.race([
        opcoes.executar(filtros),
        new Promise<never>((_, rejeitar) => {
          temporizador = setTimeout(() => rejeitar(new ErroTempoEsgotado()), opcoes.tempoLimiteMs);
        }),
      ]);

      cache.delete(chave);
      cache.set(chave, { valor: resultado, em: agora() });

      if (cache.size > maxEntradas) {
        const maisAntiga = cache.keys().next().value;
        if (maisAntiga !== undefined) cache.delete(maisAntiga);
      }

      return resultado;
    } catch (erro) {
      const guardado = cache.get(chave);

      if (guardado && agora() - guardado.em < validade) {
        return { ...guardado.valor, desatualizado: true };
      }

      throw erro;
    } finally {
      if (temporizador) clearTimeout(temporizador);
    }
  };
}

export const buscarComFallback = criarBuscador({
  executar: buscarPontos,
  tempoLimiteMs: Number(process.env.BUSCA_TIMEOUT_MS) || 5000,
});
