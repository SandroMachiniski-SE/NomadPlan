import { useState } from "react";
import type { RespostaPasseios } from "../types/passeio";
import CartaoPasseio from "../components/passeios/CartaoPasseio";
import ErroComRetentativa from "../components/ErroComRetentativa";
import EsqueletoDeCartoes from "../components/EsqueletoDeCartoes";
import { useCarregar } from "../utils/useCarregar";
import { useEspera } from "../utils/useEspera";

function Passeios() {
  const [destino, setDestino] = useState("");
  const [etiqueta, setEtiqueta] = useState<string | null>(null);
  const [destaques, setDestaques] = useState(false);
  const destinoParado = useEspera(destino.trim());
  const { dados, falha, recarregar } = useCarregar<RespostaPasseios>("/passeios", {
    ...(destinoParado ? { destino: destinoParado } : {}),
    ...(etiqueta ? { etiqueta } : {}),
    ...(destaques ? { destaque: true } : {}),
  });
  // As etiquetas continuam na tela enquanto um filtro novo carrega.
  const [etiquetas, setEtiquetas] = useState<string[]>([]);
  if (dados && dados.etiquetas !== etiquetas) setEtiquetas(dados.etiquetas);

  const filtrando = Boolean(destinoParado || etiqueta || destaques);

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__text">
          <h1>Passeios</h1>
          <p className="page-head__sub">Viagens e experiências organizadas por empresas parceiras.</p>
        </div>
      </div>

      <div className="vitrine-filtros">
        <input
          type="search"
          aria-label="Destino"
          placeholder="Para onde você quer ir?"
          maxLength={120}
          value={destino}
          onChange={(e) => setDestino(e.target.value)}
        />
        <div className="chips" role="group" aria-label="Filtrar passeios">
          <button type="button" className="chip" aria-pressed={destaques} onClick={() => setDestaques(!destaques)}>
            Destaques
          </button>
          {etiquetas.map((opcao) => (
            <button
              key={opcao}
              type="button"
              className="chip"
              aria-pressed={etiqueta === opcao}
              onClick={() => setEtiqueta(etiqueta === opcao ? null : opcao)}
            >
              {opcao}
            </button>
          ))}
        </div>
      </div>

      {falha ? (
        <ErroComRetentativa mensagem="Não foi possível carregar os passeios." aoTentar={recarregar} />
      ) : !dados ? (
        <EsqueletoDeCartoes rotulo="Carregando passeios" formato="passeio" />
      ) : dados.dados.length === 0 ? (
        <div className="empty">
          <p className="empty__title">{filtrando ? "Nenhum passeio encontrado." : "Ainda não há passeios por aqui."}</p>
          {filtrando && <p>Tente outro destino ou retire os filtros.</p>}
        </div>
      ) : (
        <div className="grade-vitrine">
          {dados.dados.map((passeio) => (
            <CartaoPasseio key={passeio.id} passeio={passeio} />
          ))}
        </div>
      )}
    </div>
  );
}

export default Passeios;
