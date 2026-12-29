import { useState } from "react";
import api from "../../services/api";
import type { DocumentoDeViagem, DocumentosDoPais } from "../../types/roteiro";
import { extrairMensagemErro } from "../../utils/erro";
import { formatarDiaDaCotacao } from "../../utils/cambio";

interface DocumentosDaViagemProps {
  idRoteiro: number;
  paises: DocumentosDoPais[];
  conferidoEm?: string;
  aoMudar: () => void | Promise<void>;
  somenteLeitura?: boolean;
}

const CONDICAO: Record<DocumentoDeViagem["quando"], string | null> = {
  sempre: null,
  menor: "Se levar menor de 18 anos",
  carro: "Se for de carro",
};

// Documentos para entrar em cada país do roteiro, já preenchidos: a pessoa só marca o que separou.
function DocumentosDaViagem({ idRoteiro, paises, conferidoEm, aoMudar, somenteLeitura = false }: DocumentosDaViagemProps) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // O visto aparece na hora; o valor do servidor só chega depois de recarregar o roteiro.
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});

  if (paises.length === 0) return null;

  const estaFeito = (item: DocumentoDeViagem) => marcados[item.codigo] ?? item.feito;

  async function marcar(codigo: string, feito: boolean) {
    setMarcados({ [codigo]: feito });

    try {
      setOcupado(true);
      setErro(null);
      await api.put(`/roteiros/${idRoteiro}/documentos/${codigo}`, { feito });
      await aoMudar();
    } catch (err) {
      console.error(err);
      setErro(extrairMensagemErro(err, "Não foi possível marcar o documento."));
    } finally {
      setMarcados({});
      setOcupado(false);
    }
  }

  return (
    <section className="card card--pad stack documentos" aria-labelledby="titulo-documentos">
      <h2 id="titulo-documentos">Documentos para cruzar a fronteira</h2>
      <p className="muted small">
        Para brasileiros em viagem de turismo. As regras mudam: confira com o consulado antes de viajar.
        {conferidoEm && ` Lista revisada em ${formatarDiaDaCotacao(conferidoEm)}.`}
      </p>

      {paises.map(({ pais, nome, itens }) => {
        // Os que dependem da situação (carro, menor de idade) não entram na conta do que falta.
        const obrigatorios = itens.filter((item) => item.quando === "sempre");

        return (
          <div key={pais} className="stack stack--sm">
            <div className="cluster spread">
              <h3>{nome}</h3>
              <span className="badge badge--primary">
                {obrigatorios.filter(estaFeito).length} de {obrigatorios.length}
              </span>
            </div>

            <ul className="checklist">
              {itens.map((item) => (
                <li key={item.codigo} className={estaFeito(item) ? "checklist__item checklist__item--feito" : "checklist__item"}>
                  <div className="documentos__item">
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={estaFeito(item)}
                        disabled={ocupado || somenteLeitura}
                        onChange={(e) => void marcar(item.codigo, e.target.checked)}
                      />
                      <span>{item.texto}</span>
                    </label>
                    <p className="muted small">
                      {CONDICAO[item.quando] && <strong>{CONDICAO[item.quando]}. </strong>}
                      {item.detalhe}
                    </p>
                    <p className="small documentos__fonte">
                      {item.confirmar && <span className="badge badge--warning">Confirme antes de viajar</span>}{" "}
                      Fonte:{" "}
                      <a href={item.fonte.url} target="_blank" rel="noopener noreferrer">
                        {item.fonte.nome}
                      </a>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {erro && (
        <div className="alert alert--error" role="alert">
          <p>{erro}</p>
        </div>
      )}
    </section>
  );
}

export default DocumentosDaViagem;
