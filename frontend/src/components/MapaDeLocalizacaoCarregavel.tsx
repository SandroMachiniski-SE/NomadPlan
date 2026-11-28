import { lazy, Suspense } from "react";
import type { MapaDeLocalizacaoProps } from "./MapaDeLocalizacao";

// Como os outros mapas: o Leaflet só é baixado quando o mapa aparece na tela.
const MapaDeLocalizacao = lazy(() => import("./MapaDeLocalizacao"));

function MapaDeLocalizacaoCarregavel(props: MapaDeLocalizacaoProps) {
  return (
    <Suspense
      fallback={
        <div className="mapa-carregando" style={{ height: props.altura ?? 320 }}>
          <p className="loading">Carregando mapa...</p>
        </div>
      }
    >
      <MapaDeLocalizacao {...props} />
    </Suspense>
  );
}

export default MapaDeLocalizacaoCarregavel;
