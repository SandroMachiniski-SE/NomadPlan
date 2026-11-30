import { useEffect, useMemo, useRef, useState } from "react";
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { Link } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useAuth } from "../context/useAuth";
import api from "../services/api";
import { extrairMensagemErro } from "../utils/erro";
import Icone from "./Icone";
import { iconeMarcador } from "./iconesDoMapa";

const iconeMarcadorDestacado = L.divIcon({
  className: "marcador-pin marcador-pin--destaque",
  html: iconeMarcador.options.html as string,
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  popupAnchor: [0, -36],
});

export interface PontoNoMapa {
  id: number;
  nome: string;
  categoria: string;
  cidade: string;
  latitude: number | null;
  longitude: number | null;
}

/** Região que a pessoa enquadrou no mapa: centro e o raio até o canto da tela. */
export interface AreaDoMapa {
  latitude: number;
  longitude: number;
  raioKm: number;
}

export interface MapaPontosProps {
  pontos: PontoNoMapa[];
  altura?: number | string;
  /** Ponto realçado (o cartão correspondente está sob o mouse). */
  destacadoId?: number | null;
  /** Avisa qual pino está sob o mouse, para realçar o cartão. */
  aoDestacarPonto?: (id: number | null) => void;
  /**
   * Liga o modo de exploração: o mapa fica livre para arrastar e aproximar, com o botão
   * "Buscar nesta área", e os marcadores ganham "Adicionar ao roteiro".
   */
  aoBuscarNestaArea?: (area: AreaDoMapa) => void;
  /** Enquadra o mapa nos pontos sempre que a lista mudar (desligue ao buscar pela área que a pessoa escolheu). */
  ajustarAosPontos?: boolean;
  /** Onde o mapa começa quando ainda não há pontos para enquadrar. */
  vistaInicial?: { centro: [number, number]; zoom: number };
  carregando?: boolean;
  /** No modo de exploração, clicar num lugar vazio oferece cadastrar um lugar ali (ou entrar, sem login). */
  autenticado?: boolean;
}

const CENTRO_PADRAO: [number, number] = [-26.3045, -48.8487]; // Joinville
export const RAIO_MAXIMO_BUSCA_KM = 200;
const RAIO_MINIMO_BUSCA_KM = 0.3;

type PontoComCoordenadas = PontoNoMapa & { latitude: number; longitude: number };

function areaVisivel(mapa: L.Map): AreaDoMapa {
  const centro = mapa.getCenter();
  const raioKm = mapa.distance(centro, mapa.getBounds().getNorthEast()) / 1000;

  return { latitude: centro.lat, longitude: centro.lng, raioKm };
}

const TAMANHO_DA_CELULA_PX = 84;
const ZOOM_SEM_AGRUPAR = 17;

