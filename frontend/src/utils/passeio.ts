import type { Passeio } from "../types/passeio";
import { formatarMoeda } from "./formatar";

export function duracaoDoPasseio({ duracaoTexto, duracaoDias }: Pick<Passeio, "duracaoTexto" | "duracaoDias">): string | null {
  return duracaoTexto ?? (duracaoDias ? `${duracaoDias} ${duracaoDias === 1 ? "dia" : "dias"}` : null);
}

/** Preço sempre informativo: "a partir de R$ 1.200,00", ou "Preço sob consulta" quando não há valor. */
export function precoDoPasseio({ precoDesdeCentavos }: Pick<Passeio, "precoDesdeCentavos">): string {
  return precoDesdeCentavos ? `a partir de ${formatarMoeda(precoDesdeCentavos)}` : "Preço sob consulta";
}
