import { useState } from "react";
import type { RespostaPontos } from "../../types/ponto";
import { useCarregar } from "../../utils/useCarregar";
import { useEspera } from "../../utils/useEspera";

export interface PontoEscolhido {
  id: number;
  nome: string;
  cidade: string;
}

function Opcoes({ busca, aoEscolher }: { busca: string; aoEscolher: (ponto: PontoEscolhido) => void }) {
  const { dados, falha } = useCarregar<RespostaPontos>("/pontos", { busca, limite: 6 });

  if (falha) return <span className="field__hint">Não foi possível buscar os pontos.</span>;
  if (!dados) return <span className="field__hint">Buscando...</span>;
  if (dados.dados.length === 0) return <span className="field__hint">Nenhum ponto encontrado.</span>;

  return (
    <ul className="busca-ponto__opcoes">
      {dados.dados.map((ponto) => (
        <li key={ponto.id}>
          <button type="button" className="chip" onClick={() => aoEscolher({ id: ponto.id, nome: ponto.nome, cidade: ponto.cidade })}>
            {ponto.nome}, {ponto.cidade}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Vínculo opcional com um ponto turístico publicado, procurado pelo nome. */
function BuscaDePonto({ ponto, aoMudar }: { ponto: PontoEscolhido | null; aoMudar: (ponto: PontoEscolhido | null) => void }) {
  const [texto, setTexto] = useState("");
  const busca = useEspera(texto.trim());

  if (ponto) {
    return (
      <div className="field">
        <span>Ponto turístico</span>
        <div className="cluster">
          <span>
            {ponto.nome}, {ponto.cidade}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => aoMudar(null)}>
            Tirar o ponto
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="field">
      <label htmlFor="busca-do-ponto">
        Ponto turístico <span className="field__optional">(opcional)</span>
      </label>
      <input id="busca-do-ponto" type="search" placeholder="Busque pelo nome" maxLength={120} value={texto} onChange={(e) => setTexto(e.target.value)} />
      {busca.length >= 2 && (
        <Opcoes
          busca={busca}
          aoEscolher={(escolhido) => {
            setTexto("");
            aoMudar(escolhido);
          }}
        />
      )}
    </div>
  );
}

export default BuscaDePonto;
