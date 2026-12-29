import { useState, type FormEvent } from "react";
import api from "../../services/api";
import type { ResumoOrcamentoRoteiro } from "../../types/roteiro";
import { extrairMensagemErro } from "../../utils/erro";
import { aceitarDigitacaoDeValor, formatarMoeda, lerValorEmCentavos } from "../../utils/formatar";
import { paisPelaSigla } from "../../constants/paises";
import { useCotacoes } from "../../services/cambio";
import { CAMBIO_DE_RUA_DIFERENTE, descreverCotacao, formatarNaMoeda, nomeDaMoeda } from "../../utils/cambio";
import { rotuloDoDia } from "../../utils/roteiro";

interface PainelOrcamentoProps {
  idRoteiro: number;
  resumo: ResumoOrcamentoRoteiro;
  dataInicio: string | null;
  /** Quantas pessoas viajam (o custo "por pessoa" das paradas é multiplicado por este número). */
  numeroPessoas?: number;
  /** Países do roteiro: as moedas deles vêm primeiro na troca de moeda. */
  paises?: string[];
  aoSalvar: () => void | Promise<void>;
  somenteLeitura?: boolean;
}

// Orçamento simples: soma dos custos previstos por dia e no total, comparada ao teto
// de gastos que a pessoa definir.
function PainelOrcamento({
  idRoteiro,
  resumo,
  dataInicio,
  numeroPessoas = 1,
  paises = [],
  aoSalvar,
  somenteLeitura = false,
}: PainelOrcamentoProps) {
  const [teto, setTeto] = useState(
    resumo.orcamentoCentavos != null ? (resumo.orcamentoCentavos / 100).toFixed(2).replace(".", ",") : "",
  );
  const [pessoas, setPessoas] = useState(String(numeroPessoas));
  const [salvandoPessoas, setSalvandoPessoas] = useState(false);
  const [erroPessoas, setErroPessoas] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // A conta e o teto são sempre em reais; a outra moeda é só um jeito de ver os mesmos valores.
  const [moeda, setMoeda] = useState("BRL");
  const cotacoes = useCotacoes();
  const cotacao = cotacoes.find((c) => c.moeda === moeda);
  const formatar = (centavos: number) => (cotacao ? formatarNaMoeda(centavos, cotacao) : formatarMoeda(centavos));
  const moedasDaViagem = paises.map((sigla) => paisPelaSigla(sigla).moeda);
  const opcoesDeMoeda = [...cotacoes]
    .sort((a, b) => Number(moedasDaViagem.includes(b.moeda)) - Number(moedasDaViagem.includes(a.moeda)))
    .map((c) => c.moeda);

  const dias = Object.keys(resumo.porDia)
    .map(Number)
    .sort((a, b) => a - b);
  const estourou = resumo.restanteCentavos !== null && resumo.restanteCentavos < 0;
  const percentual =
    resumo.orcamentoCentavos && resumo.orcamentoCentavos > 0
      ? Math.min(100, Math.round((resumo.totalCentavos / resumo.orcamentoCentavos) * 100))
      : 0;

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();

    const centavos = lerValorEmCentavos(teto);

    if (Number.isNaN(centavos) || (centavos !== null && centavos > 100_000_000)) {
      setErro("Informe um valor válido, como 1500,00.");
      return;
    }

    try {
      setSalvando(true);
      setErro(null);

      await api.patch(`/roteiros/${idRoteiro}/anotacoes`, { orcamentoCentavos: centavos });
      await aoSalvar();
    } catch (err) {
      console.error(err);
      setErro(extrairMensagemErro(err, "Não foi possível salvar o orçamento."));
    } finally {
      setSalvando(false);
    }
  }

  async function aoEnviarPessoas(evento: FormEvent) {
    evento.preventDefault();

    const quantas = Number(pessoas);

    if (pessoas.trim() === "" || !Number.isInteger(quantas) || quantas < 1 || quantas > 100) {
      setErroPessoas("Informe o número de pessoas, de 1 a 100.");
      return;
    }

    try {
      setSalvandoPessoas(true);
      setErroPessoas(null);

      await api.patch(`/roteiros/${idRoteiro}/anotacoes`, { numeroPessoas: quantas });
      await aoSalvar();
    } catch (err) {
      console.error(err);
      setErroPessoas(extrairMensagemErro(err, "Não foi possível salvar o número de pessoas."));
    } finally {
      setSalvandoPessoas(false);
    }
  }

  return (
    <section className="card card--pad stack" aria-labelledby="titulo-orcamento">
      <h2 id="titulo-orcamento">Orçamento</h2>

      {opcoesDeMoeda.length > 0 && (
        <label className="field">
          <span>Ver valores em</span>
          <select value={cotacao ? moeda : "BRL"} onChange={(e) => setMoeda(e.target.value)}>
            <option value="BRL">Real (BRL)</option>
            {opcoesDeMoeda.map((opcao) => (
              <option key={opcao} value={opcao}>
                {nomeDaMoeda(opcao)} ({opcao})
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="orcamento__total">
        <span className="muted">Previsto na viagem</span>
        <strong data-testid="orcamento-total">{formatar(resumo.totalCentavos)}</strong>
      </div>

      {cotacao && (
        <p className="muted small">
          {formatarMoeda(resumo.totalCentavos)} em reais. Cotação oficial: {descreverCotacao(cotacao)}.
          {CAMBIO_DE_RUA_DIFERENTE.has(moeda) && " Neste país, o câmbio do dia a dia pode ser bem diferente do oficial."}
        </p>
      )}

      {resumo.orcamentoCentavos !== null && (
        <>
          <div
            className={estourou ? "barra barra--estourou" : "barra"}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percentual}
            aria-label="Parte do orçamento já prevista"
          >
            <span style={{ width: `${percentual}%` }} />
          </div>

          <p className={estourou ? "orcamento__saldo orcamento__saldo--estourou" : "orcamento__saldo"}>
            {estourou
              ? `Acima do teto em ${formatar(-(resumo.restanteCentavos ?? 0))}`
              : `Ainda cabem ${formatar(resumo.restanteCentavos ?? 0)} de ${formatar(resumo.orcamentoCentavos)}`}
          </p>
        </>
      )}

      {(resumo.combustivelCentavos ?? 0) > 0 && (
        <div className="orcamento__total">
          <span className="muted">Combustível da viagem de carro</span>
          <strong>{formatar(resumo.combustivelCentavos ?? 0)}</strong>
        </div>
      )}

      {dias.length > 0 && (
        <ul className="orcamento__dias">
          {dias.map((dia) => (
            <li key={dia}>
              <span>{rotuloDoDia(dia, dataInicio)}</span>
              <strong>{formatar(resumo.porDia[dia])}</strong>
            </li>
          ))}
        </ul>
      )}

      {resumo.paradasSemCusto > 0 && !somenteLeitura && (
        <p className="muted small">
          {resumo.paradasSemCusto} {resumo.paradasSemCusto === 1 ? "parada ainda está" : "paradas ainda estão"} sem custo
          informado. Use &ldquo;Observação e custo&rdquo; em cada parada.
        </p>
      )}

      {!somenteLeitura && (
      <form onSubmit={aoEnviar} className="form">
        <label className="field">
          <span>
            Teto de gastos <span className="field__optional">(R$, opcional)</span>
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={teto}
            onChange={(e) => { const digitado = e.target.value; setTeto((anterior) => aceitarDigitacaoDeValor(anterior, digitado)); }}
            placeholder="Ex.: 1500,00"
          />
          <span className="field__hint">Só números, com vírgula para os centavos.</span>
        </label>

        {erro && (
          <div className="alert alert--error" role="alert">
            <p>{erro}</p>
          </div>
        )}

        <div>
          <button type="submit" className="btn btn--outline btn--sm" disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar teto"}
          </button>
        </div>
      </form>
      )}

      {!somenteLeitura && (
        <form onSubmit={aoEnviarPessoas} className="form">
          <label className="field">
            <span>Número de pessoas</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={pessoas}
              aria-label="Número de pessoas"
              onChange={(e) => setPessoas(e.target.value.replace(/[^0-9]/g, ""))}
            />
            <span className="field__hint">Multiplica os custos das paradas marcados como “por pessoa”.</span>
          </label>

          {erroPessoas && (
            <div className="alert alert--error" role="alert">
              <p>{erroPessoas}</p>
            </div>
          )}

          <div>
            <button type="submit" className="btn btn--outline btn--sm" disabled={salvandoPessoas}>
              {salvandoPessoas ? "Salvando..." : "Salvar nº de pessoas"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export default PainelOrcamento;
