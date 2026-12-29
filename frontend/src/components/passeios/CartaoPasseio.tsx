import { Link } from "react-router-dom";
import { urlDoArquivo } from "../../services/api";
import type { Passeio } from "../../types/passeio";
import { duracaoDoPasseio, precoDoPasseio } from "../../utils/passeio";
import Icone from "../Icone";

function CartaoPasseio({ passeio }: { passeio: Passeio }) {
  const duracao = duracaoDoPasseio(passeio);

  return (
    <article className="card cartao-vitrine cartao-vitrine--passeio">
      <div className="cartao-vitrine__capa">
        {passeio.imagemUrl ? <img src={urlDoArquivo(passeio.imagemUrl)} alt="" loading="lazy" /> : <Icone nome="montanha" />}
      </div>
      <div className="cartao-vitrine__corpo">
        <p className="muted small">{passeio.parceiro.nome}</p>
        <h2 className="card__title">{passeio.titulo}</h2>
        <p className="cartao-vitrine__dados">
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
        {passeio.etiquetas.length > 0 && (
          <div className="cluster">
            {passeio.etiquetas.map((etiqueta) => (
              <span key={etiqueta} className="badge">
                {etiqueta}
              </span>
            ))}
          </div>
        )}
        <div className="cartao-vitrine__pe">
          <strong>{precoDoPasseio(passeio)}</strong>
          <Link to={`/passeios/${passeio.id}`} className="btn btn--outline" aria-label={`Ver passeio: ${passeio.titulo}`}>
            Ver passeio
          </Link>
        </div>
      </div>
    </article>
  );
}

export default CartaoPasseio;
