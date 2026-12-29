import { Link } from "react-router-dom";
import { urlDoArquivo } from "../../services/api";
import type { Dica } from "../../types/dica";
import Icone from "../Icone";

function CartaoDica({ dica }: { dica: Dica }) {
  return (
    <article className="card cartao-vitrine cartao-vitrine--dica">
      <div className="cartao-vitrine__capa">
        {dica.imagemUrl ? <img src={urlDoArquivo(dica.imagemUrl)} alt="" loading="lazy" /> : <Icone nome="instagram" />}
        {dica.ponto && (
          <span className="cartao-vitrine__etiqueta">
            <Icone nome="pin" />
            {dica.ponto.nome}
          </span>
        )}
      </div>
      <div className="cartao-vitrine__corpo">
        <h2 className="card__title">{dica.titulo}</h2>
        {dica.anotacao && <p className="muted cartao-vitrine__resumo">{dica.anotacao}</p>}
        <Link to={`/dicas/${dica.id}`} className="btn btn--outline cartao-vitrine__acao" aria-label={`Ver dica: ${dica.titulo}`}>
          Ver dica
        </Link>
      </div>
    </article>
  );
}

export default CartaoDica;
