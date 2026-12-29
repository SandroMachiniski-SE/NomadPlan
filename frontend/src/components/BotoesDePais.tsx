import { PAISES } from "../constants/paises";

interface BotoesDePaisProps {
  pais: string;
  aoEscolher: (sigla: string) => void;
  /** Sobre a imagem do topo da página inicial. */
  noTopo?: boolean;
}

/** País onde procurar a cidade: um botão por país, com um sempre marcado. */
function BotoesDePais({ pais, aoEscolher, noTopo = false }: BotoesDePaisProps) {
  return (
    <div className={noTopo ? "chips hero__chips hero__paises" : "chips"} role="group" aria-label="País do destino">
      {PAISES.map(({ sigla, nome }) => (
        <button
          key={sigla}
          type="button"
          className={noTopo ? "chip chip--hero" : "chip"}
          aria-pressed={pais === sigla}
          onClick={() => aoEscolher(sigla)}
        >
          {nome}
        </button>
      ))}
    </div>
  );
}

export default BotoesDePais;
