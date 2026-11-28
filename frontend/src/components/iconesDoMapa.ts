import L from "leaflet";

// Pino dos mapas do site (busca e cadastro de lugar), desenhado em SVG.
export const iconeMarcador = L.divIcon({
  className: "marcador-pin",
  html: '<svg viewBox="0 0 24 32" width="32" height="42" aria-hidden="true"><path d="M12 1C5.9 1 1 5.9 1 12c0 8.4 11 19 11 19s11-10.6 11-19C23 5.9 18.1 1 12 1z" fill="#c2512f" stroke="#ffffff" stroke-width="1.6"/><circle cx="12" cy="12" r="4.4" fill="#ffffff"/></svg>',
  iconSize: [32, 42],
  iconAnchor: [16, 42],
  popupAnchor: [0, -36],
});
