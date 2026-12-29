import { Link } from "react-router-dom";
import type { RespostaDicas } from "../../types/dica";
import { useCarregar } from "../../utils/useCarregar";
import CartaoDica from "./CartaoDica";

const MAXIMO = 3;

/** "Dicas deste lugar", na página do ponto. Sem dicas (ou se a busca falhar), a seção não aparece. */
function DicasDoPonto({ idPonto }: { idPonto: number }) {
  const { dados } = useCarregar<RespostaDicas>("/dicas", { pontoId: idPonto, limite: MAXIMO });

  if (!dados?.dados.length) return null;

  return (
    <section className="section" aria-labelledby="titulo-dicas-do-ponto">
      <div className="spread">
        <h2 id="titulo-dicas-do-ponto" className="section__title">
          Dicas deste lugar
        </h2>
        <Link to={`/dicas?ponto=${idPonto}`}>Ver todas{dados.total > MAXIMO ? ` (${dados.total})` : ""}</Link>
      </div>
      <div className="grade-vitrine">
        {dados.dados.map((dica) => (
          <CartaoDica key={dica.id} dica={dica} />
        ))}
      </div>
    </section>
  );
}

export default DicasDoPonto;
