import type { Cotacao } from "../services/cambio";

const NOMES: Record<string, string> = {
  BRL: "Real",
  ARS: "Peso argentino",
  BOB: "Boliviano",
  CLP: "Peso chileno",
  COP: "Peso colombiano",
  EUR: "Euro",
  GYD: "Dólar guianense",
  PEN: "Sol peruano",
  PYG: "Guarani",
  SRD: "Dólar surinamês",
  USD: "Dólar americano",
  UYU: "Peso uruguaio",
  VES: "Bolívar venezuelano",
};

export const nomeDaMoeda = (moeda: string) => NOMES[moeda] ?? moeda;

/** 5000 centavos de real em pesos argentinos → "ARS 13.025". Valores altos dispensam os centavos. */
export function formatarNaMoeda(centavosDeReal: number, cotacao: Cotacao): string {
  const valor = (centavosDeReal / 100) * cotacao.porReal;
  const casas = Math.abs(valor) >= 1000 ? 0 : 2;

  return `${cotacao.moeda} ${valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}`;
}

/** "2026-12-29" → "29/12/2026". */
export const formatarDiaDaCotacao = (data: string) => data.split("-").reverse().join("/");

/** "1 real = 260,5 ARS em 29/12/2026"; nas moedas que valem mais que o real, "1 USD = 5,42 reais". */
export function descreverCotacao({ moeda, porReal, data }: Cotacao): string {
  const numero = (valor: number) => valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const taxa = porReal >= 1 ? `1 real = ${numero(porReal)} ${moeda}` : `1 ${moeda} = ${numero(1 / porReal)} reais`;

  return `${taxa} em ${formatarDiaDaCotacao(data)}`;
}

/** Moedas em que o câmbio usado na rua costuma ser diferente do oficial. */
export const CAMBIO_DE_RUA_DIFERENTE = new Set(["ARS", "BOB", "VES"]);
