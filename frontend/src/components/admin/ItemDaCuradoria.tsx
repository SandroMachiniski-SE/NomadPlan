import type { ReactNode } from "react";
import type { StatusPublicacao } from "../../types/dica";

const SITUACAO: Record<StatusPublicacao, { rotulo: string; classe: string }> = {
  RASCUNHO: { rotulo: "Rascunho", classe: "badge badge--warning" },
  PUBLICADO: { rotulo: "Publicado", classe: "badge badge--success" },
  ARQUIVADO: { rotulo: "Arquivado", classe: "badge" },
};

interface ItemDaCuradoriaProps {
  titulo: string;
  detalhe: string;
  status: StatusPublicacao;
  destaque: boolean;
  ocupado: boolean;
  aoEditar: () => void;
  aoMudarStatus: (status: StatusPublicacao) => void;
  children?: ReactNode;
}

/** Uma dica ou um passeio na lista do painel, com as ações de publicar, arquivar e editar. */
function ItemDaCuradoria({ titulo, detalhe, status, destaque, ocupado, aoEditar, aoMudarStatus, children }: ItemDaCuradoriaProps) {
  const mudarPara = (novo: StatusPublicacao, rotulo: string, classe = "btn btn--outline btn--sm") => (
    <button type="button" className={classe} disabled={ocupado} aria-label={`${rotulo}: ${titulo}`} onClick={() => aoMudarStatus(novo)}>
      {rotulo}
    </button>
  );

  return (
    <li className="card curadoria__item">
      <div>
        <strong>{titulo}</strong>
        <p className="muted small">{detalhe}</p>
      </div>
      <div className="cluster">
        <span className={SITUACAO[status].classe}>{SITUACAO[status].rotulo}</span>
        {destaque && <span className="badge badge--accent">Destaque</span>}
      </div>
      <div className="cluster">
        <button type="button" className="btn btn--outline btn--sm" disabled={ocupado} aria-label={`Editar: ${titulo}`} onClick={aoEditar}>
          Editar
        </button>
        {status !== "PUBLICADO" && mudarPara("PUBLICADO", "Publicar", "btn btn--success btn--sm")}
        {status !== "ARQUIVADO" && mudarPara("ARQUIVADO", "Arquivar")}
        {status !== "RASCUNHO" && mudarPara("RASCUNHO", "Voltar a rascunho", "btn btn--ghost btn--sm")}
        {children}
      </div>
    </li>
  );
}

export default ItemDaCuradoria;
