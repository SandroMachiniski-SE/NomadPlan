import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import { useAuth } from "../../context/useAuth";
import type { PublicacaoDaModeracao, TipoPublicacao } from "../../types/publicacao";
import type { RespostaRoteiros } from "../../types/roteiro";
import { extrairMensagemErro } from "../../utils/erro";
import Icone from "../Icone";

interface Rascunho {
  /** Nulo numa publicação que ainda não foi salva. */
  id: number | null;
  tipo: TipoPublicacao;
  titulo: string;
  resumo: string;
  texto: string;
  idRoteiro: string;
  publicada: boolean;
}

const NOVA: Rascunho = { id: null, tipo: "DICA", titulo: "", resumo: "", texto: "", idRoteiro: "", publicada: false };

const paraEdicao = (p: PublicacaoDaModeracao): Rascunho => ({
  id: p.id,
  tipo: p.tipo,
  titulo: p.titulo,
  resumo: p.resumo,
  texto: p.texto,
  idRoteiro: p.idRoteiro ? String(p.idRoteiro) : "",
  publicada: p.publicada,
});

/** Aba "Blog" da Moderação: criar, editar, publicar e excluir dicas e roteiros prontos. */
function PainelDoBlog() {
  const { usuario } = useAuth();
  const [publicacoes, setPublicacoes] = useState<PublicacaoDaModeracao[]>([]);
  const [roteiros, setRoteiros] = useState<{ id: number; nome: string }[]>([]);
  const [edicao, setEdicao] = useState<Rascunho | null>(null);
  const [capa, setCapa] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(
    () =>
      api
        .get<{ dados: PublicacaoDaModeracao[] }>("/publicacoes/moderacao")
        .then((resposta) => setPublicacoes(resposta.data.dados))
        .catch((falha) => {
          console.error(falha);
          setErro(extrairMensagemErro(falha, "Não foi possível carregar as publicações."));
        }),
    [],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    api
      .get<RespostaRoteiros>("/roteiros")
      // Só os próprios roteiros podem ser anexados (os compartilhados são de outra pessoa).
      .then((resposta) => setRoteiros(resposta.data.dados.filter((r) => r.idUsuario === usuario?.id)))
      .catch((falha) => console.error(falha));
  }, [usuario?.id]);

  function abrir(rascunho: Rascunho) {
    setEdicao(rascunho);
    setCapa(null);
    setErro(null);
    setAviso(null);
  }

  const mudar = (campos: Partial<Rascunho>) => setEdicao((atual) => atual && { ...atual, ...campos });

  async function salvar(publicada: boolean) {
    if (!edicao) return;

    setAviso(null);

    if (!edicao.titulo.trim() || !edicao.resumo.trim() || !edicao.texto.trim()) {
      setErro("Preencha título, resumo e texto.");
      return;
    }

    if (edicao.tipo === "ROTEIRO" && !edicao.idRoteiro) {
      setErro("Escolha o roteiro que vai anexado.");
      return;
    }

    const corpo = {
      tipo: edicao.tipo,
      titulo: edicao.titulo.trim(),
      resumo: edicao.resumo.trim(),
      texto: edicao.texto.trim(),
      idRoteiro: edicao.tipo === "ROTEIRO" ? Number(edicao.idRoteiro) : null,
      publicada,
    };

    try {
      setSalvando(true);
      setErro(null);

      let id = edicao.id;

      if (id === null) {
        id = (await api.post<{ id: number }>("/publicacoes", corpo)).data.id;
      } else {
        await api.patch(`/publicacoes/${id}`, corpo);
      }

      // Guarda o id já: se a capa falhar, salvar de novo edita em vez de criar outra.
      mudar({ id, publicada });

      if (capa) {
        const formulario = new FormData();
        formulario.append("imagem", capa);
        await api.post(`/publicacoes/${id}/imagem`, formulario, { headers: { "Content-Type": "multipart/form-data" } });
        setCapa(null);
      }

      setAviso("Publicação salva.");
    } catch (falha) {
      console.error(falha);
      setErro(extrairMensagemErro(falha, "Não foi possível salvar a publicação."));
    } finally {
      await carregar();
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!edicao?.id || !window.confirm(`Excluir “${edicao.titulo}”? Não dá para desfazer.`)) return;

    try {
      await api.delete(`/publicacoes/${edicao.id}`);
      setEdicao(null);
      await carregar();
    } catch (falha) {
      console.error(falha);
      setErro(extrairMensagemErro(falha, "Não foi possível excluir a publicação."));
    }
  }

  function aoEnviar(evento: FormEvent) {
    evento.preventDefault();
    void salvar(true);
  }

  return (
    <div className="painel-blog">
      <div className="painel-blog__lista">
        <button type="button" className="btn btn--primary" onClick={() => abrir(NOVA)}>
          <Icone nome="mais" />
          Nova publicação
        </button>

        {publicacoes.length === 0 ? (
          <p className="muted">Nenhuma publicação ainda.</p>
        ) : (
          <ul>
            {publicacoes.map((p) => (
              <li key={p.id}>
                <button type="button" aria-current={edicao?.id === p.id} onClick={() => abrir(paraEdicao(p))}>
                  <span>{p.titulo}</span>
                  <span className={p.publicada ? "badge badge--success" : "badge badge--warning"}>
                    {p.publicada ? "Publicada" : "Rascunho"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {edicao && (
        <form key={edicao.id ?? "nova"} className="card card--pad painel-blog__editor" onSubmit={aoEnviar} noValidate>
          <label className="field">
            <span>Título</span>
            <input type="text" maxLength={160} value={edicao.titulo} onChange={(e) => mudar({ titulo: e.target.value })} />
          </label>

          <label className="field">
            <span>Tipo</span>
            <select value={edicao.tipo} onChange={(e) => mudar({ tipo: e.target.value as TipoPublicacao })}>
              <option value="DICA">Dica</option>
              <option value="ROTEIRO">Roteiro pronto</option>
            </select>
          </label>

          {edicao.tipo === "ROTEIRO" && (
            <div className="field">
              <label htmlFor="roteiro-anexado">Roteiro anexado</label>
              <select id="roteiro-anexado" value={edicao.idRoteiro} onChange={(e) => mudar({ idRoteiro: e.target.value })}>
                <option value="">Escolha um dos seus roteiros</option>
                {roteiros.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nome}
                  </option>
                ))}
              </select>
              <span className="field__hint">
                Quem ler vê os dias, as paradas e as observações. Notas e custos não aparecem.{" "}
                <Link to="/roteiros/novo">Montar um roteiro</Link>
              </span>
            </div>
          )}

          <label className="field">
            <span>Resumo</span>
            <input type="text" maxLength={240} value={edicao.resumo} onChange={(e) => mudar({ resumo: e.target.value })} />
          </label>

          <div className="field">
            <label htmlFor="texto-da-publicacao">Texto</label>
            <textarea
              id="texto-da-publicacao"
              rows={10}
              maxLength={20000}
              value={edicao.texto}
              onChange={(e) => mudar({ texto: e.target.value })}
            />
            <span className="field__hint">Deixe uma linha em branco entre os parágrafos. Comece a linha com ## para um subtítulo.</span>
          </div>

          <div className="field">
            <label htmlFor="capa-da-publicacao">Imagem de capa</label>
            <input
              id="capa-da-publicacao"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setCapa(e.target.files?.[0] ?? null)}
            />
            <span className="field__hint">JPG, PNG ou WEBP, até 5 MB. Deitada fica melhor no cartão.</span>
          </div>

          {erro && (
            <div className="alert alert--error" role="alert">
              <p>{erro}</p>
            </div>
          )}
          {aviso && (
            <div className="alert alert--success" role="status">
              <p>
                {aviso}{" "}
                {edicao.publicada && edicao.id !== null && <Link to={`/blog/${edicao.id}`}>Ver no blog</Link>}
              </p>
            </div>
          )}

          <div className="form-actions">
            {edicao.id !== null && (
              <button type="button" className="btn btn--danger-outline" disabled={salvando} onClick={excluir}>
                Excluir
              </button>
            )}
            <button type="button" className="btn btn--outline" disabled={salvando} onClick={() => void salvar(false)}>
              {edicao.publicada ? "Voltar para rascunho" : "Salvar rascunho"}
            </button>
            <button type="submit" className="btn btn--primary" disabled={salvando}>
              {salvando ? "Salvando..." : edicao.publicada ? "Salvar alterações" : "Publicar"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default PainelDoBlog;
