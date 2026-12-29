import { useEffect, useSyncExternalStore } from "react";
import api from "./api";
import type { ConfiguracaoSite } from "../types/configuracao";

const VAZIA: ConfiguracaoSite = { instagramUrl: null, instagramUsuario: null };

// Buscada uma vez por carregamento da página e compartilhada entre o rodapé e as telas.
let atual = VAZIA;
let pedido: Promise<void> | null = null;
const ouvintes = new Set<() => void>();

/** Troca o que está na tela (o painel chama depois de salvar). */
export function guardarConfiguracoes(configuracoes: ConfiguracaoSite) {
  atual = configuracoes;
  ouvintes.forEach((avisar) => avisar());
}

function carregar() {
  pedido ??= api
    .get<ConfiguracaoSite>("/configuracoes")
    .then((resposta) => guardarConfiguracoes(resposta.data))
    .catch((falha) => {
      // Sem a resposta, o app só não mostra o link do perfil; a próxima tela tenta de novo.
      console.error(falha);
      pedido = null;
    });
}

function assinar(avisar: () => void) {
  ouvintes.add(avisar);

  return () => ouvintes.delete(avisar);
}

/** Configurações públicas do site; vazias enquanto carregam ou se a API falhar. */
export function useConfiguracoes(): ConfiguracaoSite {
  useEffect(carregar, []);

  return useSyncExternalStore(assinar, () => atual);
}
