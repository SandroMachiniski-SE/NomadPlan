import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import api, { urlDoArquivo } from "../services/api";
import type { Ponto, VersaoPonto } from "../types/ponto";
import { extrairMensagemErro } from "../utils/erro";
import { CATEGORIAS_PONTOS } from "../constants/categorias";
import Icone from "../components/Icone";
import MapaDeLocalizacaoCarregavel from "../components/MapaDeLocalizacaoCarregavel";
import type { MapaDeLocalizacaoProps, Posicao } from "../components/MapaDeLocalizacao";
import { cidadePerto, localizarEndereco } from "../services/cidades";

interface CamposPonto {
  nome: string;
  categoria: string;
  cidade: string;
  endereco: string;
  descricao: string;
  latitude: string;
  longitude: string;
  faixaPreco: string;
  acessibilidade: string;
  siteOficial: string;
  telefoneContato: string;
  horarioFuncionamento: string;
}

const CAMPOS_VAZIOS: CamposPonto = {
  nome: "",
  categoria: "",
  cidade: "",
  endereco: "",
  descricao: "",
  latitude: "",
  longitude: "",
  faixaPreco: "",
  acessibilidade: "",
  siteOficial: "",
  telefoneContato: "",
  horarioFuncionamento: "",
};

function camposDoPonto(ponto: Ponto): CamposPonto {
  return {
    nome: ponto.nome,
    categoria: ponto.categoria,
    cidade: ponto.cidade,
    endereco: ponto.endereco ?? "",
    descricao: ponto.descricao ?? "",
    latitude: ponto.latitude !== null ? String(ponto.latitude) : "",
    longitude: ponto.longitude !== null ? String(ponto.longitude) : "",
    faixaPreco: ponto.faixaPreco ?? "",
    acessibilidade: ponto.acessibilidade ?? "",
    siteOficial: ponto.siteOficial ?? "",
    telefoneContato: ponto.telefoneContato ?? "",
    horarioFuncionamento: ponto.horarioFuncionamento ?? "",
  };
}

const LIMITE_IMAGEM_BYTES = 5 * 1024 * 1024;
const FORMATOS_IMAGEM = ["image/jpeg", "image/png", "image/webp"];

interface PossivelDuplicado {
  id: number;
  nome: string;
  endereco: string | null;
}

/** Latitude e longitude escritas como texto (na URL ou nos campos); inválidas ou ausentes viram null. */
function lerPosicao(textoLatitude: string | undefined, textoLongitude: string | undefined): Posicao | null {
  const latitudeLimpa = textoLatitude?.trim();
  const longitudeLimpa = textoLongitude?.trim();

  // Vazio viraria 0 (Number("") === 0), um ponto no meio do oceano.
  if (!latitudeLimpa || !longitudeLimpa) return null;

  const latitude = Number(latitudeLimpa);
  const longitude = Number(longitudeLimpa);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;

  return { latitude, longitude };
}

/** Posição vinda do mapa da busca ("?latitude=&longitude="). */
function posicaoDaUrl(parametros: URLSearchParams): Posicao | null {
  return lerPosicao(parametros.get("latitude") ?? undefined, parametros.get("longitude") ?? undefined);
}

type AvisoDaLocalizacao = { tipo: "sucesso" | "info" | "erro"; texto: string };

