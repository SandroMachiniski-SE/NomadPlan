import { useState, type FormEvent } from "react";
import api, { urlDoArquivo } from "../../services/api";
import { salvarComCapa } from "../../services/admin";
import type { StatusPublicacao } from "../../types/dica";
import type { Parceiro, PasseioDoAdmin } from "../../types/passeio";
import { aceitarDigitacaoDeValor, lerValorEmCentavos } from "../../utils/formatar";
import { useAcao } from "../../utils/useAcao";
import { useCarregar } from "../../utils/useCarregar";
import ErroComRetentativa from "../ErroComRetentativa";
import Avisos from "./Avisos";
import FiltroDeStatus from "./FiltroDeStatus";
import ItemDaCuradoria from "./ItemDaCuradoria";
import { OPCOES_DE_STATUS } from "./opcoesDeStatus";

const VAZIO = {
  idParceiro: "",
  titulo: "",
  resumo: "",
  descricao: "",
  destino: "",
  duracaoDias: "",
  duracaoTexto: "",
  preco: "",
  precoObservacao: "",
  etiquetas: "",
  incluso: "",
  naoIncluso: "",
  organizadorTexto: "",
  imagemCredito: "",
  imagemFonte: "",
  ordem: "0",
  destaque: false,
};
type Campos = typeof VAZIO;
type CampoDeTexto = Exclude<keyof Campos, "destaque">;

const paraCampos = (p: PasseioDoAdmin): Campos => ({
  idParceiro: String(p.parceiro.id),
  titulo: p.titulo,
  resumo: p.resumo,
  descricao: p.descricao ?? "",
  destino: p.destino,
  duracaoDias: p.duracaoDias ? String(p.duracaoDias) : "",
  duracaoTexto: p.duracaoTexto ?? "",
  preco: p.precoDesdeCentavos ? (p.precoDesdeCentavos / 100).toFixed(2).replace(".", ",") : "",
  precoObservacao: p.precoObservacao ?? "",
  etiquetas: p.etiquetas.join(", "),
  incluso: p.incluso ?? "",
  naoIncluso: p.naoIncluso ?? "",
  organizadorTexto: p.organizadorTexto,
  imagemCredito: p.imagemCredito ?? "",
  imagemFonte: p.imagemFonte ?? "",
  ordem: String(p.ordem),
  destaque: p.destaque,
});

function paraCorpo({ preco, etiquetas, idParceiro, duracaoDias, ordem, ...textos }: Campos) {
  return {
    ...textos,
    idParceiro: Number(idParceiro),
    duracaoDias: duracaoDias ? Number(duracaoDias) : null,
    ordem: Number(ordem || 0),
    // Zero é o mesmo que não informar: a tela mostra "Preço sob consulta".
    precoDesdeCentavos: lerValorEmCentavos(preco) || null,
    etiquetas: etiquetas
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean),
  };
}

