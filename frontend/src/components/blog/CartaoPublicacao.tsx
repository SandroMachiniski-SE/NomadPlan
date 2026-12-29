import { Link } from "react-router-dom";
import { urlDoArquivo } from "../../services/api";
import type { Publicacao } from "../../types/publicacao";
import Icone from "../Icone";

const MAXIMO_DE_DIAS_NA_ROTA = 7;

/** O caminho do roteiro desenhado sobre a capa: um marco por dia. */
function Rota({ dias }: { dias: number }) {
  const marcos = Math.min(dias, MAXIMO_DE_DIAS_NA_ROTA);

  return (
    <span className="publicacao__rota" aria-hidden="true">
      {Array.from({ length: marcos }, (_, i) => (
        <span key={i} className="publicacao__marco">
          {i + 1}
        </span>
      ))}
      {dias > marcos && <span className="publicacao__resto">+{dias - marcos}</span>}
    </span>
  );
}

const plural = (quantidade: number, palavra: string) => `${quantidade} ${palavra}${quantidade === 1 ? "" : "s"}`;

/** Cartão de uma publicação: a capa inteira, com o título sobre ela. */
function CartaoPublicacao({ publicacao, destaque = false }: { publicacao: Publicacao; destaque?: boolean }) {
  const ehRoteiro = publicacao.tipo === "ROTEIRO";

  return (
    <Link
      to={`/blog/${publicacao.id}`}
      className={destaque ? "publicacao publicacao--destaque" : "publicacao"}
      data-tipo={publicacao.tipo}
    >
      {publicacao.imagemUrl ? (
        <img src={urlDoArquivo(publicacao.imagemUrl)} alt="" loading="lazy" className="publicacao__capa" />
      ) : (
        <Icone nome={ehRoteiro ? "mapa" : "estrela"} className="publicacao__marca" />
      )}

      <span className="publicacao__tipo">{ehRoteiro ? "Roteiro pronto" : "Dica"}</span>

      <span className="publicacao__texto">
        <span className="publicacao__titulo">{publicacao.titulo}</span>
        <span className="publicacao__resumo">{publicacao.resumo}</span>
        {ehRoteiro && publicacao.dias > 0 ? (
          <>
            <Rota dias={publicacao.dias} />
            <span className="publicacao__medida">
              {plural(publicacao.dias, "dia")}, {plural(publicacao.paradas, "parada")}
            </span>
          </>
        ) : (
          <span className="publicacao__medida">{publicacao.minutosDeLeitura} min de leitura</span>
        )}
      </span>
    </Link>
  );
}

export default CartaoPublicacao;
