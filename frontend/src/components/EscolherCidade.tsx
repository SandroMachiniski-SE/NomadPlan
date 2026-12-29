import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import {
  buscarCidades,
  consultarPreparoDaCidade,
  ehDeOutroPais,
  prepararCidade,
  type CidadeDaBusca,
  type PreparoDaCidade,
} from "../services/cidades";
import { extrairMensagemErro } from "../utils/erro";
import { paisPelaSigla } from "../constants/paises";
import BotoesDePais from "./BotoesDePais";
import Icone from "./Icone";

interface EscolherCidadeProps {
  textoInicial?: string;
  /** País já escolhido fora do painel; sem ele, os botões de país aparecem aqui dentro. */
  pais?: string;
  /** Chamada quando a cidade escolhida já tem dados e pode ser buscada (com o município da busca). */
  aoEscolher: (cidade: string, municipio?: CidadeDaBusca) => void;
  aoFechar: () => void;
  /** Texto do botão das cidades que já têm dados. */
  rotuloDeEscolha?: string;
}

const INTERVALO_DE_CONSULTA_MS = 3000;

function rotuloDaCidade(c: CidadeDaBusca): string {
  const lugar = c.uf ?? c.regiao;

  return lugar ? `${c.cidade}, ${lugar}` : c.cidade;
}

const mesmaCidade = (a: CidadeDaBusca, b: CidadeDaBusca) =>
  a.cidade === b.cidade && a.uf === b.uf && (a.codigoIbge ?? null) === (b.codigoIbge ?? null);
const chaveDaCidade = (c: CidadeDaBusca) => (ehDeOutroPais(c) ? String(c.codigoIbge) : `${c.cidade}-${c.uf ?? ""}`);

/**
 * Busca qualquer cidade da América do Sul, no país escolhido. As que já têm dados abrem direto; as outras são
 * preparadas na hora (os lugares vêm do OpenStreetMap), com o andamento na tela.
 */
