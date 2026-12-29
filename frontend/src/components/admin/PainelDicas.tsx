import { useState, type FormEvent } from "react";
import api, { urlDoArquivo } from "../../services/api";
import { salvarComCapa } from "../../services/admin";
import { useAuth } from "../../context/useAuth";
import type { ConexaoInstagram } from "../../types/configuracao";
import type { DicaDoAdmin, StatusPublicacao } from "../../types/dica";
import type { RespostaRoteiros } from "../../types/roteiro";
import { useAcao } from "../../utils/useAcao";
import { useCarregar } from "../../utils/useCarregar";
import { useEspera } from "../../utils/useEspera";
import ErroComRetentativa from "../ErroComRetentativa";
import Avisos from "./Avisos";
import BuscaDePonto, { type PontoEscolhido } from "./BuscaDePonto";
import FiltroDeStatus from "./FiltroDeStatus";
import ItemDaCuradoria from "./ItemDaCuradoria";
import { OPCOES_DE_STATUS } from "./opcoesDeStatus";
import SeletorDeReels from "./SeletorDeReels";

interface Edicao {
  id: number | null;
  titulo: string;
  anotacao: string;
  linkInstagram: string;
  perfilOrigem: string;
  imagemUrl: string | null;
  imagemCredito: string;
  destaque: boolean;
  ponto: PontoEscolhido | null;
  roteiro: { id: number; nome: string } | null;
}

const NOVA: Edicao = {
  id: null,
  titulo: "",
  anotacao: "",
  linkInstagram: "",
  perfilOrigem: "",
  imagemUrl: null,
  imagemCredito: "",
  destaque: false,
  ponto: null,
  roteiro: null,
};

const paraEdicao = (d: DicaDoAdmin): Edicao => ({
  id: d.id,
  titulo: d.titulo,
  anotacao: d.anotacao ?? "",
  linkInstagram: d.linkInstagram,
  perfilOrigem: d.perfilOrigem ?? "",
  imagemUrl: d.imagemUrl,
  imagemCredito: d.imagemCredito ?? "",
  destaque: d.destaque,
  ponto: d.ponto,
  roteiro: d.roteiro,
});

