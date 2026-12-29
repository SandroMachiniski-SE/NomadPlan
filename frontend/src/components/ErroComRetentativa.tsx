import Icone from "./Icone";

function ErroComRetentativa({ mensagem, aoTentar }: { mensagem: string; aoTentar: () => void }) {
  return (
    <div className="alert alert--error" role="alert">
      <Icone nome="alerta" />
      <div className="stack stack--sm">
        <p>{mensagem}</p>
        <button type="button" className="btn btn--outline btn--sm vitrine-tentar" onClick={aoTentar}>
          Tentar de novo
        </button>
      </div>
    </div>
  );
}

export default ErroComRetentativa;
