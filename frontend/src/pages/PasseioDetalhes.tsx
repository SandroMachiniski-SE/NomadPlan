import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { urlDoArquivo } from "../services/api";
import type { Passeio } from "../types/passeio";
import ErroComRetentativa from "../components/ErroComRetentativa";
import Icone from "../components/Icone";
import FormularioInteresse from "../components/passeios/FormularioInteresse";
import { ehNaoEncontrado } from "../utils/erro";
import { duracaoDoPasseio, precoDoPasseio } from "../utils/passeio";
import { useCarregar } from "../utils/useCarregar";

function CreditoDaCapa({ passeio }: { passeio: Passeio }) {
  if (!passeio.imagemUrl || !passeio.imagemCredito) return null;

  return (
    <figcaption className="muted small">
      {passeio.imagemFonte ? (
        <a href={passeio.imagemFonte} target="_blank" rel="noopener noreferrer">
          {passeio.imagemCredito}
        </a>
      ) : (
        passeio.imagemCredito
      )}
    </figcaption>
  );
}

function Conteudo({ passeio }: { passeio: Passeio }) {
  const [formularioAberto, setFormularioAberto] = useState(false);
  const duracao = duracaoDoPasseio(passeio);

  return (
    <article className="stack stack--lg">
      <figure className="passeio-pagina__capa">
        {passeio.imagemUrl ? <img src={urlDoArquivo(passeio.imagemUrl)} alt="" /> : <Icone nome="montanha" />}
        <CreditoDaCapa passeio={passeio} />
      </figure>

      <div className="passeio-pagina">
        <div className="stack stack--lg">
          <header className="stack stack--sm">
            <h1>{passeio.titulo}</h1>
            <p className="cartao-vitrine__dados">
              <span>
                <Icone nome="usuario" />
                {passeio.parceiro.nome}
              </span>
              <span>
                <Icone nome="pin" />
                {passeio.destino}
              </span>
              {duracao && (
                <span>
                  <Icone nome="relogio" />
                  {duracao}
                </span>
              )}
            </p>
            <p>{passeio.resumo}</p>
          </header>

          {passeio.descricao && <p className="vitrine-texto">{passeio.descricao}</p>}

          {passeio.incluso && (
            <section>
              <h2 className="card__title">O que está incluso</h2>
              <p className="vitrine-texto">{passeio.incluso}</p>
            </section>
          )}
          {passeio.naoIncluso && (
            <section>
              <h2 className="card__title">O que não está incluso</h2>
              <p className="vitrine-texto">{passeio.naoIncluso}</p>
            </section>
          )}
          <section>
            <h2 className="card__title">Quem organiza</h2>
            <p>
              <strong>{passeio.parceiro.nome}</strong>
            </p>
            <p className="vitrine-texto">{passeio.organizadorTexto}</p>
          </section>
        </div>

        <aside className="card card--pad stack passeio-pagina__preco">
          <div>
            <p className="passeio-pagina__valor">{precoDoPasseio(passeio)}</p>
            {passeio.precoObservacao && <p className="muted small">{passeio.precoObservacao}</p>}
          </div>
          {!formularioAberto && (
            <button type="button" className="btn btn--accent btn--block" onClick={() => setFormularioAberto(true)}>
              Quero saber mais
            </button>
          )}
          <div className="alert alert--info">
            <Icone nome="info" />
            <p>
              O NomadPlan apresenta o passeio. Quem organiza, cobra e presta o serviço é {passeio.parceiro.nome}. O formulário é um
              pedido de informação, não uma reserva.
            </p>
          </div>
        </aside>
      </div>

      {formularioAberto && (
        <section className="card card--pad stack" aria-labelledby="titulo-interesse">
          <h2 id="titulo-interesse">Quero saber mais</h2>
          <FormularioInteresse idPasseio={passeio.id} parceiro={passeio.parceiro.nome} />
        </section>
      )}
    </article>
  );
}

function PasseioDetalhes() {
  const { id } = useParams();
  const { dados: passeio, falha, recarregar } = useCarregar<Passeio>(`/passeios/${id}`);

  return (
    <div className="container page">
      <Link to="/passeios" className="back-link">
        <Icone nome="voltar" />
        Todos os passeios
      </Link>

      {ehNaoEncontrado(falha) ? (
        <div className="empty">
          <h1 className="empty__title">Passeio não encontrado</h1>
          <p>Ele pode ter saído do ar.</p>
        </div>
      ) : falha ? (
        <ErroComRetentativa mensagem="Não foi possível carregar este passeio." aoTentar={recarregar} />
      ) : !passeio ? (
        <p className="loading">Carregando passeio...</p>
      ) : (
        <Conteudo key={passeio.id} passeio={passeio} />
      )}
    </div>
  );
}

export default PasseioDetalhes;
