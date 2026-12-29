import { useState, type FormEvent } from "react";
import api from "../../services/api";
import type { ItemRoteiro, PeriodoDoDia } from "../../types/roteiro";
import { extrairMensagemErro } from "../../utils/erro";
import { aceitarDigitacaoDeValor, formatarMoeda, lerValorEmCentavos } from "../../utils/formatar";
import { nomeDoItem, ROTULO_PERIODO } from "../../utils/roteiro";
import { paisPelaSigla } from "../../constants/paises";
import { useCotacoes } from "../../services/cambio";
import { descreverCotacao, formatarNaMoeda } from "../../utils/cambio";
import Icone from "../Icone";
import type { Posicao } from "../MapaDeLocalizacao";
import LocalDaParada from "./LocalDaParada";

interface DetalhesDaParadaProps {
  idRoteiro: number;
  item: ItemRoteiro;
  /** Chamado depois de salvar, para recarregar o roteiro. */
  aoSalvar: () => void | Promise<void>;
  /** Leitores veem observação e custo, mas não editam. */
  somenteLeitura?: boolean;
  /** Quantas pessoas viajam: o custo "por pessoa" é multiplicado por este número no orçamento. */
  numeroPessoas?: number;
  /** Cidade em volta da qual o mapa da hospedagem procura (a das paradas do dia ou a do roteiro). */
  cidadeDoMapa?: string;
}