/** Seção "Dicas" do painel: cadastro à mão ou a partir dos Reels da conta, e a lista com as ações. */
function PainelDicas() {
  const { usuario } = useAuth();
  const [status, setStatus] = useState<StatusPublicacao | "">("");
  const [busca, setBusca] = useState("");
  const buscaParada = useEspera(busca.trim());
  const lista = useCarregar<{ dados: DicaDoAdmin[] }>("/admin/dicas", {
    ...(status ? { status } : {}),
    ...(buscaParada ? { busca: buscaParada } : {}),
  });
  const conexao = useCarregar<ConexaoInstagram>("/admin/instagram");
  const roteiros = useCarregar<RespostaRoteiros>("/roteiros");
  const [edicao, setEdicao] = useState<Edicao>(NOVA);
  const [capa, setCapa] = useState<File | null>(null);
  // Trocar a chave recria o formulário: é o que esvazia o campo de arquivo.
  const [formulario, setFormulario] = useState(0);
  const { ocupado, erro, aviso, executar, limpar } = useAcao();
  const naLista = useAcao();

  const mudar = (campos: Partial<Edicao>) => setEdicao((atual) => ({ ...atual, ...campos }));
  const meusRoteiros = roteiros.dados?.dados.filter((r) => r.idUsuario === usuario?.id) ?? [];
  // O roteiro já ligado pode ser de outra pessoa (compartilhado): continua entre as opções.
  const opcoesDeRoteiro =
    edicao.roteiro && !meusRoteiros.some((r) => r.id === edicao.roteiro?.id) ? [edicao.roteiro, ...meusRoteiros] : meusRoteiros;

  function abrir(nova: Edicao) {
    setEdicao(nova);
    setCapa(null);
    setFormulario((n) => n + 1);
    limpar();
  }

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();

    const { id, titulo, anotacao, linkInstagram, perfilOrigem, imagemCredito, destaque, ponto, roteiro } = edicao;
    const corpo = {
      titulo,
      anotacao,
      linkInstagram,
      perfilOrigem,
      imagemCredito,
      destaque,
      idPonto: ponto?.id ?? null,
      idRoteiro: roteiro?.id ?? null,
    };
    const deuCerto = await executar(
      () => salvarComCapa("/admin/dicas", id, corpo, capa, (novoId) => mudar({ id: novoId })),
      "Não foi possível salvar a dica.",
      id === null ? "Dica salva como rascunho. Publique pela lista." : "Dica salva.",
    );

    if (deuCerto) {
      setEdicao(NOVA);
      setCapa(null);
      setFormulario((n) => n + 1);
    }
    lista.recarregar();
  }

  async function mudarStatus(dica: DicaDoAdmin, novo: StatusPublicacao) {
    await naLista.executar(() => api.patch(`/admin/dicas/${dica.id}/status`, { status: novo }), "Não foi possível mudar a situação da dica.");
    lista.recarregar();
  }

  async function excluir(dica: DicaDoAdmin) {
    if (!window.confirm(`Excluir “${dica.titulo}”? Não dá para desfazer.`)) return;

    await naLista.executar(() => api.delete(`/admin/dicas/${dica.id}`), "Não foi possível excluir a dica.");
    if (edicao.id === dica.id) abrir(NOVA);
    lista.recarregar();
  }

  return (
    <div className="stack stack--lg">
      {conexao.dados?.conectado && conexao.dados.usuario && (
        <SeletorDeReels usuario={conexao.dados.usuario} aoImportar={lista.recarregar} />
      )}
      {conexao.dados && !conexao.dados.conectado && (
        <p className="muted">Conecte a conta do NomadPlan em Configurações para escolher os Reels dela aqui. Por link, já funciona.</p>
      )}

      <div className="curadoria">
        <form key={formulario} className="card card--pad form" onSubmit={aoEnviar} aria-label="Dica">
          <h3>{edicao.id === null ? "Nova dica" : "Editar dica"}</h3>

          <label className="field">
            <span>Link do Reel</span>
            <input
              type="text"
              inputMode="url"
              required
              placeholder="https://www.instagram.com/reel/..."
              value={edicao.linkInstagram}
              onChange={(e) => mudar({ linkInstagram: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Título</span>
            <input type="text" required maxLength={160} value={edicao.titulo} onChange={(e) => mudar({ titulo: e.target.value })} />
          </label>
          <label className="field">
            <span>
              Anotação <span className="field__optional">(opcional)</span>
            </span>
            <textarea rows={4} maxLength={2000} value={edicao.anotacao} onChange={(e) => mudar({ anotacao: e.target.value })} />
          </label>
          <label className="field">
            <span>
              Perfil de quem publicou <span className="field__optional">(opcional)</span>
            </span>
            <input type="text" maxLength={60} placeholder="@perfil" value={edicao.perfilOrigem} onChange={(e) => mudar({ perfilOrigem: e.target.value })} />
          </label>

          <BuscaDePonto ponto={edicao.ponto} aoMudar={(ponto) => mudar({ ponto })} />

          <label className="field">
            <span>
              Roteiro <span className="field__optional">(opcional)</span>
            </span>
            <select
              value={edicao.roteiro?.id ?? ""}
              onChange={(e) => mudar({ roteiro: opcoesDeRoteiro.find((r) => r.id === Number(e.target.value)) ?? null })}
            >
              <option value="">Nenhum</option>
              {opcoesDeRoteiro.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nome}
                </option>
              ))}
            </select>
          </label>

          <div className="field">
            <label htmlFor="capa-da-dica">Capa</label>
            {edicao.imagemUrl && !capa && <img src={urlDoArquivo(edicao.imagemUrl)} alt="Capa atual" width={96} />}
            <input
              id="capa-da-dica"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setCapa(e.target.files?.[0] ?? null)}
            />
            <span className="field__hint">Imagem sua ou com autorização. JPG, PNG ou WEBP, até 5 MB, em pé fica melhor.</span>
          </div>
          <label className="field">
            <span>
              Crédito da capa <span className="field__optional">(opcional)</span>
            </span>
            <input type="text" maxLength={200} value={edicao.imagemCredito} onChange={(e) => mudar({ imagemCredito: e.target.value })} />
          </label>
          <label className="check">
            <input type="checkbox" checked={edicao.destaque} onChange={(e) => mudar({ destaque: e.target.checked })} />
            <span>Mostrar em destaque</span>
          </label>

          <Avisos erro={erro} aviso={aviso} />
          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={ocupado}>
              {ocupado ? "Salvando..." : "Salvar dica"}
            </button>
            {edicao.id !== null && (
              <button type="button" className="btn btn--ghost" disabled={ocupado} onClick={() => abrir(NOVA)}>
                Cancelar edição
              </button>
            )}
          </div>
        </form>

        <div className="stack">
          <input type="search" aria-label="Buscar nas dicas cadastradas" placeholder="Buscar" maxLength={120} value={busca} onChange={(e) => setBusca(e.target.value)} />
          <FiltroDeStatus rotulo="Situação das dicas" opcoes={OPCOES_DE_STATUS} valor={status} aoMudar={setStatus} />
          <Avisos erro={naLista.erro} />
          {lista.falha ? (
            <ErroComRetentativa mensagem="Não foi possível carregar as dicas." aoTentar={lista.recarregar} />
          ) : !lista.dados ? (
            <p className="loading">Carregando dicas...</p>
          ) : lista.dados.dados.length === 0 ? (
            <p className="muted">Nenhuma dica aqui.</p>
          ) : (
            <ul className="curadoria__lista">
              {lista.dados.dados.map((dica) => (
                <ItemDaCuradoria
                  key={dica.id}
                  titulo={dica.titulo}
                  detalhe={[dica.ponto?.nome, dica.roteiro && `Roteiro: ${dica.roteiro.nome}`].filter(Boolean).join(" · ") || "Sem vínculo"}
                  status={dica.status}
                  destaque={dica.destaque}
                  ocupado={naLista.ocupado || ocupado}
                  aoEditar={() => abrir(paraEdicao(dica))}
                  aoMudarStatus={(novo) => void mudarStatus(dica, novo)}
                >
                  <button
                    type="button"
                    className="btn btn--danger-outline btn--sm"
                    disabled={naLista.ocupado || ocupado}
                    aria-label={`Excluir: ${dica.titulo}`}
                    onClick={() => void excluir(dica)}
                  >
                    Excluir
                  </button>
                </ItemDaCuradoria>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default PainelDicas;