/** Seção "Passeios": cadastro e situação dos passeios de parceiros. */
function PainelPasseios() {
  const [status, setStatus] = useState<StatusPublicacao | "">("");
  const lista = useCarregar<{ dados: PasseioDoAdmin[] }>("/admin/passeios", status ? { status } : {});
  const parceiros = useCarregar<{ dados: Parceiro[] }>("/admin/parceiros");
  const [id, setId] = useState<number | null>(null);
  const [campos, setCampos] = useState<Campos>(VAZIO);
  const [imagemUrl, setImagemUrl] = useState<string | null>(null);
  const [capa, setCapa] = useState<File | null>(null);
  // Trocar a chave recria o formulário: é o que esvazia o campo de arquivo.
  const [formulario, setFormulario] = useState(0);
  const { ocupado, erro, aviso, executar, limpar } = useAcao();
  const naLista = useAcao();

  function preencher(passeio: PasseioDoAdmin | null) {
    setId(passeio?.id ?? null);
    setCampos(passeio ? paraCampos(passeio) : VAZIO);
    setImagemUrl(passeio?.imagemUrl ?? null);
    setCapa(null);
    setFormulario((n) => n + 1);
  }

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();

    const deuCerto = await executar(
      () => salvarComCapa("/admin/passeios", id, paraCorpo(campos), capa, setId),
      "Não foi possível salvar o passeio.",
      id === null ? "Passeio salvo como rascunho. Publique pela lista." : "Passeio salvo.",
    );

    if (deuCerto) preencher(null);
    lista.recarregar();
  }

  async function mudarStatus(passeio: PasseioDoAdmin, novo: StatusPublicacao) {
    await naLista.executar(() => api.patch(`/admin/passeios/${passeio.id}/status`, { status: novo }), "Não foi possível mudar a situação do passeio.");
    lista.recarregar();
  }

  const mudar = (nome: CampoDeTexto, valor: string) => setCampos((atual) => ({ ...atual, [nome]: valor }));

  const linha = (nome: CampoDeTexto, rotulo: string, maximo: number, opcoes: { obrigatorio?: boolean; dica?: string; tipo?: string } = {}) => (
    <label className="field">
      <span>
        {rotulo} {!opcoes.obrigatorio && <span className="field__optional">(opcional)</span>}
      </span>
      <input
        type={opcoes.tipo ?? "text"}
        required={opcoes.obrigatorio}
        maxLength={maximo}
        value={campos[nome]}
        onChange={(e) => mudar(nome, e.target.value)}
      />
      {opcoes.dica && <span className="field__hint">{opcoes.dica}</span>}
    </label>
  );

  const bloco = (nome: CampoDeTexto, rotulo: string, maximo: number, obrigatorio = false) => (
    <label className="field">
      <span>
        {rotulo} {!obrigatorio && <span className="field__optional">(opcional)</span>}
      </span>
      <textarea rows={3} required={obrigatorio} maxLength={maximo} value={campos[nome]} onChange={(e) => mudar(nome, e.target.value)} />
    </label>
  );

  return (
    <div className="curadoria">
      <form key={formulario} className="card card--pad form" onSubmit={aoEnviar} aria-label="Passeio">
        <h3>{id === null ? "Novo passeio" : "Editar passeio"}</h3>
        <label className="field">
          <span>Parceiro</span>
          <select required value={campos.idParceiro} onChange={(e) => mudar("idParceiro", e.target.value)}>
            <option value="">Escolha quem organiza</option>
            {parceiros.dados?.dados.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
                {p.ativo ? "" : " (inativo)"}
              </option>
            ))}
          </select>
          {parceiros.dados?.dados.length === 0 && <span className="field__hint">Cadastre antes um parceiro, na aba Parceiros.</span>}
        </label>
        {linha("titulo", "Título", 160, { obrigatorio: true })}
        {linha("resumo", "Resumo", 300, { obrigatorio: true })}
        {linha("destino", "Destino", 160, { obrigatorio: true })}
        {bloco("descricao", "Descrição", 8000)}
        <div className="form-grid">
          <label className="field">
            <span>
              Duração em dias <span className="field__optional">(opcional)</span>
            </span>
            <input type="number" min={1} max={365} value={campos.duracaoDias} onChange={(e) => mudar("duracaoDias", e.target.value)} />
          </label>
          {linha("duracaoTexto", "Duração por extenso", 60, { dica: "Ex.: meio período. Aparece no lugar dos dias." })}
          <label className="field">
            <span>
              Preço a partir de (R$) <span className="field__optional">(opcional)</span>
            </span>
            <input
              type="text"
              inputMode="decimal"
              maxLength={14}
              value={campos.preco}
              onChange={(e) => mudar("preco", aceitarDigitacaoDeValor(campos.preco, e.target.value))}
            />
          </label>
          {linha("precoObservacao", "Observação do preço", 120, { dica: "Ex.: por pessoa, em quarto duplo." })}
        </div>
        {linha("etiquetas", "Etiquetas", 400, { dica: "Separe com vírgula: trilha, praia, família." })}
        {bloco("incluso", "O que está incluso", 4000)}
        {bloco("naoIncluso", "O que não está incluso", 4000)}
        {bloco("organizadorTexto", "Quem organiza e cobra", 1000, true)}

        <div className="field">
          <label htmlFor="capa-do-passeio">Capa</label>
          {imagemUrl && !capa && <img src={urlDoArquivo(imagemUrl)} alt="Capa atual" width={160} />}
          <input id="capa-do-passeio" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setCapa(e.target.files?.[0] ?? null)} />
          <span className="field__hint">Imagem do parceiro ou com autorização. JPG, PNG ou WEBP, até 5 MB, deitada fica melhor.</span>
        </div>
        <div className="form-grid">
          {linha("imagemCredito", "Crédito da capa", 200)}
          {linha("imagemFonte", "Link da fonte", 300, { tipo: "url" })}
        </div>
        <label className="field">
          <span>Ordem na lista</span>
          <input type="number" min={0} max={100000} value={campos.ordem} onChange={(e) => mudar("ordem", e.target.value)} />
          <span className="field__hint">Os números menores aparecem antes.</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={campos.destaque} onChange={(e) => setCampos((atual) => ({ ...atual, destaque: e.target.checked }))} />
          <span>Mostrar em destaque</span>
        </label>

        <Avisos erro={erro} aviso={aviso} />
        <div className="form-actions">
          <button type="submit" className="btn btn--primary" disabled={ocupado}>
            {ocupado ? "Salvando..." : "Salvar passeio"}
          </button>
          {id !== null && (
            <button
              type="button"
              className="btn btn--ghost"
              disabled={ocupado}
              onClick={() => {
                preencher(null);
                limpar();
              }}
            >
              Cancelar edição
            </button>
          )}
        </div>
      </form>

      <div className="stack">
        <FiltroDeStatus rotulo="Situação dos passeios" opcoes={OPCOES_DE_STATUS} valor={status} aoMudar={setStatus} />
        <Avisos erro={naLista.erro} />
        {lista.falha ? (
          <ErroComRetentativa mensagem="Não foi possível carregar os passeios." aoTentar={lista.recarregar} />
        ) : !lista.dados ? (
          <p className="loading">Carregando passeios...</p>
        ) : lista.dados.dados.length === 0 ? (
          <p className="muted">Nenhum passeio aqui.</p>
        ) : (
          <ul className="curadoria__lista">
            {lista.dados.dados.map((passeio) => (
              <ItemDaCuradoria
                key={passeio.id}
                titulo={passeio.titulo}
                detalhe={`${passeio.parceiro.nome}${passeio.parceiro.ativo ? "" : " (inativo: fora do ar)"} · ${passeio.destino}`}
                status={passeio.status}
                destaque={passeio.destaque}
                ocupado={naLista.ocupado || ocupado}
                aoEditar={() => {
                  preencher(passeio);
                  limpar();
                }}
                aoMudarStatus={(novo) => void mudarStatus(passeio, novo)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default PainelPasseios;
