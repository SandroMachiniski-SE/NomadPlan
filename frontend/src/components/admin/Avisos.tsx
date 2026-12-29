import Icone from "../Icone";

/** O que deu errado ou certo na última ação de um painel. */
function Avisos({ erro, aviso }: { erro: string | null; aviso?: string | null }) {
  return (
    <>
      {erro && (
        <div className="alert alert--error" role="alert">
          <Icone nome="alerta" />
          <p>{erro}</p>
        </div>
      )}
      {aviso && (
        <div className="alert alert--success" role="status">
          <Icone nome="check" />
          <p>{aviso}</p>
        </div>
      )}
    </>
  );
}

export default Avisos;