function EscolherCidade({ textoInicial = "", pais: paisDeFora, aoEscolher, aoFechar, rotuloDeEscolha = "Ver lugares" }: EscolherCidadeProps) {
  const { autenticado } = useAuth();
  const [texto, setTexto] = useState(textoInicial);
  const [paisDoPainel, setPaisDoPainel] = useState("BR");
  const pais = paisPelaSigla(paisDeFora ?? paisDoPainel);
  const [buscando, setBuscando] = useState(false);
  const [cidades, setCidades] = useState<CidadeDaBusca[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [preparando, setPreparando] = useState<{ cidade: CidadeDaBusca; preparo: PreparoDaCidade } | null>(null);
  const aoEscolherRef = useRef(aoEscolher);

  useEffect(() => {
    aoEscolherRef.current = aoEscolher;
  }, [aoEscolher]);

  async function buscar() {
    if (texto.trim().length < 2) {
      setErro("Digite ao menos 2 letras do nome da cidade.");
      return;
    }

    setBuscando(true);
    setErro(null);
    setAviso(null);

    try {
      const resposta = await buscarCidades(texto.trim(), pais.sigla);

      setCidades(resposta.dados);
      if (resposta.semServidorDeMapas) {
        setAviso("A busca de cidades novas está indisponível agora; mostrando só as cidades que já temos.");
      }
    } catch (err) {
      setCidades(null);
      setErro(extrairMensagemErro(err, "Não foi possível buscar cidades agora. Tente novamente."));
    } finally {
      setBuscando(false);
    }
  }

  function aoApertarEnter(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === "Enter") {
      evento.preventDefault();
      void buscar();
    }
  }

  // Busca sozinho quando o painel abre com o texto que a pessoa já digitou.
  useEffect(() => {
    if (textoInicial.trim().length < 2) {
      return;
    }

    const adiar = window.setTimeout(() => void buscar(), 0);

    return () => window.clearTimeout(adiar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Acompanha a preparação de uma cidade nova.
  useEffect(() => {
    if (!preparando || preparando.preparo.estado !== "preparando" || (!preparando.cidade.uf && !preparando.cidade.codigoIbge)) {
      return;
    }

    const { cidade } = preparando;
    const relogio = window.setInterval(async () => {
      try {
        const preparo = await consultarPreparoDaCidade(cidade.cidade, cidade.uf, cidade.codigoIbge);

        setPreparando({ cidade, preparo });

        if (preparo.estado === "pronta") {
          aoEscolherRef.current(cidade.cidade, cidade);
        }
      } catch (err) {
        setPreparando({ cidade, preparo: { estado: "erro", erro: extrairMensagemErro(err, "Perdemos o contato com o servidor.") } });
      }
    }, INTERVALO_DE_CONSULTA_MS);

    return () => window.clearInterval(relogio);
  }, [preparando]);

  async function escolher(cidade: CidadeDaBusca) {
    setErro(null);

    if (cidade.disponivel) {
      aoEscolher(cidade.cidade, cidade);
      return;
    }

    try {
      const preparo = await prepararCidade(cidade);

      setPreparando({ cidade, preparo });

      if (preparo.estado === "pronta") {
        aoEscolher(cidade.cidade, cidade);
      }
    } catch (err) {
      setErro(extrairMensagemErro(err, "Não foi possível preparar esta cidade agora."));
    }
  }

  return (
    <section className="escolher-cidade card card--pad" aria-label="Buscar outra cidade">
      <div className="escolher-cidade__topo">
        <div>
          <h2>Qualquer cidade: {pais.nome}</h2>
          <p className="muted">
            Digite o nome da cidade. Se ainda não temos os lugares dela, buscamos no OpenStreetMap para você.
          </p>
        </div>
        <button type="button" className="btn btn--ghost" onClick={aoFechar} aria-label="Fechar busca de cidades">
          <Icone nome="fechar" />
        </button>
      </div>

      {paisDeFora === undefined && (
        <BotoesDePais
          pais={pais.sigla}
          aoEscolher={(sigla) => {
            // Os resultados na tela são do país anterior.
            setPaisDoPainel(sigla);
            setCidades(null);
            setErro(null);
            setAviso(null);
          }}
        />
      )}

      {/* Não é um <form>: o painel também abre dentro de outros formulários (Gerar roteiro). */}
      <div className="escolher-cidade__form" role="search">
        <input
          type="text"
          value={texto}
          onChange={(evento) => setTexto(evento.target.value)}
          onKeyDown={aoApertarEnter}
          placeholder={pais.sigla === "BR" ? "Ex.: Gramado, Paraty, Bonito" : "Nome da cidade"}
          aria-label="Nome da cidade"
          maxLength={80}
        />
        <button type="button" className="btn btn--primary" onClick={() => void buscar()} disabled={buscando}>
          {buscando ? "Buscando..." : "Buscar cidade"}
        </button>
      </div>

      {erro && (
        <div className="alert alert--error" role="alert">
          <Icone nome="alerta" />
          <p>{erro}</p>
        </div>
      )}

      {aviso && (
        <div className="alert alert--warning" role="status">
          <Icone nome="info" />
          <p>{aviso}</p>
        </div>
      )}

      {cidades && cidades.length === 0 && !buscando && (
        <p className="muted">{pais.sigla === "BR"
          ? "Nenhum município encontrado com esse nome. Confira a grafia."
          : `Nenhuma cidade com esse nome: ${pais.nome}. Confira a grafia e o país escolhido.`}</p>
      )}

      {cidades && cidades.length > 0 && (
        <ul className="escolher-cidade__lista">
          {cidades.map((cidade) => {
            const emPreparo = preparando && mesmaCidade(preparando.cidade, cidade);

            return (
              <li key={chaveDaCidade(cidade)}>
                <div>
                  <strong>{rotuloDaCidade(cidade)}</strong>
                  <span className="muted">
                    {cidade.disponivel
                      ? `${cidade.pontos} ${cidade.pontos === 1 ? "lugar" : "lugares"} disponíveis`
                      : "Ainda sem lugares no NomadPlan"}
                  </span>
                </div>

                {emPreparo && preparando.preparo.estado === "preparando" ? (
                  <span className="escolher-cidade__andamento" role="status">
                    {preparando.preparo.etapa ?? "Preparando..."}
                  </span>
                ) : emPreparo && preparando.preparo.estado === "erro" ? (
                  <span className="escolher-cidade__falha" role="alert">
                    {preparando.preparo.erro}
                  </span>
                ) : cidade.disponivel ? (
                  <button type="button" className="btn btn--primary" onClick={() => escolher(cidade)}>
                    {rotuloDeEscolha}
                  </button>
                ) : autenticado ? (
                  <button type="button" className="btn btn--accent" onClick={() => escolher(cidade)}>
                    Carregar esta cidade
                  </button>
                ) : (
                  <Link to="/login" className="btn btn--outline">
                    Entre para carregar
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default EscolherCidade;
