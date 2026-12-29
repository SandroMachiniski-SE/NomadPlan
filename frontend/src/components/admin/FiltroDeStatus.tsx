interface FiltroDeStatusProps<T extends string> {
  rotulo: string;
  opcoes: { valor: T; rotulo: string }[];
  valor: T | "";
  aoMudar: (valor: T | "") => void;
}

function FiltroDeStatus<T extends string>({ rotulo, opcoes, valor, aoMudar }: FiltroDeStatusProps<T>) {
  return (
    <div className="chips" role="group" aria-label={rotulo}>
      {[{ valor: "" as const, rotulo: "Todos" }, ...opcoes].map((opcao) => (
        <button key={opcao.valor} type="button" className="chip" aria-pressed={valor === opcao.valor} onClick={() => aoMudar(opcao.valor)}>
          {opcao.rotulo}
        </button>
      ))}
    </div>
  );
}

export default FiltroDeStatus;
