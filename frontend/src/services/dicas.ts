import { useEffect, useState } from "react";
import api from "./api";
import type { Dica, DicasDoRoteiro } from "../types/dica";

const NENHUMA = { porPonto: new Map<number, Dica[]>(), doRoteiro: [] as Dica[] };

/**
 * Dicas das paradas de um roteiro, numa chamada só. `pontos` são os ids das paradas: a busca se repete quando
 * eles mudam. Uma falha aqui não atrapalha o roteiro: ele só fica sem as dicas.
 */
export function useDicasDoRoteiro(idRoteiro: number | undefined, pontos: number[]) {
  const [dicas, setDicas] = useState(NENHUMA);
  const chave = [...new Set(pontos)].sort((a, b) => a - b).join(",");

  useEffect(() => {
    if (!idRoteiro) return;

    let ativo = true;

    api
      .get<DicasDoRoteiro>("/dicas", { params: { roteiroId: idRoteiro } })
      .then(({ data }) => {
        if (ativo) setDicas({ porPonto: new Map(data.dados.map((g) => [g.idPonto, g.dicas])), doRoteiro: data.doRoteiro ?? [] });
      })
      .catch((falha) => console.error(falha));

    return () => {
      ativo = false;
    };
  }, [idRoteiro, chave]);

  return dicas;
}
