import { useId, useState, type KeyboardEvent } from "react";
import type { Ponto } from "../../types/ponto";

interface CampoPontoProps {
  /** O que aparece no campo: o que a pessoa digitou ou o ponto escolhido. */
  texto: string;
  /** Resultados do servidor para a cidade, a categoria e o texto atuais. */
  pontos: Ponto[];
  /** Já há um ponto da lista escolhido, ou a pessoa decidiu usar o nome como está. */
  resolvido: boolean;
  aoDigitar: (texto: string) => void;
  aoEscolher: (ponto: Ponto) => void;
  aoUsarTexto: () => void;
}

/**
 * Campo do ponto turístico: digitar busca na lista; o que não existir pode entrar com o nome digitado.
 * Segue o padrão de "combobox" com lista (setas, Enter e Escape funcionam).
 */
function CampoPonto({ texto, pontos, resolvido, aoDigitar, aoEscolher, aoUsarTexto }: CampoPontoProps) {
  const id = useId();
  const [aberta, setAberta] = useState(false);
  const [ativa, setAtiva] = useState(-1);
  const nome = texto.trim();
  const podeUsarTexto = !resolvido && nome !== "";

  const opcoes = [
    ...pontos.map((ponto) => ({ chave: String(ponto.id), rotulo: `${ponto.nome} - ${ponto.cidade}`, escolher: () => aoEscolher(ponto) })),
    ...(podeUsarTexto ? [{ chave: "texto", rotulo: `Usar “${nome}” como está`, escolher: aoUsarTexto }] : []),
  ];
  // A lista muda enquanto a pessoa digita: a opção marcada nunca fica além do fim.
  const marcada = Math.min(ativa, opcoes.length - 1);

  function fechar() {
    setAberta(false);
    setAtiva(-1);
  }

  function escolher(indice: number) {
    opcoes[indice].escolher();
    fechar();
  }

  function aoTeclar(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      evento.preventDefault();

      if (!aberta) {
        setAberta(true);
        setAtiva(0);
        return;
      }

      const passo = evento.key === "ArrowDown" ? 1 : -1;
      setAtiva(Math.max(0, Math.min(marcada + passo, opcoes.length - 1)));
    } else if (evento.key === "Enter" && aberta) {
      // Com a lista aberta, Enter escolhe; não envia o formulário.
      evento.preventDefault();
      if (marcada >= 0) escolher(marcada);
    } else if (evento.key === "Escape" && aberta) {
      evento.preventDefault();
      fechar();
    }
  }

  return (
    <div className="field campo-ponto">
      <label htmlFor={id}>Ponto turístico *</label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={aberta}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={aberta && marcada >= 0 ? `${id}-${opcoes[marcada].chave}` : undefined}
        autoComplete="off"
        maxLength={160}
        placeholder="Digite o nome ou escolha na lista"
        value={texto}
        onChange={(e) => {
          aoDigitar(e.target.value);
          setAberta(true);
          setAtiva(-1);
        }}
        onFocus={(e) => {
          // Com um ponto já escolhido, digitar de novo substitui o nome inteiro.
          e.target.select();
          setAberta(true);
        }}
        onClick={() => setAberta(true)}
        onBlur={fechar}
        onKeyDown={aoTeclar}
      />

      {aberta && (
        // Sem isto, clicar na lista (ou na barra de rolagem) tiraria o foco do campo e a fecharia.
        <ul id={`${id}-lista`} role="listbox" aria-label="Pontos encontrados" className="campo-ponto__lista" onMouseDown={(e) => e.preventDefault()}>
          {opcoes.map((opcao, indice) => (
            <li
              key={opcao.chave}
              id={`${id}-${opcao.chave}`}
              role="option"
              aria-selected={indice === marcada}
              className={opcao.chave === "texto" ? "campo-ponto__opcao campo-ponto__opcao--texto" : "campo-ponto__opcao"}
              onClick={() => escolher(indice)}
            >
              {opcao.rotulo}
            </li>
          ))}
          {opcoes.length === 0 && (
            <li role="presentation" className="campo-ponto__vazio">
              Nenhum ponto para mostrar.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export default CampoPonto;
