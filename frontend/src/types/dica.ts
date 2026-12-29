export type StatusPublicacao = "RASCUNHO" | "PUBLICADO" | "ARQUIVADO";

export interface Dica {
  id: number;
  titulo: string;
  anotacao: string | null;
  linkInstagram: string;
  perfilOrigem: string | null;
  imagemUrl: string | null;
  imagemCredito: string | null;
  destaque: boolean;
  dataCriacao: string;
  ponto: { id: number; nome: string; cidade: string; categoria: string } | null;
  /** Só quando o roteiro ligado à dica está compartilhado. */
  roteiro: { nome: string; slug: string } | null;
}

export interface RespostaDicas {
  total: number;
  dados: Dica[];
}

export interface DicasDoRoteiro {
  total: number;
  dados: { idPonto: number; dicas: Dica[] }[];
  /** Ligadas ao roteiro inteiro, e não a uma parada. */
  doRoteiro: Dica[];
}

/** A visão do administrador, com rascunhos e arquivadas. */
export interface DicaDoAdmin {
  id: number;
  titulo: string;
  anotacao: string | null;
  linkInstagram: string;
  perfilOrigem: string | null;
  imagemUrl: string | null;
  imagemCredito: string | null;
  destaque: boolean;
  status: StatusPublicacao;
  ponto: { id: number; nome: string; cidade: string } | null;
  roteiro: { id: number; nome: string } | null;
}
