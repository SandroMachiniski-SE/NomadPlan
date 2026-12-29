import type { StatusPublicacao } from "../../types/dica";

export const OPCOES_DE_STATUS: { valor: StatusPublicacao; rotulo: string }[] = [
  { valor: "RASCUNHO", rotulo: "Rascunhos" },
  { valor: "PUBLICADO", rotulo: "Publicados" },
  { valor: "ARQUIVADO", rotulo: "Arquivados" },
];
