import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import type { Publicacao } from "../../types/publicacao";
import CartaoPublicacao from "./CartaoPublicacao";

const NA_PAGINA_INICIAL = 3;

/** A vitrine do blog na página inicial: a mais nova em destaque e mais duas ao lado. */
function SecaoDoBlog() {
  const [publicacoes, setPublicacoes] = useState<Publicacao[]>([]);

  useEffect(() => {
    api
      .get<{ dados: Publicacao[] }>("/publicacoes")
      .then((resposta) => setPublicacoes(resposta.data?.dados ?? []))
      // O blog é um extra: se falhar, a página inicial segue sem ele.
      .catch((erro) => console.error(erro));
  }, []);

  if (publicacoes.length === 0) return null;

  const visiveis = publicacoes.slice(0, NA_PAGINA_INICIAL);

  return (
    <section className="section" aria-labelledby="titulo-blog">
      <div className="section__cabecalho section__cabecalho--linha">
        <div>
          <h2 id="titulo-blog">Dicas e roteiros prontos</h2>
          <p className="muted">Sugestões da equipe NomadPlan para a sua próxima viagem.</p>
        </div>
        <Link to="/blog">Ver todas</Link>
      </div>

      <div className="vitrine" data-quantidade={visiveis.length}>
        {visiveis.map((publicacao, i) => (
          <CartaoPublicacao key={publicacao.id} publicacao={publicacao} destaque={i === 0} />
        ))}
      </div>
    </section>
  );
}

export default SecaoDoBlog;
