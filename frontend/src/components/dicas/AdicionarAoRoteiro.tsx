import { useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import type { RespostaRoteiros } from "../../types/roteiro";
import { useAuth } from "../../context/useAuth";
import { extrairMensagemErro } from "../../utils/erro";
import { useCarregar } from "../../utils/useCarregar";
import Icone from "../Icone";

/** Escolhe um roteiro que a pessoa pode editar e adiciona o ponto a ele, pelo mesmo caminho da página do ponto. */
function Escolha({ idPonto }: { idPonto: number }) {
  const { dados, falha } = useCarregar<RespostaRoteiros>("/roteiros");
  const [aberta, setAberta] = useState(false);
  const [escolhido, setEscolhido] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [adicionadoEm, setAdicionadoEm] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const roteiros = dados?.dados.filter((r) => r.meuPapel !== "LEITOR") ?? [];

  async function adicionar() {
    try {
      setEnviando(true);
      setErro(null);
      await api.post(`/roteiros/${escolhido}/itens`, { idPonto });
      setAdicionadoEm(escolhido);
    } catch (falhaAoEnviar) {
      console.error(falhaAoEnviar);
      setErro(extrairMensagemErro(falhaAoEnviar, "Não foi possível adicionar ao roteiro."));
    } finally {
      setEnviando(false);
    }
  }

  if (falha) return <p className="muted">Não foi possível carregar os seus roteiros.</p>;
  if (!dados) return null;

  if (roteiros.length === 0) {
    return (
      <p className="muted">
        Você ainda não tem um roteiro que possa editar. <Link to="/roteiros/novo">Criar um roteiro</Link>
      </p>
    );
  }

  if (adicionadoEm) {
    return (
      <div className="alert alert--success" role="status">
        <Icone nome="check" />
        <p>
          Lugar adicionado. <Link to={`/roteiros/${adicionadoEm}`}>Abrir o roteiro</Link>
        </p>
      </div>
    );
  }

  if (!aberta) {
    return (
      <button type="button" className="btn btn--outline" onClick={() => setAberta(true)}>
        <Icone nome="mais" />
        Adicionar ao roteiro
      </button>
    );
  }

  return (
    <div className="stack stack--sm">
      <label className="field">
        <span>Em qual roteiro?</span>
        <select value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
          <option value="">Escolha um roteiro</option>
          {roteiros.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nome}
            </option>
          ))}
        </select>
      </label>
      {erro && (
        <p className="field__erro" role="alert">
          {erro}
        </p>
      )}
      <button type="button" className="btn btn--primary" disabled={!escolhido || enviando} onClick={adicionar}>
        {enviando ? "Adicionando..." : "Adicionar"}
      </button>
    </div>
  );
}

function AdicionarAoRoteiro({ idPonto }: { idPonto: number }) {
  const { autenticado } = useAuth();

  return autenticado ? (
    <Escolha idPonto={idPonto} />
  ) : (
    <Link to="/login" className="btn btn--outline">
      Entre para adicionar ao roteiro
    </Link>
  );
}

export default AdicionarAoRoteiro;
