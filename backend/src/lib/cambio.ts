import { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { AGENTE } from "./baixarCidade";

// Cotação das moedas da América do Sul, do dólar e do euro em relação ao real. Vem do Frankfurter
// (https://frankfurter.dev, gratuito e sem chave), que reúne as taxas de referência dos bancos centrais.
// A taxa muda uma vez por dia: fica guardada no banco, e a última continua valendo se o serviço cair.

const CAMBIO_URL = process.env.CAMBIO_URL || "https://api.frankfurter.dev/v2/rates";
const VALIDADE_MS = 12 * 60 * 60 * 1000;
// Depois de uma falha, espera antes de incomodar o serviço de novo.
const PAUSA_DEPOIS_DE_FALHA_MS = 15 * 60 * 1000;
const TEMPO_LIMITE_MS = 5000;

/** Moeda oficial de cada país atendido. A Guiana Francesa usa o euro. */
export const MOEDA_DO_PAIS: Record<string, string> = {
  BR: "BRL",
  AR: "ARS",
  BO: "BOB",
  CL: "CLP",
  CO: "COP",
  EC: "USD",
  GF: "EUR",
  GY: "GYD",
  PE: "PEN",
  PY: "PYG",
  SR: "SRD",
  UY: "UYU",
  VE: "VES",
};

const MOEDAS = [...new Set(Object.values(MOEDA_DO_PAIS))].filter((moeda) => moeda !== "BRL");

export interface CotacaoDaMoeda {
  moeda: string;
  /** Quanto vale 1 real nesta moeda. */
  porReal: number;
  /** Dia da taxa ("2026-12-29"). */
  data: string;
}

/** Fica com as taxas utilizáveis da resposta: moeda pedida, número positivo e data. */
export function lerTaxas(resposta: unknown): CotacaoDaMoeda[] {
  if (!Array.isArray(resposta)) return [];

  return resposta.flatMap((linha: { base?: unknown; quote?: unknown; rate?: unknown; date?: unknown } | null) => {
    const { base, quote, rate, date } = linha ?? {};

    return base === "BRL" &&
      typeof quote === "string" &&
      MOEDAS.includes(quote) &&
      typeof rate === "number" &&
      Number.isFinite(rate) &&
      rate > 0 &&
      typeof date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? [{ moeda: quote, porReal: rate, data: date }]
      : [];
  });
}

async function buscarTaxas(): Promise<CotacaoDaMoeda[]> {
  const resposta = await fetch(`${CAMBIO_URL}?base=BRL&quotes=${MOEDAS.join(",")}`, {
    headers: { "User-Agent": AGENTE, Accept: "application/json" },
    signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
  });

  if (!resposta.ok) throw new Error(`O serviço de câmbio respondeu ${resposta.status}.`);

  const taxas = lerTaxas(await resposta.json());

  if (taxas.length === 0) throw new Error("O serviço de câmbio não trouxe nenhuma taxa.");

  return taxas;
}

let atualizando: Promise<void> | null = null;
let ultimaFalha = 0;

/** Para os testes: esquece a última falha. */
export function esquecerFalhaDoCambio(): void {
  ultimaFalha = 0;
}

async function atualizar(agora: Date): Promise<void> {
  try {
    const taxas = await buscarTaxas();
    const linhas = taxas.map((t) => Prisma.sql`(${t.moeda}, ${t.porReal}, ${t.data}::date, ${agora})`);

    await prisma.$executeRaw`
      INSERT INTO cotacao (moeda, por_real, data, buscada_em) VALUES ${Prisma.join(linhas)}
      ON CONFLICT (moeda) DO UPDATE SET por_real = EXCLUDED.por_real, data = EXCLUDED.data, buscada_em = EXCLUDED.buscada_em
    `;
    ultimaFalha = 0;
  } catch (erro) {
    ultimaFalha = agora.getTime();
    console.error("Erro ao atualizar as cotações:", erro instanceof Error ? erro.message : erro);
  }
}

/** As cotações guardadas, atualizadas antes quando passaram da validade. Vazia se nunca deu para consultar. */
export async function cotacoes(agora: Date = new Date()): Promise<CotacaoDaMoeda[]> {
  const ultima = await prisma.cotacao.aggregate({ _max: { buscadaEm: true } });
  const vencida = !ultima._max.buscadaEm || agora.getTime() - ultima._max.buscadaEm.getTime() > VALIDADE_MS;

  if (vencida && agora.getTime() - ultimaFalha > PAUSA_DEPOIS_DE_FALHA_MS) {
    // Várias telas abertas ao mesmo tempo fazem uma consulta só.
    atualizando ??= atualizar(agora).finally(() => {
      atualizando = null;
    });
    await atualizando;
  }

  const guardadas = await prisma.cotacao.findMany({ orderBy: { moeda: "asc" } });

  return guardadas.map((c) => ({ moeda: c.moeda, porReal: c.porReal, data: c.data.toISOString().slice(0, 10) }));
}
