import type { PeriodoDoDia } from "./roteiro";

export type TipoPublicacao = "DICA" | "ROTEIRO";

/** O que aparece no cartão do blog. */
export interface Publicacao {
  id: number;
  tipo: TipoPublicacao;
  titulo: string;
  resumo: string;
  imagemUrl: string | null;
  publicada: boolean;
  publicadaEm: string | null;
  cidade: string | null;
  /** Do roteiro anexado; zero nas dicas. */
  dias: number;
  paradas: number;
  minutosDeLeitura: number;
}

export interface ParadaDaPublicacao {
  id: number;
  dia: number;
  ordem: number;
  titulo: string | null;
  periodo: PeriodoDoDia | null;
  pernoite: boolean;
  observacao: string | null;
  ponto: { id: number; nome: string; cidade: string } | null;
}

export interface PublicacaoCompleta extends Publicacao {
  texto: string;
  roteiro: { cidade: string | null; paradas: ParadaDaPublicacao[] } | null;
}

/** A visão da moderação: inclui os rascunhos e o que se edita. */
export interface PublicacaoDaModeracao extends Publicacao {
  texto: string;
  idRoteiro: number | null;
}
