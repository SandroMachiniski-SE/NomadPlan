import { useEffect, useRef } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { LeafletEvent, Marker as MarcadorLeaflet } from "leaflet";
import "leaflet/dist/leaflet.css";
import { iconeMarcador } from "./iconesDoMapa";

export interface Posicao {
  latitude: number;
  longitude: number;
}

export interface MapaDeLocalizacaoProps {
  /** Lugar marcado (o pino); null enquanto não há posição válida. */
  posicao: Posicao | null;
  /** Para onde levar o mapa sem marcar nada (o centro da cidade). Cada pedido novo tem outro número. */
  foco: (Posicao & { zoom: number; pedido: number }) | null;
  /** Clique no mapa ou pino arrastado: a posição nova, com 6 casas decimais. */
  aoMarcar: (latitude: number, longitude: number) => void;
  altura?: number;
}

const CENTRO_DO_BRASIL: [number, number] = [-14.235, -51.925];
const ZOOM_DO_BRASIL = 4;
const ZOOM_DO_LUGAR = 17;

// Espera para marcar o clique: o duplo clique (aproximar o mapa) chega antes disso e cancela,
// como no mapa da busca. Sem isso, aproximar tiraria o pino do lugar.
const ESPERA_DO_CLIQUE_MS = 250;

const arredondar = (valor: number) => Math.round(valor * 1e6) / 1e6;

function mesmaPosicao(a: Posicao | null, b: Posicao | null): boolean {
  return a !== null && b !== null && a.latitude === b.latitude && a.longitude === b.longitude;
}

/** Pino arrastável e clique que marca o lugar; o mapa acompanha as posições que vêm de fora. */
function PinoArrastavel({ posicao, foco, aoMarcar }: Omit<MapaDeLocalizacaoProps, "altura">) {
  const mapa = useMap();
  // A última posição que o próprio mapa marcou (ou a do início): essas não movem o mapa.
  const marcadaAqui = useRef<Posicao | null>(posicao);
  const relogio = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function marcar(latitude: number, longitude: number) {
    const nova = { latitude: arredondar(latitude), longitude: arredondar(longitude) };

    marcadaAqui.current = nova;
    aoMarcar(nova.latitude, nova.longitude);
  }

  useMapEvents({
    click: (evento) => {
      const lugar = evento.latlng.wrap();

      clearTimeout(relogio.current);
      relogio.current = setTimeout(() => marcar(lugar.lat, lugar.lng), ESPERA_DO_CLIQUE_MS);
    },
    dblclick: () => {
      clearTimeout(relogio.current);
    },
  });

  useEffect(() => () => clearTimeout(relogio.current), []);

  // Posição digitada ou achada pelo endereço: leva o mapa até ela.
  useEffect(() => {
    if (!posicao || mesmaPosicao(posicao, marcadaAqui.current)) return;

    marcadaAqui.current = posicao;
    mapa.setView([posicao.latitude, posicao.longitude], ZOOM_DO_LUGAR);
  }, [mapa, posicao]);

  useEffect(() => {
    if (foco) mapa.setView([foco.latitude, foco.longitude], foco.zoom);
  }, [mapa, foco]);

  if (!posicao) return null;

  return (
    <Marker
      position={[posicao.latitude, posicao.longitude]}
      icon={iconeMarcador}
      draggable
      eventHandlers={{
        dragend: (evento: LeafletEvent) => {
          const lugar = (evento.target as MarcadorLeaflet).getLatLng().wrap();

          marcar(lugar.lat, lugar.lng);
        },
      }}
    />
  );
}

function MapaDeLocalizacao({ posicao, foco, aoMarcar, altura = 320 }: MapaDeLocalizacaoProps) {
  const centro: [number, number] = posicao
    ? [posicao.latitude, posicao.longitude]
    : foco
      ? [foco.latitude, foco.longitude]
      : CENTRO_DO_BRASIL;
  const zoom = posicao ? ZOOM_DO_LUGAR : foco ? foco.zoom : ZOOM_DO_BRASIL;

  return (
    <div className="mapa-localizacao" style={{ height: altura, overflow: "hidden", position: "relative" }}>
      <MapContainer center={centro} zoom={zoom} style={{ height: "100%", width: "100%" }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <PinoArrastavel posicao={posicao} foco={foco} aoMarcar={aoMarcar} />
      </MapContainer>
    </div>
  );
}

export default MapaDeLocalizacao;
