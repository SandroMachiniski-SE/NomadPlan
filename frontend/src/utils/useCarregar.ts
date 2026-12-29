import { useCallback, useEffect, useState } from "react";
import api from "../services/api";

interface Resultado<T> {
  chave: string;
  tentativa: number;
  dados: T | null;
  falha: unknown;
}

/**
 * Busca um endereço da API e busca de novo quando ele ou os parâmetros mudam. Ao recarregar o mesmo
 * endereço, os dados anteriores continuam na tela até os novos chegarem.
 */
export function useCarregar<T>(caminho: string, parametros: Record<string, unknown> = {}) {
  const [tentativa, setTentativa] = useState(0);
  const [resultado, setResultado] = useState<Resultado<T> | null>(null);
  const chave = JSON.stringify([caminho, parametros]);

  useEffect(() => {
    let ativo = true;
    const [url, params] = JSON.parse(chave) as [string, Record<string, unknown>];

    api
      .get<T>(url, { params })
      .then((resposta) => ativo && setResultado({ chave, tentativa, dados: resposta.data, falha: null }))
      .catch((falha: unknown) => {
        console.error(falha);
        if (ativo) setResultado({ chave, tentativa, dados: null, falha });
      });

    return () => {
      ativo = false;
    };
  }, [chave, tentativa]);

  const doEndereco = resultado?.chave === chave ? resultado : null;
  const carregando = doEndereco?.tentativa !== tentativa;

  return {
    dados: doEndereco?.dados ?? null,
    carregando,
    falha: carregando ? null : (doEndereco?.falha ?? null),
    recarregar: useCallback(() => setTentativa((atual) => atual + 1), []),
  };
}