// Observação, custo previsto e período de uma parada (e o título, se for atividade livre):
// mostra o que há e abre um formulário curto.
function DetalhesDaParada({ idRoteiro, item, aoSalvar, somenteLeitura = false,
  numeroPessoas = 1,
  cidadeDoMapa = "",
}: DetalhesDaParadaProps) {
  // Parada em outro país: o valor em reais vem acompanhado do valor na moeda de lá.
  const { moeda } = paisPelaSigla(item.pais);
  const cotacao = useCotacoes(moeda !== "BRL").find((c) => c.moeda === moeda);
  const [editando, setEditando] = useState(false);
  const [observacao, setObservacao] = useState(item.observacao ?? "");
  const [custo, setCusto] = useState(
    item.custoCentavos != null ? (item.custoCentavos / 100).toFixed(2).replace(".", ",") : "",
  );
  const [porPessoa, setPorPessoa] = useState(item.custoPorPessoa ?? false);
  const [periodo, setPeriodo] = useState<PeriodoDoDia | "">(item.periodo ?? "");
  const [titulo, setTitulo] = useState(item.titulo ?? "");
  const posicaoDoItem = (): Posicao | null =>
    item.latitude != null && item.longitude != null ? { latitude: item.latitude, longitude: item.longitude } : null;
  const [posicao, setPosicao] = useState<Posicao | null>(posicaoDoItem);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const ehAtividade = item.ponto === null;
  // A hospedagem digitada (parada livre de pernoite) pode ter o lugar marcado no mapa.
  // Parada digitada: a hospedagem sempre pode ter local; o ponto digitado, quando já tem um marcado.
  const temLocal = ehAtividade && (item.pernoite || (item.latitude != null && item.longitude != null));

  function abrir() {
    setObservacao(item.observacao ?? "");
    setPeriodo(item.periodo ?? "");
    setPorPessoa(item.custoPorPessoa ?? false);
    setTitulo(item.titulo ?? "");
    setPosicao(posicaoDoItem());
    setCusto(item.custoCentavos != null ? (item.custoCentavos / 100).toFixed(2).replace(".", ",") : "");
    setErro(null);
    setEditando(true);
  }

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();

    const custoCentavos = lerValorEmCentavos(custo);

    if (Number.isNaN(custoCentavos) || (custoCentavos !== null && custoCentavos > 100_000_000)) {
      setErro("Informe um valor válido, como 25,90.");
      return;
    }

    if (ehAtividade && !titulo.trim()) {
      setErro("A atividade precisa de um título.");
      return;
    }

    try {
      setSalvando(true);
      setErro(null);

      await api.patch(`/roteiros/${idRoteiro}/itens/${item.id}`, {
        observacao: observacao.trim() || null,
        custoCentavos,
        custoPorPessoa: porPessoa,
        ...(item.pernoite ? {} : { periodo: periodo || null }),
        ...(ehAtividade ? { titulo: titulo.trim() } : {}),
        ...(temLocal ? { latitude: posicao?.latitude ?? null, longitude: posicao?.longitude ?? null } : {}),
      });

      setEditando(false);
      await aoSalvar();
    } catch (err) {
      console.error(err);
      setErro(extrairMensagemErro(err, "Não foi possível salvar os detalhes da parada."));
    } finally {
      setSalvando(false);
    }
  }

  const centavosDigitados = lerValorEmCentavos(custo);

  if (editando) {
    return (
      <form onSubmit={aoEnviar} className="form detalhes-parada">
        <div className="form-grid">
          {ehAtividade && (
            <label className="field">
              <span>{item.pernoite ? "Onde vai dormir" : "O que fazer"}</span>
              <input type="text" maxLength={160} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
            </label>
          )}

          {!item.pernoite && (
            <label className="field">
              <span>Período</span>
              <select
                value={periodo}
                onChange={(e) => setPeriodo(e.target.value as PeriodoDoDia | "")}
                aria-label={`Período de ${nomeDoItem(item)}`}
              >
                <option value="">Sem período</option>
                {(Object.keys(ROTULO_PERIODO) as PeriodoDoDia[]).map((opcao) => (
                  <option key={opcao} value={opcao}>
                    {ROTULO_PERIODO[opcao]}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="field">
            <span>
              Observação <span className="field__optional">(opcional)</span>
            </span>
            <input
              type="text"
              maxLength={500}
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: reservar mesa, levar documento"
            />
          </label>

          <label className="field">
            <span>
              Custo previsto <span className="field__optional">(R$, opcional)</span>
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={custo}
              onChange={(e) => { const digitado = e.target.value; setCusto((anterior) => aceitarDigitacaoDeValor(anterior, digitado)); }}
              placeholder="0,00"
              aria-label={`Custo previsto de ${nomeDoItem(item)}`}
            />
            <span className="field__hint">Só números, com vírgula para os centavos.</span>
            {cotacao && (
              <span className="field__hint">
                {centavosDigitados ? `Cerca de ${formatarNaMoeda(centavosDigitados, cotacao)}. ` : ""}
                {descreverCotacao(cotacao)}.
              </span>
            )}
          </label>

          <div className="stack stack--sm">
            <fieldset className="custo-tipo">
              <legend>Esse valor é</legend>
              <label>
                <input
                  type="radio"
                  name={`custo-tipo-${item.id}`}
                  checked={!porPessoa}
                  onChange={() => setPorPessoa(false)}
                />
                Custo total do local
              </label>
              <label>
                <input
                  type="radio"
                  name={`custo-tipo-${item.id}`}
                  checked={porPessoa}
                  onChange={() => setPorPessoa(true)}
                />
                Custo por pessoa
              </label>
            </fieldset>
            {porPessoa && (
              <span className="field__hint">
                {numeroPessoas > 1
                  ? `Multiplicado por ${numeroPessoas} pessoas no orçamento.`
                  : "Informe o nº de pessoas no Orçamento para multiplicar."}
              </span>
            )}
          </div>
        </div>

        {temLocal && <LocalDaParada nome={titulo} cidade={cidadeDoMapa} posicao={posicao} aoMudar={setPosicao} />}

        {erro && (
          <div className="alert alert--error" role="alert">
            <p>{erro}</p>
          </div>
        )}

        <div className="form-actions">
          <button type="submit" className="btn btn--primary btn--sm" disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditando(false)}>
            Cancelar
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="detalhes-parada">
      {item.observacao && <p className="parada__obs">{item.observacao}</p>}

      <div className="cluster">
        {item.custoCentavos != null && (
          <span
            className="badge badge--accent"
            title={item.custoPorPessoa ? "Custo previsto por pessoa" : "Custo previsto do local inteiro"}
          >
            {formatarMoeda(item.custoCentavos)}
            {item.custoPorPessoa
              ? numeroPessoas > 1
                ? ` por pessoa (${formatarMoeda(item.custoCentavos * numeroPessoas)} no total)`
                : " por pessoa"
              : ""}
          </span>
        )}

        {item.custoCentavos != null && item.custoCentavos > 0 && cotacao && (
          <span className="muted small">
            Cerca de {formatarNaMoeda(item.custoCentavos, cotacao)}
            {item.custoPorPessoa ? " por pessoa" : ""} ({descreverCotacao(cotacao)})
          </span>
        )}

        {!somenteLeitura && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={abrir}>
            <Icone nome="editar" />
            {item.observacao || item.custoCentavos != null ? "Editar detalhes" : item.pernoite ? "Observação e custo" : "Período, observação e custo"}
          </button>
        )}
      </div>
    </div>
  );
}

export default DetalhesDaParada;
