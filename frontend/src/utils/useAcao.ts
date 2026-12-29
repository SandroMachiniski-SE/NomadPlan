import { useState } from "react";
import { extrairMensagemErro } from "./erro";

/** Executa uma ação do painel guardando se está em andamento e a mensagem de erro ou de sucesso dela. */
export function useAcao() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function executar(acao: () => Promise<unknown>, mensagemDeErro: string, mensagemDeSucesso: string | null = null): Promise<boolean> {
    setOcupado(true);
    setErro(null);
    setAviso(null);

    try {
      await acao();
      setAviso(mensagemDeSucesso);
      return true;
    } catch (falha) {
      console.error(falha);
      setErro(extrairMensagemErro(falha, mensagemDeErro));
      return false;
    } finally {
      setOcupado(false);
    }
  }

  function limpar() {
    setErro(null);
    setAviso(null);
  }

  return { ocupado, erro, aviso, executar, limpar };
}
