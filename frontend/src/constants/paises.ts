// Países da América do Sul atendidos, na ordem dos botões. As siglas são as mesmas da API
// (backend/src/lib/cidadesAmericaDoSul.ts) e as moedas, as de backend/src/lib/cambio.ts.

export interface Pais {
  sigla: string;
  nome: string;
  moeda: string;
  /** Onde o mapa abre antes de haver resultados. */
  centro: [latitude: number, longitude: number];
  zoom: number;
}

export const PAISES: Pais[] = [
  { sigla: "BR", nome: "Brasil", moeda: "BRL", centro: [-14.2, -51.9], zoom: 4 },
  { sigla: "AR", nome: "Argentina", moeda: "ARS", centro: [-38.4, -64.5], zoom: 4 },
  { sigla: "BO", nome: "Bolívia", moeda: "BOB", centro: [-16.7, -64.7], zoom: 5 },
  { sigla: "CL", nome: "Chile", moeda: "CLP", centro: [-36.5, -71.5], zoom: 4 },
  { sigla: "CO", nome: "Colômbia", moeda: "COP", centro: [4.1, -73.1], zoom: 5 },
  { sigla: "EC", nome: "Equador", moeda: "USD", centro: [-1.5, -78.6], zoom: 6 },
  { sigla: "GY", nome: "Guiana", moeda: "GYD", centro: [5, -58.9], zoom: 6 },
  { sigla: "GF", nome: "Guiana Francesa", moeda: "EUR", centro: [4, -53.1], zoom: 7 },
  { sigla: "PY", nome: "Paraguai", moeda: "PYG", centro: [-23.4, -58.4], zoom: 6 },
  { sigla: "PE", nome: "Peru", moeda: "PEN", centro: [-9.3, -75], zoom: 5 },
  { sigla: "SR", nome: "Suriname", moeda: "SRD", centro: [4.1, -56], zoom: 7 },
  { sigla: "UY", nome: "Uruguai", moeda: "UYU", centro: [-32.8, -56], zoom: 6 },
  { sigla: "VE", nome: "Venezuela", moeda: "VES", centro: [7.2, -66.3], zoom: 5 },
];

export const paisPelaSigla = (sigla: string | null | undefined): Pais => PAISES.find((p) => p.sigla === sigla) ?? PAISES[0];
