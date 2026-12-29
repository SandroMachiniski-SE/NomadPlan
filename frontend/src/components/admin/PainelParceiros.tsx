import { useState, type FormEvent } from "react";
import api from "../../services/api";
import type { Parceiro } from "../../types/passeio";
import { useAcao } from "../../utils/useAcao";
import { useCarregar } from "../../utils/useCarregar";
import ErroComRetentativa from "../ErroComRetentativa";
import Avisos from "./Avisos";

const VAZIO = { nome: "", descricao: "", contatoNome: "", contatoEmail: "", contatoTelefone: "", site: "", observacoes: "" };
type Campos = typeof VAZIO;

const CAMPOS_CURTOS: { nome: keyof Campos; rotulo: string; tipo: string; maximo: number }[] = [
  { nome: "contatoNome", rotulo: "Pessoa de contato", tipo: "text", maximo: 160 },
  { nome: "contatoEmail", rotulo: "E-mail", tipo: "email", maximo: 254 },
  { nome: "contatoTelefone", rotulo: "Telefone", tipo: "tel", maximo: 40 },
  { nome: "site", rotulo: "Site", tipo: "url", maximo: 300 },
];

/** Seção "Parceiros": quem organiza os passeios. No app só aparece o nome. */
function PainelParceiros() {
  const lista = useCarregar<{ dados: Parceiro[] }>("/admin/parceiros");
  const [id, setId] = useState<number | null>(null);
  const [campos, setCampos] = useState<Campos>(VAZIO);
  const { ocupado, erro, aviso, executar, limpar } = useAcao();
  const naLista = useAcao();

  const mudar = (nome: keyof Campos, valor: string) => setCampos((atual) => ({ ...atual, [nome]: valor }));

  function abrir(parceiro: Parceiro | null) {
    setId(parceiro?.id ?? null);
    setCampos(
      parceiro
        ? (Object.fromEntries(Object.keys(VAZIO).map((nome) => [nome, parceiro[nome as keyof Campos] ?? ""])) as Campos)
        : VAZIO,
    );
    limpar();
  }

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();

    const deuCerto = await executar(
      () => (id === null ? api.post("/admin/parceiros", campos) : api.patch(`/admin/parceiros/${id}`, campos)),
      "Não foi possível salvar o parceiro.",
      "Parceiro salvo.",
    );

    if (deuCerto) {
      setId(null);
      setCampos(VAZIO);
      lista.recarregar();
    }
  }

  async function alternarAtivo(parceiro: Parceiro) {
    if (parceiro.ativo && parceiro.passeios > 0 && !window.confirm(`Desativar ${parceiro.nome}? Os passeios dele saem do ar.`)) return;

    await naLista.executar(() => api.patch(`/admin/parceiros/${parceiro.id}`, { ativo: !parceiro.ativo }), "Não foi possível mudar o parceiro.");
    lista.recarregar();
  }

  return (
    <div className="curadoria">
      <form className="card card--pad form" onSubmit={aoEnviar} aria-label="Parceiro">
        <h3>{id === null ? "Novo parceiro" : "Editar parceiro"}</h3>
        <label className="field">
          <span>Nome</span>
          <input type="text" required maxLength={160} value={campos.nome} onChange={(e) => mudar("nome", e.target.value)} />
        </label>
        <p className="muted small">O nome aparece no app. Os campos abaixo só aparecem aqui.</p>
        {CAMPOS_CURTOS.map(({ nome, rotulo, tipo, maximo }) => (
          <label key={nome} className="field">
            <span>
              {rotulo} <span className="field__optional">(opcional)</span>
            </span>
            <input type={tipo} maxLength={maximo} value={campos[nome]} onChange={(e) => mudar(nome, e.target.value)} />
          </label>
        ))}
        <label className="field">
          <span>
            Descrição <span className="field__optional">(opcional)</span>
          </span>
          <textarea rows={3} maxLength={2000} value={campos.descricao} onChange={(e) => mudar("descricao", e.target.value)} />
        </label>
        <label className="field">
          <span>
            Observações internas <span className="field__optional">(opcional)</span>
          </span>
          <textarea rows={3} maxLength={4000} value={campos.observacoes} onChange={(e) => mudar("observacoes", e.target.value)} />
        </label>

        <Avisos erro={erro} aviso={aviso} />
        <div className="form-actions">
          <button type="submit" className="btn btn--primary" disabled={ocupado}>
            {ocupado ? "Salvando..." : "Salvar parceiro"}
          </button>
          {id !== null && (
            <button type="button" className="btn btn--ghost" disabled={ocupado} onClick={() => abrir(null)}>
              Cancelar edição
            </button>
          )}
        </div>
      </form>

      <div className="stack">
        <Avisos erro={naLista.erro} />
        {lista.falha ? (
          <ErroComRetentativa mensagem="Não foi possível carregar os parceiros." aoTentar={lista.recarregar} />
        ) : !lista.dados ? (
          <p className="loading">Carregando parceiros...</p>
        ) : lista.dados.dados.length === 0 ? (
          <p className="muted">Nenhum parceiro cadastrado.</p>
        ) : (
          <ul className="curadoria__lista">
            {lista.dados.dados.map((parceiro) => (
              <li key={parceiro.id} className="card curadoria__item">
                <div>
                  <strong>{parceiro.nome}</strong>
                  <p className="muted small curadoria__contato">
                    {[parceiro.contatoNome, parceiro.contatoEmail, parceiro.contatoTelefone].filter(Boolean).map((dado) => (
                      <span key={dado}>{dado}</span>
                    ))}
                  </p>
                  {parceiro.observacoes && <p className="small">{parceiro.observacoes}</p>}
                </div>
                <div className="cluster">
                  <span className={parceiro.ativo ? "badge badge--success" : "badge"}>{parceiro.ativo ? "Ativo" : "Inativo"}</span>
                  <span className="badge">
                    {parceiro.passeios} {parceiro.passeios === 1 ? "passeio" : "passeios"}
                  </span>
                </div>
                <div className="cluster">
                  <button type="button" className="btn btn--outline btn--sm" aria-label={`Editar: ${parceiro.nome}`} onClick={() => abrir(parceiro)}>
                    Editar
                  </button>
                  <button
                    type="button"
                    className="btn btn--outline btn--sm"
                    disabled={naLista.ocupado}
                    aria-label={`${parceiro.ativo ? "Desativar" : "Ativar"}: ${parceiro.nome}`}
                    onClick={() => void alternarAtivo(parceiro)}
                  >
                    {parceiro.ativo ? "Desativar" : "Ativar"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default PainelParceiros;
