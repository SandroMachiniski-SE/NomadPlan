export interface ConfiguracaoSite {
  /** Perfil oficial do NomadPlan; nulo enquanto não houver conta. */
  instagramUrl: string | null;
  instagramUsuario: string | null;
}

/** Ligação com a conta do NomadPlan, para escolher os Reels no painel. */
export interface ConexaoInstagram {
  conectado: boolean;
  usuario: string | null;
  expiraEm: string | null;
}

export interface ReelDaConta {
  id: string;
  link: string;
  capaUrl: string | null;
  legenda: string | null;
  publicadoEm: string | null;
  usuario: string | null;
  /** A dica que este Reel já virou, se virou. */
  idDica: number | null;
}
