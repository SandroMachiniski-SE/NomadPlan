import { useEffect, useState } from "react";
import api from "./api";

export interface Cotacao {
  moeda: string;
  /** Quanto vale 1 real nesta moeda. */
  porReal: number;
  /** Dia da taxa ("2026-12-29"). */
  data: string;
}

// As taxas mudam uma vez por dia: uma consulta por carregamento da página basta.
let pedido: Promise<Cotacao[]> | null = null;

function carregarCotacoes(): Promise<Cotacao[]> {
  pedido ??= api
    .get<{ dados: Cotacao[] }>("/cambio")
    .then((resposta) => resposta.data.dados)
    .catch((erro) => {
      console.error("Erro ao carregar as cotações:", erro);
      pedido = null;
      return [];
    });

  return pedido;
}

/** Cotações do real; vazia enquanto carrega ou sem o serviço (a tela fica só com os reais). */
export function useCotacoes(ativo = true): Cotacao[] {
  const [cotacoes, setCotacoes] = useState<Cotacao[]>([]);

  useEffect(() => {
    if (!ativo) return;

    let montado = true;

    void carregarCotacoes().then((lista) => {
      if (montado) setCotacoes(lista);
    });

    return () => {
      montado = false;
    };
  }, [ativo]);

  return cotacoes;
}
