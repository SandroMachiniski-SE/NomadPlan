import { useState } from "react";
import api from "../../services/api";
import type { Interesse, StatusInteresse } from "../../types/passeio";
import { useAcao } from "../../utils/useAcao";
import { useCarregar } from "../../utils/useCarregar";
import ErroComRetentativa from "../ErroComRetentativa";
import Avisos from "./Avisos";
import FiltroDeStatus from "./FiltroDeStatus";

const SITUACAO: Record<StatusInteresse, { rotulo: string; classe: string }> = {
  NOVO: { rotulo: "Novo", classe: "badge badge--accent" },
  ENVIADO_AO_PARCEIRO: { rotulo: "Enviado ao parceiro", classe: "badge badge--primary" },
  CONCLUIDO: { rotulo: "Concluído", classe: "badge badge--success" },
  DESCARTADO: { rotulo: "Descartado", classe: "badge" },
};

const OPCOES = (Object.keys(SITUACAO) as StatusInteresse[]).map((valor) => ({ valor, rotulo: SITUACAO[valor].rotulo }));

const ACOES: { status: StatusInteresse; rotulo: string; quando: StatusInteresse[] }[] = [
  { status: "ENVIADO_AO_PARCEIRO", rotulo: "Marcar como enviado ao parceiro", quando: ["NOVO"] },
  { status: "CONCLUIDO", rotulo: "Concluir", quando: ["NOVO", "ENVIADO_AO_PARCEIRO"] },
  { status: "DESCARTADO", rotulo: "Descartar", quando: ["NOVO", "ENVIADO_AO_PARCEIRO"] },
  { status: "NOVO", rotulo: "Reabrir", quando: ["CONCLUIDO", "DESCARTADO"] },
];

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Seção "Interesses": os pedidos de informação recebidos. O repasse ao parceiro é feito à mão. */
function PainelInteresses() {
  const [status, setStatus] = useState<StatusInteresse | "">("");
  const [passeio, setPasseio] = useState("");
  const filtros = { ...(status ? { status } : {}), ...(passeio ? { passeioId: passeio } : {}) };
  const lista = useCarregar<{ dados: Interesse[] }>("/admin/interesses", filtros);
  const passeios = useCarregar<{ dados: { id: number; titulo: string }[] }>("/admin/passeios");
  const { ocupado, erro, executar } = useAcao();

  async function mudarStatus(interesse: Interesse, novo: StatusInteresse) {
    await executar(() => api.patch(`/admin/interesses/${interesse.id}/status`, { status: novo }), "Não foi possível mudar a situação.");
    lista.recarregar();
  }

  async function excluir(interesse: Interesse) {
    if (!window.confirm(`Excluir os dados de ${interesse.nome}? Não dá para desfazer.`)) return;

    await executar(() => api.delete(`/admin/interesses/${interesse.id}`), "Não foi possível excluir.");
    lista.recarregar();
  }

  const exportar = () =>
    executar(async () => {
      const resposta = await api.get<Blob>("/admin/interesses.csv", { params: filtros, responseType: "blob" });
      const url = URL.createObjectURL(resposta.data);
      const link = document.createElement("a");

      link.href = url;
      link.download = "interesses-nomadplan.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }, "Não foi possível exportar o CSV.");

  return (
    <div className="stack">
      <div className="spread">
        <FiltroDeStatus rotulo="Situação dos interesses" opcoes={OPCOES} valor={status} aoMudar={setStatus} />
        <button type="button" className="btn btn--outline btn--sm" disabled={ocupado} onClick={() => void exportar()}>
          Exportar CSV
        </button>
      </div>
      <label className="field">
        <span>Passeio</span>
        <select value={passeio} onChange={(e) => setPasseio(e.target.value)}>
          <option value="">Todos os passeios</option>
          {passeios.dados?.dados.map((p) => (
            <option key={p.id} value={p.id}>
              {p.titulo}
            </option>
          ))}
        </select>
      </label>

      <Avisos erro={erro} />
      {lista.falha ? (
        <ErroComRetentativa mensagem="Não foi possível carregar os interesses." aoTentar={lista.recarregar} />
      ) : !lista.dados ? (
        <p className="loading">Carregando interesses...</p>
      ) : lista.dados.dados.length === 0 ? (
        <p className="muted">Nenhum pedido aqui.</p>
      ) : (
        <ul className="curadoria__lista">
          {lista.dados.dados.map((interesse) => (
            <li key={interesse.id} className="card curadoria__item">
              <div className="spread">
                <div>
                  <strong>{interesse.nome}</strong>
                  <p className="muted small">
                    {interesse.passeio.titulo} · {interesse.passeio.parceiro.nome} · {quando(interesse.dataCriacao)}
                  </p>
                </div>
                <span className={SITUACAO[interesse.status].classe}>{SITUACAO[interesse.status].rotulo}</span>
              </div>
              <p className="curadoria__contato">
                <a href={`mailto:${interesse.email}`}>{interesse.email}</a>
                {interesse.telefone && <span>{interesse.telefone}</span>}
                {interesse.periodoPretendido && <span>Quando: {interesse.periodoPretendido}</span>}
                {interesse.quantidadePessoas && <span>Pessoas: {interesse.quantidadePessoas}</span>}
              </p>
              {interesse.mensagem && <p className="vitrine-texto">{interesse.mensagem}</p>}
              {interesse.enviadoAoParceiroEm && <p className="muted small">Enviado ao parceiro em {quando(interesse.enviadoAoParceiroEm)}</p>}
              <div className="cluster">
                {ACOES.filter((acao) => acao.quando.includes(interesse.status)).map((acao) => (
                  <button
                    key={acao.status}
                    type="button"
                    className="btn btn--outline btn--sm"
                    disabled={ocupado}
                    onClick={() => void mudarStatus(interesse, acao.status)}
                  >
                    {acao.rotulo}
                  </button>
                ))}
                <button type="button" className="btn btn--danger-outline btn--sm" disabled={ocupado} onClick={() => void excluir(interesse)}>
                  Excluir dados
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default PainelInteresses;
