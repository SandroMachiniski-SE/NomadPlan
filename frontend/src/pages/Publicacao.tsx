import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import api, { urlDoArquivo } from "../services/api";
import { useAuth } from "../context/useAuth";
import type { ParadaDaPublicacao, PublicacaoCompleta } from "../types/publicacao";
import { extrairMensagemErro } from "../utils/erro";
import { ROTULO_PERIODO } from "../utils/roteiro";
import Icone from "../components/Icone";

/** Texto simples: linha em branco separa parágrafos, e "## " começa um subtítulo. */
function Texto({ texto }: { texto: string }) {
  return (
    <div className="publicacao-texto">
      {texto
        .split(/\n\s*\n|\n(?=## )|(?<=^## .*)\n/m)
        .map((bloco) => bloco.trim())
        .filter(Boolean)
        .map((bloco, i) => (bloco.startsWith("## ") ? <h2 key={i}>{bloco.slice(3)}</h2> : <p key={i}>{bloco}</p>))}
    </div>
  );
}

function Dias({ paradas }: { paradas: ParadaDaPublicacao[] }) {
  const dias = [...new Set(paradas.map((p) => p.dia))];

  return (
    <ol className="publicacao-dias">
      {dias.map((dia) => (
        <li key={dia} className="publicacao-dia">
          <h3>Dia {dia}</h3>
          <ul>
            {paradas
              .filter((p) => p.dia === dia)
              .map((parada) => (
                <li key={parada.id}>
                  {parada.ponto ? <Link to={`/pontos/${parada.ponto.id}`}>{parada.ponto.nome}</Link> : <strong>{parada.titulo}</strong>}
                  <span className="muted small">
                    {parada.pernoite ? " onde dormir" : parada.periodo ? ` ${ROTULO_PERIODO[parada.periodo].toLowerCase()}` : ""}
                  </span>
                  {parada.observacao && <p className="muted small">{parada.observacao}</p>}
                </li>
              ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function Publicacao() {
  const { id } = useParams();
  const { autenticado } = useAuth();
  const navegar = useNavigate();
  const [publicacao, setPublicacao] = useState<PublicacaoCompleta | null>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [copiando, setCopiando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<PublicacaoCompleta>(`/publicacoes/${id}`)
      .then((resposta) => setPublicacao(resposta.data))
      .catch((falha) => {
        console.error(falha);
        setNaoAchou(true);
      });
  }, [id]);

  async function usarRoteiro() {
    try {
      setCopiando(true);
      setErro(null);

      const resposta = await api.post<{ id: number }>(`/publicacoes/${id}/usar`);

      navegar(`/roteiros/${resposta.data.id}`);
    } catch (falha) {
      console.error(falha);
      setErro(extrairMensagemErro(falha, "Não foi possível copiar o roteiro."));
      setCopiando(false);
    }
  }

  if (naoAchou) {
    return (
      <div className="container page">
        <p>Publicação não encontrada.</p>
        <Link to="/blog">Ver as dicas e roteiros</Link>
      </div>
    );
  }

  if (!publicacao) {
    return (
      <div className="container page">
        <p className="muted">Carregando...</p>
      </div>
    );
  }

  const paradas = publicacao.roteiro?.paradas ?? [];

  return (
    <article className="container page publicacao-pagina">
      <Link to="/blog" className="small">
        Dicas e roteiros
      </Link>

      <header className="publicacao-cabecalho" data-tipo={publicacao.tipo}>
        {publicacao.imagemUrl && <img src={urlDoArquivo(publicacao.imagemUrl)} alt="" className="publicacao__capa" />}
        <div className="publicacao-cabecalho__texto">
          <span className="publicacao__tipo">{publicacao.tipo === "ROTEIRO" ? "Roteiro pronto" : "Dica"}</span>
          <h1>{publicacao.titulo}</h1>
          <p>{publicacao.resumo}</p>
        </div>
      </header>

      <Texto texto={publicacao.texto} />

      {paradas.length > 0 && (
        <section aria-labelledby="titulo-paradas">
          <div className="section__cabecalho section__cabecalho--linha">
            <h2 id="titulo-paradas">Dia a dia</h2>
            {autenticado ? (
              <button type="button" className="btn btn--accent" disabled={copiando} onClick={usarRoteiro}>
                <Icone nome="mapa" />
                {copiando ? "Copiando..." : "Usar este roteiro"}
              </button>
            ) : (
              <Link to="/login" className="btn btn--accent">
                Entre para usar este roteiro
              </Link>
            )}
          </div>

          {erro && (
            <div className="alert alert--error" role="alert">
              <p>{erro}</p>
            </div>
          )}

          <Dias paradas={paradas} />
        </section>
      )}
    </article>
  );
}

export default Publicacao;
