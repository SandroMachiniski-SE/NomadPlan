import { useState } from "react";
import { iconeDaCategoria } from "../../constants/categorias";
import { urlDoArquivo } from "../../services/api";
import type { Ponto } from "../../types/ponto";
import Icone from "../Icone";

const POR_VEZ = 6;

interface CartoesDePontosProps {
  pontos: Ponto[];
  /** Pontos que já estão no roteiro: id do ponto → dia em que ele entra. */
  noRoteiro: Map<number, number>;
  enviando: boolean;
  aoAdicionar: (ponto: Ponto) => void;
}

/**
 * Os pontos da cidade em cartões, 6 por vez, para adicionar sem abrir a lista. Quem usa troca a `key`
 * quando a cidade, a categoria ou a busca mudam, para voltar aos primeiros 6.
 */
function CartoesDePontos({ pontos, noRoteiro, enviando, aoAdicionar }: CartoesDePontosProps) {
  const [quantos, setQuantos] = useState(POR_VEZ);
  const visiveis = pontos.slice(0, quantos);
  const faltam = pontos.length - visiveis.length;

  if (pontos.length === 0) return null;

  return (
    <div className="cartoes-de-pontos">
      <ul className="cartoes-de-pontos__grade" aria-label="Pontos para adicionar">
        {visiveis.map((ponto) => {
          const dia = noRoteiro.get(ponto.id);

          return (
            <li key={ponto.id} className={dia ? "cartao-ponto cartao-ponto--no-roteiro" : "cartao-ponto"}>
              <div className="ponto-card__capa" data-cat={ponto.categoria}>
                {ponto.imagemUrl ? (
                  <img
                    src={urlDoArquivo(ponto.imagemUrl)}
                    alt=""
                    title={ponto.imagemCredito ?? undefined}
                    loading="lazy"
                    className="ponto-card__imagem"
                  />
                ) : (
                  <Icone nome={iconeDaCategoria(ponto.categoria)} className="ponto-card__icone" />
                )}
              </div>
              <div className="cartao-ponto__corpo">
                <p className="cartao-ponto__nome">{ponto.nome}</p>
                <p className="cartao-ponto__local">
                  {ponto.categoria} · {ponto.cidade}
                </p>
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  disabled={enviando || dia !== undefined}
                  aria-label={dia !== undefined ? `No dia ${dia}: ${ponto.nome}` : `Adicionar: ${ponto.nome}`}
                  onClick={() => aoAdicionar(ponto)}
                >
                  <Icone nome={dia !== undefined ? "check" : "mais"} />
                  {dia !== undefined ? `No dia ${dia}` : "Adicionar"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="cartoes-de-pontos__rodape">
        <span>
          Mostrando {visiveis.length} de {pontos.length}
        </span>
        {faltam > 0 && (
          <button type="button" className="btn btn--outline btn--sm" onClick={() => setQuantos(quantos + POR_VEZ)}>
            Ver mais {Math.min(faltam, POR_VEZ)}
          </button>
        )}
      </div>
    </div>
  );
}

export default CartoesDePontos;
