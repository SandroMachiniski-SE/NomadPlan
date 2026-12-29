import { Link } from "react-router-dom";
import { urlDoArquivo } from "../../services/api";
import type { Dica } from "../../types/dica";
import Icone from "../Icone";

/** Marca "N dicas" ao lado de uma parada. É informação extra: não conta como parada, tempo nem custo. */
function DicasDaParada({ dicas }: { dicas: Dica[] | undefined }) {
  if (!dicas?.length) return null;

  return (
    <details className="dicas-parada">
      <summary>
        <Icone nome="instagram" />
        {dicas.length} {dicas.length === 1 ? "dica" : "dicas"}
      </summary>
      <ul>
        {dicas.map((dica) => (
          <li key={dica.id}>
            {dica.imagemUrl && <img src={urlDoArquivo(dica.imagemUrl)} alt="" loading="lazy" />}
            <Link to={`/dicas/${dica.id}`}>{dica.titulo}</Link>
            <a href={dica.linkInstagram} target="_blank" rel="noopener noreferrer" className="btn btn--outline btn--sm">
              Abrir no Instagram
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default DicasDaParada;
