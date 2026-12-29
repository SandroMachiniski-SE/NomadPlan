import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { RespostaDicas } from "../types/dica";
import CartaoDica from "../components/dicas/CartaoDica";
import ErroComRetentativa from "../components/ErroComRetentativa";
import EsqueletoDeCartoes from "../components/EsqueletoDeCartoes";
import LinkInstagram from "../components/LinkInstagram";
import { useCarregar } from "../utils/useCarregar";
import { useEspera } from "../utils/useEspera";

const POR_PAGINA = 24;

const FILTROS = [
  { rotulo: "Todas", parametros: {} },
  { rotulo: "Vinculadas a pontos", parametros: { comPonto: true } },
  { rotulo: "Destaques", parametros: { destaque: true } },
];

function Dicas() {
  // "?ponto=7" vem de "Ver todas", na página do ponto.
  const [endereco, setEndereco] = useSearchParams();
  const ponto = /^\d+$/.test(endereco.get("ponto") ?? "") ? endereco.get("ponto") : null;
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState(0);
  const [pagina, setPagina] = useState(1);
  const buscaParada = useEspera(busca.trim());
  const { dados, falha, recarregar } = useCarregar<RespostaDicas>("/dicas", {
    ...FILTROS[filtro].parametros,
    ...(buscaParada ? { busca: buscaParada } : {}),
    ...(ponto ? { pontoId: ponto } : {}),
    limite: POR_PAGINA,
    pagina,
  });
  const filtrando = Boolean(buscaParada || filtro || ponto);
  const paginas = Math.ceil((dados?.total ?? 0) / POR_PAGINA);

  function escolher(indice: number) {
    setFiltro(indice);
    setPagina(1);
    if (ponto) setEndereco({});
  }

  function irPara(nova: number) {
    setPagina(nova);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__text">
          <h1>Dicas</h1>
          <p className="page-head__sub">Reels escolhidos pela equipe NomadPlan para inspirar a sua viagem.</p>
        </div>
        <LinkInstagram className="btn btn--outline" />
      </div>

      <div className="vitrine-filtros">
        <input
          type="search"
          aria-label="Buscar dicas"
          placeholder="Buscar dicas"
          maxLength={120}
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value);
            setPagina(1);
          }}
        />
        <div className="chips" role="group" aria-label="Filtrar dicas">
          {FILTROS.map(({ rotulo }, indice) => (
            <button key={rotulo} type="button" className="chip" aria-pressed={!ponto && filtro === indice} onClick={() => escolher(indice)}>
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {falha ? (
        <ErroComRetentativa mensagem="Não foi possível carregar as dicas." aoTentar={recarregar} />
      ) : !dados ? (
        <EsqueletoDeCartoes rotulo="Carregando dicas" formato="dica" />
      ) : dados.dados.length === 0 ? (
        <div className="empty">
          <p className="empty__title">{filtrando ? "Nenhuma dica encontrada." : "Ainda não há dicas por aqui."}</p>
          {filtrando && <p>Tente outra busca ou veja todas as dicas.</p>}
        </div>
      ) : (
        <div className="grade-vitrine">
          {dados.dados.map((dica) => (
            <CartaoDica key={dica.id} dica={dica} />
          ))}
        </div>
      )}

      {paginas > 1 && (
        <nav className="vitrine-paginas" aria-label="Páginas de dicas">
          <button type="button" className="btn btn--outline" disabled={pagina === 1} onClick={() => irPara(pagina - 1)}>
            Anterior
          </button>
          <span className="muted">
            Página {pagina} de {paginas}
          </span>
          <button type="button" className="btn btn--outline" disabled={pagina >= paginas} onClick={() => irPara(pagina + 1)}>
            Próxima
          </button>
        </nav>
      )}
    </div>
  );
}

export default Dicas;
