import { AGENTE } from "./baixarCidade";
import { normalizarCidade } from "./cidades";

// Busca de municípios brasileiros pelo nome, no Nominatim (a busca de endereços do
// OpenStreetMap), para o usuário escolher qualquer cidade do país. A política de uso do
// serviço público pede: identificar-se (User-Agent), no máximo 1 consulta por segundo e
// guardar as respostas. Por isso as consultas entram em fila com intervalo e os
// resultados ficam em memória por um tempo.

const NOMINATIM_URL = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org/search";
const INTERVALO_ENTRE_CONSULTAS_MS = 1100;
const VALIDADE_DO_CACHE_MS = 60 * 60 * 1000;
const MAXIMO_NO_CACHE = 500;
const TEMPO_LIMITE_MS = 8000;

export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

export interface CidadeEncontrada {
  cidade: string;
  uf: string;
  latitude: number;
  longitude: number;
}

interface ResultadoNominatim {
  lat?: string;
  lon?: string;
  name?: string;
  category?: string;
  type?: string;
  addresstype?: string;
  address?: Record<string, string>;
}

const TIPOS_DE_MUNICIPIO = new Set(["city", "town", "village", "municipality"]);

/** Fica só com os municípios do Brasil (sem bairros, distritos nem ruas) e sem repetições. */
export function cidadesDoNominatim(resultados: ResultadoNominatim[]): CidadeEncontrada[] {
  const vistas = new Set<string>();
  const cidades: CidadeEncontrada[] = [];

  for (const r of resultados) {
    const uf = /^BR-([A-Z]{2})$/.exec(r.address?.["ISO3166-2-lvl4"] ?? "")?.[1];
    const latitude = Number(r.lat);
    const longitude = Number(r.lon);
    const nome = r.name?.trim();

    if (
      !uf ||
      !nome ||
      r.address?.country_code !== "br" ||
      r.category !== "boundary" ||
      r.type !== "administrative" ||
      !TIPOS_DE_MUNICIPIO.has(r.addresstype ?? "") ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      continue;
    }

    const chave = `${normalizarCidade(nome)}|${uf}`;

    if (vistas.has(chave)) {
      continue;
    }

    vistas.add(chave);
    cidades.push({ cidade: nome, uf, latitude, longitude });
  }

  return cidades;
}

export class ErroGeocodificacao extends Error {}

const cache = new Map<string, { guardadoEm: number; valor: CidadeEncontrada[] }>();
let fila: Promise<unknown> = Promise.resolve();
let ultimaConsultaEm = 0;

/** Executa uma consulta por vez, com o intervalo que o serviço público exige. */
function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const resultado = fila.then(async () => {
    const espera = ultimaConsultaEm + INTERVALO_ENTRE_CONSULTAS_MS - Date.now();

    if (espera > 0) {
      await new Promise((resolver) => setTimeout(resolver, espera));
    }

    ultimaConsultaEm = Date.now();

    return tarefa();
  });

  fila = resultado.catch(() => undefined);

  return resultado;
}

/** Uma consulta ao Nominatim, na fila e com tempo limite. Falha de rede ou resposta de erro: ErroGeocodificacao. */
function consultarNominatim(parametros: Record<string, string>): Promise<ResultadoNominatim[]> {
  return naFila(async () => {
    const url = new URL(NOMINATIM_URL);
    url.search = new URLSearchParams(parametros).toString();

    let resposta: Response;

    try {
      resposta = await fetch(url, {
        headers: { "User-Agent": AGENTE, Accept: "application/json" },
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      });
    } catch (erro) {
      throw new ErroGeocodificacao(`Falha ao consultar o Nominatim: ${erro instanceof Error ? erro.message : erro}`);
    }

    if (!resposta.ok) {
      throw new ErroGeocodificacao(`O Nominatim respondeu ${resposta.status}.`);
    }

    return (await resposta.json()) as ResultadoNominatim[];
  });
}

