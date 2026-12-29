import { useEffect, useState } from "react";
import api from "./api";

export interface CidadeDisponivel {
  cidade: string;
  pontos: number;
}

// A lista muda pouco: é buscada uma vez por carregamento da página e compartilhada.
let pedido: Promise<CidadeDisponivel[]> | null = null;

function carregarCidades(): Promise<CidadeDisponivel[]> {
  pedido ??= api
    .get<{ dados: CidadeDisponivel[] }>("/pontos/cidades")
    .then((resposta) => resposta.data.dados)
    .catch((erro) => {
      console.error("Erro ao carregar as cidades:", erro);
      pedido = null;
      return [];
    });

  return pedido;
}

/** Cidades que têm pontos publicados (vazia enquanto carrega ou se a API falhar). */
export function useCidadesDisponiveis(): CidadeDisponivel[] {
  const [cidades, setCidades] = useState<CidadeDisponivel[]>([]);

  useEffect(() => {
    let ativo = true;

    void carregarCidades().then((lista) => {
      if (ativo) setCidades(lista);
    });

    return () => {
      ativo = false;
    };
  }, []);

  return cidades;
}

export interface PreparoDaCidade {
  estado: "preparando" | "pronta" | "erro";
  etapa?: string;
  pontos?: number | null;
  erro?: string | null;
}

/** Cidade devolvida pela busca; fora do Brasil vem com país e região, sem UF. No Brasil, sem UF/coordenadas quando vem só do nosso banco. */
export interface CidadeDaBusca {
  cidade: string;
  uf: string | null;
  /** Sigla do país; sem ela, é do Brasil. */
  pais?: string;
  /** Estado, província ou departamento, fora do Brasil. */
  regiao?: string | null;
  latitude: number | null;
  longitude: number | null;
  pontos: number;
  disponivel: boolean;
  preparo: PreparoDaCidade | null;
  /** Código IBGE do município; nulo nas cidades que só existem nos pontos cadastrados. */
  codigoIbge: number | null;
}

/** Um município do Brasil escolhido pela pessoa (onde mora, de onde sai de carro). */
export interface MunicipioEscolhido {
  codigoIbge: number;
  cidade: string;
  uf: string;
}

/** Município cuja sede é a mais próxima das coordenadas (o servidor não as guarda). */
export async function cidadePerto(latitude: number, longitude: number) {
  const resposta = await api.post<MunicipioEscolhido & { latitude: number; longitude: number }>("/cidades/perto", {
    latitude,
    longitude,
  });

  return resposta.data;
}

/** Posição achada para o endereço de um lugar; "cidade" quando só deu para achar o centro da cidade. */
export interface LocalizacaoDoEndereco {
  latitude: number;
  longitude: number;
  descricao: string;
  precisao: "endereco" | "cidade";
}

/** Procura o endereço (e, se não achar, a cidade). Devolve null quando nenhum dos dois existe. */
export async function localizarEndereco(endereco: string, cidade: string): Promise<LocalizacaoDoEndereco | null> {
  try {
    const resposta = await api.get<LocalizacaoDoEndereco>("/cidades/endereco", { params: { endereco, cidade } });

    return resposta.data;
  } catch (erro) {
    if ((erro as { response?: { status?: number } }).response?.status === 404) return null;

    throw erro;
  }
}

export const ehDeOutroPais = (cidade: Pick<CidadeDaBusca, "pais">) => (cidade.pais ?? "BR") !== "BR";

export const buscarCidadesDoBrasil = (texto: string) => buscarCidades(texto, "BR");

export async function buscarCidades(texto: string, pais: string) {
  const resposta = await api.get<{ dados: CidadeDaBusca[]; semServidorDeMapas: boolean }>("/cidades/buscar", {
    params: { q: texto, ...(pais === "BR" ? {} : { pais }) },
  });

  return resposta.data;
}

/** Pede a preparação de uma cidade nova (baixa os lugares do OpenStreetMap em segundo plano). */
export async function prepararCidade(cidade: CidadeDaBusca): Promise<PreparoDaCidade> {
  const resposta = await api.post<PreparoDaCidade>(
    "/cidades/preparar",
    ehDeOutroPais(cidade)
      ? { codigoIbge: cidade.codigoIbge }
      : { cidade: cidade.cidade, uf: cidade.uf, latitude: cidade.latitude, longitude: cidade.longitude },
  );

  return resposta.data;
}

/** Andamento do preparo: no Brasil pela cidade e UF; nos outros países (sem UF), pelo código. */
export async function consultarPreparoDaCidade(
  cidade: string,
  uf: string | null,
  codigoIbge?: number | null,
): Promise<PreparoDaCidade> {
  const resposta = await api.get<PreparoDaCidade>("/cidades/preparar", { params: uf ? { cidade, uf } : { codigoIbge } });

  return resposta.data;
}
