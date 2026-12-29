import type { StatusPublicacao } from "./dica";

export interface Passeio {
  id: number;
  titulo: string;
  resumo: string;
  descricao: string | null;
  destino: string;
  duracaoDias: number | null;
  duracaoTexto: string | null;
  precoDesdeCentavos: number | null;
  precoObservacao: string | null;
  etiquetas: string[];
  incluso: string | null;
  naoIncluso: string | null;
  organizadorTexto: string;
  imagemUrl: string | null;
  imagemCredito: string | null;
  imagemFonte: string | null;
  destaque: boolean;
  parceiro: { id: number; nome: string };
}

export interface RespostaPasseios {
  total: number;
  dados: Passeio[];
  /** Todas as etiquetas dos passeios no ar. */
  etiquetas: string[];
}

export interface PasseioDoAdmin extends Passeio {
  status: StatusPublicacao;
  ordem: number;
  parceiro: { id: number; nome: string; ativo: boolean };
}

export interface Parceiro {
  id: number;
  nome: string;
  descricao: string | null;
  contatoNome: string | null;
  contatoEmail: string | null;
  contatoTelefone: string | null;
  site: string | null;
  ativo: boolean;
  observacoes: string | null;
  passeios: number;
}

export type StatusInteresse = "NOVO" | "ENVIADO_AO_PARCEIRO" | "CONCLUIDO" | "DESCARTADO";

export interface Interesse {
  id: number;
  nome: string;
  email: string;
  telefone: string | null;
  periodoPretendido: string | null;
  quantidadePessoas: number | null;
  mensagem: string | null;
  status: StatusInteresse;
  consentimentoEm: string;
  enviadoAoParceiroEm: string | null;
  dataCriacao: string;
  passeio: { id: number; titulo: string; parceiro: { id: number; nome: string } };
}