function PontoFormulario() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const emEdicao = Boolean(id);
  const [parametros] = useSearchParams();
  const [posicaoDoMapa] = useState(() => (emEdicao ? null : posicaoDaUrl(parametros)));

  const [campos, setCampos] = useState<CamposPonto>(() =>
    posicaoDoMapa
      ? { ...CAMPOS_VAZIOS, latitude: String(posicaoDoMapa.latitude), longitude: String(posicaoDoMapa.longitude) }
      : CAMPOS_VAZIOS,
  );
  const [ponto, setPonto] = useState<Ponto | null>(null);
  const [carregando, setCarregando] = useState(emEdicao);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [duplicados, setDuplicados] = useState<PossivelDuplicado[] | null>(null);
  const [conflito, setConflito] = useState<Ponto | null>(null);
  const [alteracoesSalvas, setAlteracoesSalvas] = useState(false);
  const [erroImagem, setErroImagem] = useState<string | null>(null);
  const [enviandoImagem, setEnviandoImagem] = useState(false);
  const [arquivoImagem, setArquivoImagem] = useState<File | null>(null);
  const [publicando, setPublicando] = useState(false);

  const [versoes, setVersoes] = useState<VersaoPonto[]>([]);
  const [restaurandoId, setRestaurandoId] = useState<number | null>(null);
  const [mostrarHistorico, setMostrarHistorico] = useState(false);

  const [localizando, setLocalizando] = useState(false);
  const [avisoLocalizacao, setAvisoLocalizacao] = useState<AvisoDaLocalizacao | null>(null);
  const [foco, setFoco] = useState<MapaDeLocalizacaoProps["foco"]>(null);
  // Cada busca de endereço (ou marcação no mapa) ganha um número: uma resposta antiga não vale mais.
  const pedidoDeLocalizacao = useRef(0);
  const posicaoDosCampos = lerPosicao(campos.latitude, campos.longitude);

  // Lugar marcado no mapa: a cidade vem do município mais próximo (se a pessoa ainda não escreveu).
  useEffect(() => {
    if (!posicaoDoMapa) return;

    let ativo = true;

    cidadePerto(posicaoDoMapa.latitude, posicaoDoMapa.longitude)
      .then(({ cidade }) => {
        if (ativo) setCampos((atual) => (atual.cidade.trim() ? atual : { ...atual, cidade }));
      })
      .catch(() => undefined);

    return () => {
      ativo = false;
    };
  }, [posicaoDoMapa]);

  useEffect(() => {
    if (!id) {
      return;
    }

    async function buscarPonto() {
      try {
        const resposta = await api.get<Ponto>(`/pontos/${id}`);
        setPonto(resposta.data);
        setCampos(camposDoPonto(resposta.data));
      } catch (err) {
        console.error(err);
        setErro(extrairMensagemErro(err, "Não foi possível carregar este ponto turístico."));
      } finally {
        setCarregando(false);
      }
    }

    void buscarPonto();
  }, [id]);

  function aoMudarCampo<K extends keyof CamposPonto>(campo: K, valor: string) {
    setCampos((atual) => ({ ...atual, [campo]: valor }));
  }

  /**
   * Procura o endereço e a cidade digitados. Achou o endereço: preenche as coordenadas. Achou só a
   * cidade: leva o mapa até ela, para a pessoa clicar no lugar exato. "automatico" (ao sair do campo
   * Endereço) nunca troca uma posição que a pessoa já marcou ou digitou.
   */
  async function localizar(automatico: boolean) {
    const endereco = campos.endereco.trim();
    const cidade = campos.cidade.trim();

    if (!cidade) {
      if (!automatico) setAvisoLocalizacao({ tipo: "erro", texto: "Preencha a cidade para localizar no mapa." });
      return;
    }

    const pedido = ++pedidoDeLocalizacao.current;

    setLocalizando(true);

    try {
      const achado = await localizarEndereco(endereco, cidade);

      if (pedido !== pedidoDeLocalizacao.current) return;

      if (!achado) {
        setAvisoLocalizacao({ tipo: "erro", texto: "Não encontramos esse endereço. Navegue no mapa e clique no lugar exato." });
      } else if (achado.precisao === "endereco") {
        setCampos((atual) =>
          automatico && lerPosicao(atual.latitude, atual.longitude)
            ? atual
            : { ...atual, latitude: String(achado.latitude), longitude: String(achado.longitude) },
        );
        setAvisoLocalizacao({
          tipo: "sucesso",
          texto: `Encontrado: ${achado.descricao}. Confira no mapa e arraste o pino se precisar.`,
        });
      } else {
        setFoco((atual) => ({ latitude: achado.latitude, longitude: achado.longitude, zoom: 13, pedido: (atual?.pedido ?? 0) + 1 }));
        setAvisoLocalizacao({
          tipo: "info",
          texto: `Não achamos o endereço exato; o mapa foi para ${achado.descricao}. Clique no lugar exato.`,
        });
      }
    } catch (err) {
      console.error(err);

      if (pedido === pedidoDeLocalizacao.current) {
        setAvisoLocalizacao({
          tipo: "erro",
          texto: "Não foi possível consultar o endereço agora. Clique no mapa no lugar exato ou digite as coordenadas.",
        });
      }
    } finally {
      if (pedido === pedidoDeLocalizacao.current) setLocalizando(false);
    }
  }

  function aoSairDoEndereco() {
    if (!posicaoDosCampos && campos.endereco.trim() && campos.cidade.trim()) void localizar(true);
  }

  /** Depois de salvar, uma busca ainda em andamento não preenche mais nada: a posição que vale é a salva. */
  function encerrarBuscaDeEndereco() {
    pedidoDeLocalizacao.current += 1;
    setLocalizando(false);
    setAvisoLocalizacao(null);
  }

  function aoMarcarNoMapa(latitude: number, longitude: number) {
    // Uma busca ainda em andamento não pode tirar o pino de onde a pessoa o colocou.
    pedidoDeLocalizacao.current += 1;
    setLocalizando(false);
    setAvisoLocalizacao(null);
    setCampos((atual) => ({ ...atual, latitude: String(latitude), longitude: String(longitude) }));
  }

  function montarPayload(confirmarDuplicidade: boolean) {
    return {
      nome: campos.nome.trim(),
      categoria: campos.categoria.trim(),
      cidade: campos.cidade.trim(),
      endereco: campos.endereco.trim() || undefined,
      descricao: campos.descricao.trim() || undefined,
      latitude: campos.latitude.trim() || undefined,
      longitude: campos.longitude.trim() || undefined,
      faixaPreco: campos.faixaPreco.trim() || undefined,
      acessibilidade: campos.acessibilidade.trim() || undefined,
      siteOficial: campos.siteOficial.trim() || undefined,
      telefoneContato: campos.telefoneContato.trim() || undefined,
      horarioFuncionamento: campos.horarioFuncionamento.trim() || undefined,
      confirmarDuplicidade,
      versaoEsperada: ponto?.versao,
    };
  }

  async function carregarHistorico() {
    if (!id) return;

    try {
      const resposta = await api.get<{ dados: VersaoPonto[] }>(`/pontos/${id}/versoes`);
      setVersoes(resposta.data.dados);
      setMostrarHistorico(true);
    } catch (err) {
      console.error(err);
      alert(extrairMensagemErro(err, "Não foi possível carregar o histórico de versões."));
    }
  }

  async function aoRestaurarVersao(versaoId: number) {
    if (!id) return;

    const confirmar = window.confirm("Restaurar esta versão? O estado atual será salvo no histórico.");
    if (!confirmar) return;

    try {
      setRestaurandoId(versaoId);
      const resposta = await api.post<Ponto>(`/pontos/${id}/versoes/${versaoId}/restaurar`);
      setPonto(resposta.data);
      setCampos(camposDoPonto(resposta.data));
      await carregarHistorico();
    } catch (err) {
      console.error(err);
      alert(extrairMensagemErro(err, "Não foi possível restaurar esta versão."));
    } finally {
      setRestaurandoId(null);
    }
  }

  async function salvar(confirmarDuplicidade = false) {
    setErro(null);
    setConflito(null);
    setAlteracoesSalvas(false);

    if (!campos.nome.trim() || !campos.categoria.trim() || !campos.cidade.trim()) {
      setErro("Nome, categoria e cidade são obrigatórios.");
      return;
    }

    try {
      setSalvando(true);

      if (emEdicao) {
        // A resposta traz a nova versão do ponto: sem guardá-la, um segundo "salvar"
        // enviaria a versão antiga e seria recusado como conflito.
        const atualizado = await api.put<Ponto>(`/pontos/${id}`, montarPayload(confirmarDuplicidade));
        encerrarBuscaDeEndereco();
        setPonto(atualizado.data);
        setCampos(camposDoPonto(atualizado.data));
        setAlteracoesSalvas(true);
        return;
      }

      const resposta = await api.post<Ponto>("/pontos", montarPayload(confirmarDuplicidade));
      encerrarBuscaDeEndereco();
      setDuplicados(null);
      navigate(`/pontos/${resposta.data.id}/editar`, { replace: true });
    } catch (err) {
      console.error(err);

      const status = (err as { response?: { status?: number } })?.response?.status;
      const dados = (
        err as {
          response?: { data?: { possiveisDuplicados?: PossivelDuplicado[]; pontoAtual?: Ponto } };
        }
      )?.response?.data;

      if (status === 409 && dados?.possiveisDuplicados) {
        setDuplicados(dados.possiveisDuplicados);
        setErro(
          "Encontramos possíveis pontos duplicados. Revise abaixo ou confirme o cadastro mesmo assim.",
        );
        return;
      }

      if (status === 409 && dados?.pontoAtual) {
        setConflito(dados.pontoAtual);
        setErro("Este ponto foi alterado por outra pessoa enquanto você editava.");
        return;
      }

      setErro(extrairMensagemErro(err, "Não foi possível salvar este ponto turístico."));
    } finally {
      setSalvando(false);
    }
  }

  async function aoEnviar(evento: FormEvent) {
    evento.preventDefault();
    await salvar(false);
  }

  function aoEscolherImagem(arquivo: File | null) {
    setErroImagem(null);

    if (arquivo && !FORMATOS_IMAGEM.includes(arquivo.type)) {
      setErroImagem("Formato não suportado. Envie uma imagem JPG, PNG ou WebP.");
      setArquivoImagem(null);
      return;
    }

    if (arquivo && arquivo.size > LIMITE_IMAGEM_BYTES) {
      setErroImagem("A imagem excede 5 MB. Escolha um arquivo menor.");
      setArquivoImagem(null);
      return;
    }

    setArquivoImagem(arquivo);
  }

  function aoDescartarMinhasAlteracoes() {
    if (!conflito) return;

    setPonto(conflito);
    setCampos(camposDoPonto(conflito));
    setConflito(null);
    setErro(null);
  }

  function aoManterMinhasAlteracoes() {
    if (!conflito) return;

    // Só atualiza a versão de referência: os campos continuam com o que a pessoa digitou.
    setPonto(conflito);
    setConflito(null);
    setErro("Pronto: ao salvar de novo, suas alterações substituirão as da outra pessoa.");
  }

  async function aoEnviarImagem() {
    if (!arquivoImagem || !id) {
      return;
    }

    try {
      setEnviandoImagem(true);
      setErroImagem(null);

      const formData = new FormData();
      formData.append("imagem", arquivoImagem);

      const resposta = await api.post<Ponto>(`/pontos/${id}/imagem`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setPonto(resposta.data);
      setArquivoImagem(null);
    } catch (err) {
      console.error(err);
      setErroImagem(extrairMensagemErro(err, "Não foi possível enviar a imagem."));
    } finally {
      setEnviandoImagem(false);
    }
  }

  async function aoPublicar() {
    if (!id) {
      return;
    }

    try {
      setPublicando(true);
      const resposta = await api.post<Ponto>(`/pontos/${id}/publicar`);
      setPonto(resposta.data);
    } catch (err) {
      console.error(err);
      alert(extrairMensagemErro(err, "Não foi possível enviar este ponto para publicação."));
    } finally {
      setPublicando(false);
    }
  }

  if (carregando) {
    return (
      <div className="container container--narrow page">
        <p className="loading">Carregando...</p>
      </div>
    );
  }

  return (
    <div className="container container--narrow page">
      <Link to="/pontos/meus" className="back-link">
        <Icone nome="voltar" />
        Voltar para meus pontos
      </Link>

      <div className="page-head">
        <div className="page-head__text">
          <h1>{emEdicao ? "Editar ponto turístico" : "Novo ponto turístico"}</h1>
          <p className="page-head__sub">
            Campos marcados com * são obrigatórios. Após salvar, envie o ponto para publicação.
          </p>
        </div>
      </div>

      {ponto && ponto.status === "REJEITADO" && ponto.motivoRejeicao && (
        <div className="alert alert--error" style={{ marginBottom: "1.25rem" }}>
          <Icone nome="alerta" />
          <p>Este ponto foi rejeitado pela moderação: {ponto.motivoRejeicao}</p>
        </div>
      )}

      <form onSubmit={aoEnviar} className="card form-card form">
        <h2 className="form-titulo">Informações básicas</h2>

        <div className="form-grid">
          <label className="field field--full">
            <span>Nome *</span>
            <input
              type="text"
              value={campos.nome}
              onChange={(e) => aoMudarCampo("nome", e.target.value)}
              maxLength={160}
            />
          </label>

          <label className="field">
            <span>Categoria *</span>
            <input
              type="text"
              list="lista-categorias"
              value={campos.categoria}
              onChange={(e) => aoMudarCampo("categoria", e.target.value)}
              maxLength={80}
            />
            <datalist id="lista-categorias">
              {CATEGORIAS_PONTOS.map((categoria) => (
                <option key={categoria} value={categoria} />
              ))}
            </datalist>
          </label>

          <label className="field">
            <span>Cidade *</span>
            <input
              type="text"
              value={campos.cidade}
              onChange={(e) => aoMudarCampo("cidade", e.target.value)}
              maxLength={120}
            />
          </label>

          <label className="field field--full">
            <span>Endereço</span>
            <input
              type="text"
              value={campos.endereco}
              onChange={(e) => aoMudarCampo("endereco", e.target.value)}
              onBlur={aoSairDoEndereco}
              maxLength={200}
            />
          </label>

          <label className="field field--full">
            <span>Descrição</span>
            <textarea
              value={campos.descricao}
              onChange={(e) => aoMudarCampo("descricao", e.target.value)}
              maxLength={2000}
              rows={4}
            />
          </label>
        </div>

        <h2 className="form-titulo">Localização no mapa</h2>

        {posicaoDoMapa && !emEdicao && <p className="field__hint">Posição marcada no mapa; confira antes de salvar.</p>}

        <p className="field__hint">
          Clique no mapa ou arraste o pino até o lugar exato. Se preferir, digite as coordenadas.
        </p>

        <div className="cluster">
          <button
            type="button"
            className="btn btn--outline btn--sm"
            onClick={() => void localizar(false)}
            disabled={localizando}
          >
            <Icone nome="localizar" />
            {localizando ? "Localizando..." : "Localizar endereço no mapa"}
          </button>
        </div>

        {avisoLocalizacao && (
          <div
            className={`alert ${avisoLocalizacao.tipo === "sucesso" ? "alert--success" : avisoLocalizacao.tipo === "info" ? "alert--info" : "alert--warning"}`}
            role="status"
          >
            <p>{avisoLocalizacao.texto}</p>
          </div>
        )}

        <MapaDeLocalizacaoCarregavel posicao={posicaoDosCampos} foco={foco} aoMarcar={aoMarcarNoMapa} />

        <div className="form-grid">
          <label className="field">
            <span>Latitude</span>
            <input
              type="number"
              step="any"
              value={campos.latitude}
              onChange={(e) => aoMudarCampo("latitude", e.target.value)}
            />
          </label>

          <label className="field">
            <span>Longitude</span>
            <input
              type="number"
              step="any"
              value={campos.longitude}
              onChange={(e) => aoMudarCampo("longitude", e.target.value)}
            />
          </label>
        </div>

        <h2 className="form-titulo">Funcionamento e contato</h2>

        <div className="form-grid">
          <label className="field field--full">
            <span>Horário de funcionamento *</span>
            <input
              type="text"
              placeholder="Ex.: Seg-Sex 9h-18h; Sáb 9h-13h"
              value={campos.horarioFuncionamento}
              onChange={(e) => aoMudarCampo("horarioFuncionamento", e.target.value)}
              maxLength={200}
            />
            <span className="field__hint">
              Separe trechos com ponto e vírgula. &ldquo;Todos os dias, 24h&rdquo; também vale. Esse formato
              alimenta o filtro &ldquo;aberto agora&rdquo; e a geração de roteiros.
            </span>
          </label>

          <label className="field">
            <span>Faixa de preço</span>
            <input
              type="text"
              value={campos.faixaPreco}
              onChange={(e) => aoMudarCampo("faixaPreco", e.target.value)}
              maxLength={60}
            />
          </label>

          <label className="field">
            <span>Acessibilidade</span>
            <input
              type="text"
              value={campos.acessibilidade}
              onChange={(e) => aoMudarCampo("acessibilidade", e.target.value)}
              maxLength={200}
            />
          </label>

          <label className="field">
            <span>Site oficial</span>
            <input
              type="text"
              value={campos.siteOficial}
              onChange={(e) => aoMudarCampo("siteOficial", e.target.value)}
              maxLength={200}
            />
          </label>

          <label className="field">
            <span>Telefone de contato</span>
            <input
              type="text"
              value={campos.telefoneContato}
              onChange={(e) => aoMudarCampo("telefoneContato", e.target.value)}
              maxLength={40}
            />
          </label>
        </div>

        {erro && (
          <div className="alert alert--error" role="alert">
            <p>{erro}</p>
          </div>
        )}

        {conflito && (
          <div className="alert alert--warning">
            <div>
              <p>
                <strong>Conflito de edição.</strong> Outra pessoa salvou este ponto depois que você abriu a
                página. Escolha como seguir:
              </p>
              <div className="cluster" style={{ marginTop: "0.75rem" }}>
                <button type="button" className="btn btn--outline btn--sm" onClick={aoDescartarMinhasAlteracoes}>
                  Descartar as minhas e carregar a versão atual
                </button>
                <button type="button" className="btn btn--outline btn--sm" onClick={aoManterMinhasAlteracoes}>
                  Manter as minhas alterações
                </button>
              </div>
            </div>
          </div>
        )}

        {alteracoesSalvas && (
          <div className="alert alert--success" role="status">
            <Icone nome="check" />
            <p>Alterações salvas.</p>
          </div>
        )}

        {duplicados && duplicados.length > 0 && (
          <div className="alert alert--warning">
            <div>
              <p>
                <strong>Possíveis duplicados encontrados:</strong>
              </p>
              <ul className="relatorio__lista">
                {duplicados.map((d) => (
                  <li key={d.id}>
                    {d.nome} {d.endereco ? `— ${d.endereco}` : ""}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => salvar(true)}
                disabled={salvando}
                style={{ marginTop: "0.75rem" }}
              >
                Cadastrar mesmo assim
              </button>
            </div>
          </div>
        )}

        <div className="form-actions">
          <button type="submit" disabled={salvando} className="btn btn--primary btn--lg">
            {salvando ? "Salvando..." : emEdicao ? "Salvar alterações" : "Cadastrar ponto"}
          </button>
        </div>
      </form>

      {emEdicao && ponto && (
        <div className="stack stack--lg" style={{ marginTop: "1.5rem" }}>
          <section className="card card--pad stack">
            <h2>Imagem</h2>

            {ponto.imagemUrl && (
              <img
                src={urlDoArquivo(ponto.imagemUrl)}
                alt={ponto.nome}
                className="imagem-previa"
              />
            )}

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => aoEscolherImagem(e.target.files?.[0] ?? null)}
            />
            <p className="muted small">JPG, PNG ou WebP, até 5 MB.</p>

            {erroImagem && (
              <div className="alert alert--error" role="alert">
                <p>{erroImagem}</p>
              </div>
            )}

            <div>
              <button
                type="button"
                className="btn btn--outline"
                onClick={aoEnviarImagem}
                disabled={!arquivoImagem || enviandoImagem}
              >
                {enviandoImagem ? "Enviando..." : "Enviar imagem"}
              </button>
            </div>
          </section>

          {(ponto.status === "RASCUNHO" || ponto.status === "REJEITADO") && (
            <button
              type="button"
              onClick={aoPublicar}
              disabled={publicando}
              className="btn btn--accent btn--lg btn--block"
            >
              {publicando ? "Enviando..." : "Enviar para publicação"}
            </button>
          )}

          <section className="card card--pad stack">
            <h2>Histórico de versões</h2>

            {!mostrarHistorico ? (
              <div>
                <button type="button" className="btn btn--outline" onClick={carregarHistorico}>
                  Ver histórico
                </button>
              </div>
            ) : versoes.length === 0 ? (
              <p className="muted">Nenhuma alteração registrada ainda.</p>
            ) : (
              <div className="stack stack--sm">
                {versoes.map((versao) => (
                  <div key={versao.id} className="versao">
                    <div>
                      <p className="muted small">
                        {new Date(versao.dataCriacao).toLocaleString("pt-BR")} — {versao.motivo}
                      </p>
                      <p>Nome salvo: {(versao.dados as { nome?: string }).nome ?? "—"}</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => aoRestaurarVersao(versao.id)}
                      disabled={restaurandoId === versao.id}
                    >
                      {restaurandoId === versao.id ? "Restaurando..." : "Restaurar esta versão"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default PontoFormulario;