/** Guarda no cache, tirando a entrada mais antiga quando ele está cheio. */
function guardar<T>(memoria: Map<string, { guardadoEm: number; valor: T }>, chave: string, valor: T): void {
  if (memoria.size >= MAXIMO_NO_CACHE) {
    memoria.delete(memoria.keys().next().value as string);
  }

  memoria.set(chave, { guardadoEm: Date.now(), valor });
}

export async function buscarCidadesNoBrasil(texto: string): Promise<CidadeEncontrada[]> {
  const chave = normalizarCidade(texto);
  const guardado = cache.get(chave);

  if (guardado && Date.now() - guardado.guardadoEm < VALIDADE_DO_CACHE_MS) {
    return guardado.valor;
  }

  const cidades = cidadesDoNominatim(
    await consultarNominatim({
      q: texto,
      countrycodes: "br",
      format: "jsonv2",
      addressdetails: "1",
      limit: "10",
      "accept-language": "pt-BR",
      featuretype: "settlement",
    }),
  );

  guardar(cache, chave, cidades);

  return cidades;
}

export interface EnderecoEncontrado {
  latitude: number;
  longitude: number;
  /** Texto curto para conferir: "Rua do Príncipe, 123, Centro, Joinville/SC". */
  descricao: string;
}

/**
 * O primeiro resultado do Brasil, com coordenadas, que fica na cidade pedida (e na UF, quando a
 * pessoa a informou). A mesma rua em outra cidade, ou numa cidade de mesmo nome em outro estado,
 * não serve: pôr o ponto no lugar errado é pior do que pedir para marcar no mapa.
 */
export function enderecoDoNominatim(
  resultados: ResultadoNominatim[],
  cidade: string,
  ufPedida: string | null = null,
): EnderecoEncontrado | null {
  const alvo = normalizarCidade(cidade);

  for (const r of resultados) {
    const endereco = r.address ?? {};
    const cidadeDoResultado = endereco.city ?? endereco.town ?? endereco.village ?? endereco.municipality;
    const uf = /^BR-([A-Z]{2})$/.exec(endereco["ISO3166-2-lvl4"] ?? "")?.[1];
    const latitude = Number(r.lat);
    const longitude = Number(r.lon);

    if (
      endereco.country_code !== "br" ||
      !cidadeDoResultado ||
      normalizarCidade(cidadeDoResultado) !== alvo ||
      (ufPedida !== null && uf !== ufPedida) ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      continue;
    }

    const rua = endereco.road ? [endereco.road, endereco.house_number].filter(Boolean).join(", ") : r.name?.trim();
    const partes = [rua, endereco.suburb ?? endereco.neighbourhood, uf ? `${cidadeDoResultado}/${uf}` : cidadeDoResultado];

    return { latitude, longitude, descricao: partes.filter(Boolean).join(", ") };
  }

  return null;
}

const cacheDeEnderecos = new Map<string, { guardadoEm: number; valor: EnderecoEncontrado | null }>();

/**
 * Procura o endereço na cidade informada (e na UF, se veio). null: o Nominatim não achou o endereço
 * nessa cidade.
 */
export async function localizarEndereco(
  endereco: string,
  cidade: string,
  uf: string | null = null,
): Promise<EnderecoEncontrado | null> {
  const chave = `${endereco.trim().toLowerCase()}|${normalizarCidade(cidade)}|${uf ?? ""}`;
  const guardado = cacheDeEnderecos.get(chave);

  if (guardado && Date.now() - guardado.guardadoEm < VALIDADE_DO_CACHE_MS) {
    return guardado.valor;
  }

  const achado = enderecoDoNominatim(
    await consultarNominatim({
      q: `${endereco.trim()}, ${cidade.trim()}`,
      countrycodes: "br",
      format: "jsonv2",
      addressdetails: "1",
      limit: "5",
      "accept-language": "pt-BR",
    }),
    cidade,
    uf,
  );

  guardar(cacheDeEnderecos, chave, achado);

  return achado;
}
