import { useEffect, useState } from "react";
import api from "../services/api";
import type { Publicacao } from "../types/publicacao";
import CartaoPublicacao from "../components/blog/CartaoPublicacao";

function Blog() {
  const [publicacoes, setPublicacoes] = useState<Publicacao[] | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    api
      .get<{ dados: Publicacao[] }>("/publicacoes")
      .then((resposta) => setPublicacoes(resposta.data.dados))
      .catch((falha) => {
        console.error(falha);
        setErro(true);
      });
  }, []);

  return (
    <div className="container page">
      <div className="page-head">
        <div className="page-head__text">
          <h1>Dicas e roteiros prontos</h1>
          <p className="page-head__sub">Sugestões da equipe NomadPlan para a sua próxima viagem.</p>
        </div>
      </div>

      {erro ? (
        <div className="alert alert--error" role="alert">
          <p>Não foi possível carregar as publicações. Tente de novo em instantes.</p>
        </div>
      ) : publicacoes === null ? (
        <p className="muted">Carregando...</p>
      ) : publicacoes.length === 0 ? (
        <p className="muted">Ainda não há publicações.</p>
      ) : (
        <div className="vitrine vitrine--grade">
          {publicacoes.map((publicacao) => (
            <CartaoPublicacao key={publicacao.id} publicacao={publicacao} />
          ))}
        </div>
      )}
    </div>
  );
}

export default Blog;
