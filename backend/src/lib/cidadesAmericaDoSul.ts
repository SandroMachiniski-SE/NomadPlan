import fs from "fs";
import path from "path";
import { inflateRawSync } from "zlib";
import type { CidadeParaGravar } from "./municipios";

// Cidades dos outros países da América do Sul, do GeoNames (https://www.geonames.org, CC BY 4.0: o
// crédito é obrigatório). Vão para a mesma tabela dos municípios do IBGE. O arquivo versionado é gerado
// por "npm run cidades:baixar" e "npm run cidades:importar" leva ao banco.

export const ARQUIVO_CIDADES = path.resolve(process.cwd(), "prisma", "dados", "cidades-america-do-sul.json");

export const PAISES: Record<string, string> = {
  AR: "Argentina",
  BO: "Bolívia",
  CL: "Chile",
  CO: "Colômbia",
  EC: "Equador",
  GF: "Guiana Francesa",
  GY: "Guiana",
  PE: "Peru",
  PY: "Paraguai",
  SR: "Suriname",
  UY: "Uruguai",
  VE: "Venezuela",
};

// O código do IBGE tem 7 dígitos e o id do GeoNames também pode ter: a soma separa as duas faixas.
export const INICIO_DOS_CODIGOS_GEONAMES = 100_000_000;

// Bairro (PPLX), lugar abandonado (PPLQ, PPLW, PPLH) ou agrupamento de casas (PPLL, PPLS) não é cidade.
const TIPOS_QUE_NAO_SAO_CIDADE = new Set(["PPLX", "PPLQ", "PPLW", "PPLH", "PPLL", "PPLS"]);

/** "PE.08<tab>Cuzco Department<tab>..." (admin1CodesASCII.txt) → "PE.08" → "Cuzco Department". */
export function lerRegioes(texto: string): Map<string, string> {
  return new Map(
    texto
      .split("\n")
      .map((linha) => linha.split("\t"))
      .filter((colunas) => colunas.length >= 2)
      .map(([codigo, nome]) => [codigo, nome.trim()]),
  );
}

/** Linhas do cities500.txt (19 colunas separadas por tab) → as cidades da América do Sul, menos o Brasil. */
export function converterCidadesDoGeoNames(texto: string, regioes: Map<string, string> = new Map()): CidadeParaGravar[] {
  return texto
    .split("\n")
    .map((linha) => linha.split("\t"))
    .filter((c) => c.length >= 18 && c[8] in PAISES && c[6] === "P" && !TIPOS_QUE_NAO_SAO_CIDADE.has(c[7]))
    .map((c) => ({
      codigoIbge: INICIO_DOS_CODIGOS_GEONAMES + Number(c[0]),
      cidade: c[1].trim(),
      uf: null,
      pais: c[8],
      regiao: regioes.get(`${c[8]}.${c[10]}`) ?? null,
      latitude: Number(c[4]),
      longitude: Number(c[5]),
      // No GeoNames, 0 quer dizer "não se sabe".
      populacao: Number(c[14]) || null,
      fuso: c[17].trim() || null,
    }))
    .sort((a, b) => a.codigoIbge - b.codigoIbge);
}

/** Conteúdo de um arquivo dentro do .zip (o GeoNames só publica as cidades compactadas). */
export function extrairDoZip(zip: Buffer, nome: string): Buffer {
  const fim = zip.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  let posicao = fim < 0 ? zip.length : zip.readUInt32LE(fim + 16);

  while (posicao + 46 <= zip.length && zip.readUInt32LE(posicao) === 0x02014b50) {
    const metodo = zip.readUInt16LE(posicao + 10);
    const tamanho = zip.readUInt32LE(posicao + 20);
    const [doNome, doExtra, doComentario] = [28, 30, 32].map((d) => zip.readUInt16LE(posicao + d));
    const local = zip.readUInt32LE(posicao + 42);

    if (zip.toString("utf8", posicao + 46, posicao + 46 + doNome) === nome) {
      const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const dados = zip.subarray(inicio, inicio + tamanho);

      return metodo === 0 ? dados : inflateRawSync(dados);
    }

    posicao += 46 + doNome + doExtra + doComentario;
  }

  throw new Error(`O arquivo ${nome} não está no .zip.`);
}

interface ArquivoDeCidades {
  fonte: string;
  licenca: string;
  baixadoEm: string;
  cidades: CidadeParaGravar[];
}

export function lerCidades(arquivo = ARQUIVO_CIDADES): CidadeParaGravar[] {
  return (JSON.parse(fs.readFileSync(arquivo, "utf8")) as ArquivoDeCidades).cidades;
}

export function gravarArquivoDeCidades(cidades: CidadeParaGravar[], baixadoEm: string, arquivo = ARQUIVO_CIDADES): void {
  const cabecalho = JSON.stringify({ fonte: "GeoNames (cities500), https://www.geonames.org", licenca: "CC BY 4.0", baixadoEm });
  // Uma cidade por linha: o diff de uma atualização mostra só o que mudou.
  const linhas = cidades.map((c) => JSON.stringify(c)).join(",\n");

  fs.writeFileSync(arquivo, `${cabecalho.slice(0, -1)},"cidades":[\n${linhas}\n]}\n`, "utf8");
}