const iconeDoGrupo = (quantidade: number, destacado: boolean) =>
  L.divIcon({
    className: destacado ? "marcador-grupo marcador-grupo--destaque" : "marcador-grupo",
    html: `<span>${quantidade}</span>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [0, -22],
  });

/**
 * Junta pinos que ficariam um por cima do outro. Agrupa por células de tela no zoom atual, então ao
 * aproximar o mapa os grupos se desfazem sozinhos.
 */
function PinosAgrupados({
  pontos,
  explorando,
  destacadoId,
  aoDestacarPonto,
}: {
  pontos: PontoComCoordenadas[];
  explorando: boolean;
  destacadoId: number | null;
  aoDestacarPonto?: (id: number | null) => void;
}) {
  const mapa = useMap();
  const [zoom, setZoom] = useState(() => mapa.getZoom());

  useMapEvents({ zoomend: () => setZoom(mapa.getZoom()) });

  const grupos = useMemo(() => {
    const celulas = new Map<string, PontoComCoordenadas[]>();

    for (const ponto of pontos) {
      const pixel = mapa.project([ponto.latitude, ponto.longitude], zoom);
      const chave = `${Math.floor(pixel.x / TAMANHO_DA_CELULA_PX)}:${Math.floor(pixel.y / TAMANHO_DA_CELULA_PX)}`;

      celulas.set(chave, [...(celulas.get(chave) ?? []), ponto]);
    }

    return [...celulas.values()];
  }, [pontos, zoom, mapa]);

  return (
    <>
      {grupos.map((grupo) => {
        if (grupo.length === 1) {
          const ponto = grupo[0];

          return (
            <Marker
              key={ponto.id}
              position={[ponto.latitude, ponto.longitude]}
              icon={ponto.id === destacadoId ? iconeMarcadorDestacado : iconeMarcador}
              zIndexOffset={ponto.id === destacadoId ? 1000 : 0}
              eventHandlers={
                aoDestacarPonto
                  ? { mouseover: () => aoDestacarPonto(ponto.id), mouseout: () => aoDestacarPonto(null) }
                  : undefined
              }
            >
              <Popup>
                <BalaoDoPonto ponto={ponto} explorando={explorando} />
              </Popup>
            </Marker>
          );
        }

        const limites = L.latLngBounds(grupo.map((p) => [p.latitude, p.longitude] as [number, number]));
        const centro = limites.getCenter();
        // No zoom máximo, ou com pontos exatamente no mesmo lugar, aproximar não separa: mostra a lista.
        const naoSepara = zoom >= ZOOM_SEM_AGRUPAR || limites.getNorthEast().equals(limites.getSouthWest());
        const chave = grupo.map((p) => p.id).join(",");

        return (
          <Marker
            key={chave}
            position={centro}
            icon={iconeDoGrupo(grupo.length, grupo.some((p) => p.id === destacadoId))}
            title={`${grupo.length} lugares: aproxime para ver`}
            eventHandlers={{
              click: () => {
                if (!naoSepara) mapa.fitBounds(limites, { padding: [60, 60], maxZoom: ZOOM_SEM_AGRUPAR });
              },
            }}
          >
            {naoSepara && (
              <Popup>
                <ul className="balao-grupo">
                  {grupo.map((ponto) => (
                    <li key={ponto.id}>
                      <Link to={`/pontos/${ponto.id}`}>{ponto.nome}</Link>
                      <span className="muted small"> · {ponto.categoria}</span>
                    </li>
                  ))}
                </ul>
              </Popup>
            )}
          </Marker>
        );
      })}
    </>
  );
}

/** Enquadra os pontos quando a lista muda, sem fazer o botão de busca achar que a pessoa mexeu no mapa. */
function AjusteAosPontos({
  pontos,
  ativo,
  ignorarMovimentoRef,
}: {
  pontos: PontoComCoordenadas[];
  ativo: boolean;
  ignorarMovimentoRef: { current: boolean };
}) {
  const mapa = useMap();
  const chave = pontos.map((p) => p.id).join(",");

  useEffect(() => {
    if (!ativo || pontos.length === 0) {
      return;
    }

    ignorarMovimentoRef.current = true;

    if (pontos.length === 1) {
      mapa.setView([pontos[0].latitude, pontos[0].longitude], 15, { animate: false });
    } else {
      mapa.fitBounds(L.latLngBounds(pontos.map((p) => [p.latitude, p.longitude] as [number, number])), {
        padding: [40, 40],
        maxZoom: 16,
        animate: false,
      });
    }

    ignorarMovimentoRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, ativo, mapa]);

  return null;
}

function ControleDeBusca({
  aoBuscar,
  ignorarMovimentoRef,
  carregando,
  jaMostraPontos,
}: {
  aoBuscar: (area: AreaDoMapa) => void;
  ignorarMovimentoRef: { current: boolean };
  carregando: boolean;
  /** O mapa já está enquadrado numa busca: o botão só vale depois que a pessoa mexer no mapa. */
  jaMostraPontos: boolean;
}) {
  const mapa = useMap();
  const [movido, setMovido] = useState(!jaMostraPontos);
  const [area, setArea] = useState<AreaDoMapa>(() => areaVisivel(mapa));
  // Um balão que abre perto da borda move o mapa para caber: não é a pessoa mexendo no mapa.
  const movidoPeloBalao = useRef(false);

  useMapEvents({
    autopanstart: () => {
      movidoPeloBalao.current = true;
    },
    moveend: () => {
      setArea(areaVisivel(mapa));

      if (!ignorarMovimentoRef.current && !movidoPeloBalao.current) {
        setMovido(true);
      }

      movidoPeloBalao.current = false;
    },
  });

  const aproximar = area.raioKm > RAIO_MAXIMO_BUSCA_KM;

  return (
    <div className="mapa-busca-area">
      <button
        type="button"
        className="btn btn--primary"
        disabled={carregando || aproximar || !movido}
        onClick={() => {
          setMovido(false);
          aoBuscar({ ...area, raioKm: Math.max(RAIO_MINIMO_BUSCA_KM, area.raioKm) });
        }}
      >
        {carregando ? "Buscando..." : aproximar ? "Aproxime o mapa para buscar" : movido ? "Buscar nesta área" : "Mova o mapa para buscar outra área"}
      </button>
    </div>
  );
}

const ZOOM_MINHA_LOCALIZACAO = 15;

/**
 * Botão redondo no canto do mapa (como no Google Maps): pede a posição do aparelho, leva o mapa até lá
 * e marca o ponto com uma bolinha azul. Depois de chegar, "Buscar nesta área" fica liberado.
 */
function BotaoMinhaLocalizacao() {
  const mapa = useMap();
  const conteiner = useRef<HTMLDivElement>(null);
  const [procurando, setProcurando] = useState(false);
  const [posicao, setPosicao] = useState<[number, number] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // O botão fica sobre o mapa: arrastar, rolar ou dar duplo clique nele não pode mexer no mapa.
  useEffect(() => {
    if (conteiner.current) {
      L.DomEvent.disableClickPropagation(conteiner.current);
      L.DomEvent.disableScrollPropagation(conteiner.current);
    }
  }, []);

  function irParaMinhaLocalizacao() {
    if (!("geolocation" in navigator)) {
      setErro("Seu navegador não suporta geolocalização.");
      return;
    }

    setErro(null);
    setProcurando(true);

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const lugar: [number, number] = [coords.latitude, coords.longitude];

        setProcurando(false);
        setPosicao(lugar);
        mapa.flyTo(lugar, Math.max(mapa.getZoom(), ZOOM_MINHA_LOCALIZACAO));
      },
      (falha) => {
        setProcurando(false);
        setErro(
          falha.code === falha.PERMISSION_DENIED
            ? "Permita o acesso à localização no navegador para usar este botão."
            : "Não foi possível obter sua localização. Tente de novo.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <>
      {posicao && (
        <CircleMarker
          center={posicao}
          radius={8}
          interactive={false}
          pathOptions={{ color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1 }}
        />
      )}

      <div className="mapa-minha-localizacao" ref={conteiner}>
        {erro && (
          <p className="mapa-minha-localizacao__erro" role="alert">
            {erro}
          </p>
        )}
        <button
          type="button"
          className="mapa-minha-localizacao__botao"
          aria-label="Ir para a minha localização"
          title="Minha localização"
          data-procurando={procurando}
          disabled={procurando}
          onClick={irParaMinhaLocalizacao}
        >
          <Icone nome="alvo" />
        </button>
      </div>
    </>
  );
}

/** Conteúdo do balão do marcador: dados do ponto e, para quem está logado, adicionar a um roteiro. */
function BalaoDoPonto({ ponto, explorando }: { ponto: PontoNoMapa; explorando: boolean }) {
  const { autenticado } = useAuth();
  const [roteiros, setRoteiros] = useState<{ id: number; nome: string }[] | null>(null);
  const [roteiro, setRoteiro] = useState("");
  const [situacao, setSituacao] = useState<"livre" | "enviando" | "adicionado">("livre");
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!explorando || !autenticado) {
      return;
    }

    let ativo = true;

    api
      .get<{ dados: { id: number; nome: string }[] }>("/roteiros")
      .then((resposta) => {
        if (ativo) setRoteiros(resposta.data.dados.map((r) => ({ id: r.id, nome: r.nome })));
      })
      .catch(() => {
        if (ativo) setRoteiros([]);
      });

    return () => {
      ativo = false;
    };
  }, [explorando, autenticado]);

  async function adicionar() {
    setSituacao("enviando");
    setErro(null);

    try {
      await api.post(`/roteiros/${roteiro}/itens`, { idPonto: ponto.id });
      setSituacao("adicionado");
    } catch (err) {
      setErro(extrairMensagemErro(err, "Não foi possível adicionar ao roteiro."));
      setSituacao("livre");
    }
  }

  return (
    <div className="balao-ponto">
      <strong>{ponto.nome}</strong>
      <br />
      {ponto.categoria} • {ponto.cidade}
      <br />
      <Link to={`/pontos/${ponto.id}`}>Ver detalhes</Link>

      {explorando && (
        <div className="balao-ponto__roteiro">
          {!autenticado ? (
            <Link to="/login">Entre para adicionar a um roteiro</Link>
          ) : situacao === "adicionado" ? (
            <span>Adicionado ao roteiro.</span>
          ) : roteiros && roteiros.length > 0 ? (
            <>
              <select value={roteiro} onChange={(evento) => setRoteiro(evento.target.value)} aria-label="Roteiro">
                <option value="">Escolha um roteiro</option>
                {roteiros.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nome}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn--accent" disabled={!roteiro || situacao === "enviando"} onClick={adicionar}>
                {situacao === "enviando" ? "Adicionando..." : "Adicionar ao roteiro"}
              </button>
              {erro && <span className="balao-ponto__erro">{erro}</span>}
            </>
          ) : roteiros ? (
            <Link to="/roteiros/novo">Criar um roteiro</Link>
          ) : null}
        </div>
      )}
    </div>
  );
}

// Cliques em pinos, balões, controles e no botão "Buscar nesta área" não contam como lugar vazio.
const FORA_DO_LUGAR_VAZIO = ".leaflet-marker-icon, .leaflet-popup, .leaflet-control, .mapa-busca-area, .mapa-minha-localizacao";

// Espera para abrir o balão: um duplo clique (aproximar o mapa) chega antes disso e cancela.
const ESPERA_DO_CLIQUE_MS = 250;

/** Balão "Cadastrar um lugar aqui" no ponto clicado do mapa. */
function CadastroNoMapa({ autenticado }: { autenticado: boolean }) {
  const [posicao, setPosicao] = useState<L.LatLng | null>(null);
  const baloesAbertos = useRef(0);
  const fechandoBalao = useRef(false);
  const relogio = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const mapa = useMap();

  // Na captura, o clique chega antes de o Leaflet fechar o balão aberto: o clique que só fecha
  // um balão não abre outro.
  useEffect(() => {
    const conteiner = mapa.getContainer();
    const anotar = () => {
      fechandoBalao.current = baloesAbertos.current > 0;
    };

    conteiner.addEventListener("click", anotar, true);

    return () => {
      conteiner.removeEventListener("click", anotar, true);
      clearTimeout(relogio.current);
    };
  }, [mapa]);

  useMapEvents({
    popupopen: () => {
      baloesAbertos.current += 1;
    },
    popupclose: () => {
      baloesAbertos.current = Math.max(0, baloesAbertos.current - 1);
    },
    click: (evento) => {
      const alvo = evento.originalEvent.target as HTMLElement | null;

      clearTimeout(relogio.current);
      if (fechandoBalao.current || alvo?.closest(FORA_DO_LUGAR_VAZIO)) return;

      const lugar = evento.latlng.wrap();

      relogio.current = setTimeout(() => setPosicao(lugar), ESPERA_DO_CLIQUE_MS);
    },
    dblclick: () => {
      clearTimeout(relogio.current);
    },
  });

  if (!posicao) return null;

  const destino = `/pontos/novo?latitude=${posicao.lat.toFixed(6)}&longitude=${posicao.lng.toFixed(6)}`;

  return (
    <Popup position={posicao} eventHandlers={{ remove: () => setPosicao(null) }}>
      {autenticado ? (
        <Link to={destino}>Cadastrar um lugar aqui</Link>
      ) : (
        <>
          <Link to="/login" state={{ destino }}>
            Entre
          </Link>{" "}
          para cadastrar um lugar aqui
        </>
      )}
    </Popup>
  );
}

function MapaPontos({
  pontos,
  altura = 420,
  destacadoId = null,
  aoDestacarPonto,
  aoBuscarNestaArea,
  ajustarAosPontos = true,
  vistaInicial,
  carregando = false,
  autenticado = false,
}: MapaPontosProps) {
  const ignorarMovimentoRef = useRef(false);
  const explorando = aoBuscarNestaArea !== undefined;
  const comCoordenadas = pontos.filter(
    (ponto): ponto is PontoComCoordenadas => ponto.latitude !== null && ponto.longitude !== null,
  );

  const centro: [number, number] =
    comCoordenadas.length > 0 ? [comCoordenadas[0].latitude, comCoordenadas[0].longitude] : (vistaInicial?.centro ?? CENTRO_PADRAO);
  const zoom = comCoordenadas.length === 1 ? 15 : comCoordenadas.length > 0 ? 12 : (vistaInicial?.zoom ?? 12);

  return (
    <div style={{ height: altura, overflow: "hidden", position: "relative" }}>
      <MapContainer center={centro} zoom={zoom} style={{ height: "100%", width: "100%" }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {explorando && <AjusteAosPontos pontos={comCoordenadas} ativo={ajustarAosPontos} ignorarMovimentoRef={ignorarMovimentoRef} />}

        {explorando && <ControleDeBusca
            aoBuscar={aoBuscarNestaArea}
            ignorarMovimentoRef={ignorarMovimentoRef}
            carregando={carregando}
            jaMostraPontos={comCoordenadas.length > 0}
          />}

        {explorando && <BotaoMinhaLocalizacao />}

        <PinosAgrupados
          pontos={comCoordenadas}
          explorando={explorando}
          destacadoId={destacadoId}
          aoDestacarPonto={aoDestacarPonto}
        />

        {explorando && <CadastroNoMapa autenticado={autenticado} />}
      </MapContainer>
    </div>
  );
}

export default MapaPontos;
