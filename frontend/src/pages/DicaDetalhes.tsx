import { Link, useParams } from "react-router-dom";
import { urlDoArquivo } from "../services/api";
import type { Dica } from "../types/dica";
import AdicionarAoRoteiro from "../components/dicas/AdicionarAoRoteiro";
import ErroComRetentativa from "../components/ErroComRetentativa";
import Icone from "../components/Icone";
import { ehNaoEncontrado } from "../utils/erro";
import { useCarregar } from "../utils/useCarregar";

function DicaDetalhes() {
  const { id } = useParams();
  const { dados: dica, falha, recarregar } = useCarregar<Dica>(`/dicas/${id}`);

  return (
    <div className="container page">
      <Link to="/dicas" className="back-link">
        <Icone nome="voltar" />
        Todas as dicas
      </Link>

      {ehNaoEncontrado(falha) ? (
        <div className="empty">
          <h1 className="empty__title">Dica não encontrada</h1>
          <p>Ela pode ter saído do ar.</p>
        </div>
      ) : falha ? (
        <ErroComRetentativa mensagem="Não foi possível carregar esta dica." aoTentar={recarregar} />
      ) : !dica ? (
        <p className="loading">Carregando dica...</p>
      ) : (
        <article className="dica-pagina">
          <figure className="dica-pagina__capa">
            {dica.imagemUrl ? <img src={urlDoArquivo(dica.imagemUrl)} alt="" /> : <Icone nome="instagram" />}
            {dica.imagemUrl && dica.imagemCredito && <figcaption className="muted small">{dica.imagemCredito}</figcaption>}
          </figure>

          <div className="stack">
            <h1>{dica.titulo}</h1>
            {dica.perfilOrigem && <p className="muted">Reel de @{dica.perfilOrigem}</p>}
            {dica.anotacao && <p className="vitrine-texto">{dica.anotacao}</p>}

            {dica.ponto && (
              <section className="card card--pad" aria-labelledby="titulo-onde-fica">
                <h2 id="titulo-onde-fica" className="card__title">
                  Onde fica
                </h2>
                <p>
                  <Link to={`/pontos/${dica.ponto.id}`}>{dica.ponto.nome}</Link>, {dica.ponto.cidade}
                </p>
              </section>
            )}

            {dica.roteiro && (
              <p>
                Faz parte do roteiro <Link to={`/roteiros/publico/${dica.roteiro.slug}`}>{dica.roteiro.nome}</Link>.
              </p>
            )}

            <div className="dica-pagina__acoes">
              <a href={dica.linkInstagram} target="_blank" rel="noopener noreferrer" className="btn btn--primary">
                <Icone nome="instagram" />
                Abrir no Instagram
              </a>
              {dica.ponto && <AdicionarAoRoteiro idPonto={dica.ponto.id} />}
            </div>
          </div>
        </article>
      )}
    </div>
  );
}

export default DicaDetalhes;
