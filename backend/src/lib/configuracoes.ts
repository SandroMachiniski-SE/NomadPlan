import prisma from "./prisma";

const ID = 1;
const publicas = { instagramUrl: true, instagramUsuario: true } as const;

export interface ConfiguracoesPublicas {
  instagramUrl: string | null;
  instagramUsuario: string | null;
}

/** Sem nada gravado ainda, tudo nulo: o app funciona igual. */
export async function lerConfiguracoes(): Promise<ConfiguracoesPublicas> {
  const gravadas = await prisma.configuracaoSite.findUnique({ where: { id: ID }, select: publicas });

  return gravadas ?? { instagramUrl: null, instagramUsuario: null };
}

export const gravarConfiguracoes = (dados: ConfiguracoesPublicas): Promise<ConfiguracoesPublicas> =>
  prisma.configuracaoSite.upsert({ where: { id: ID }, create: { id: ID, ...dados }, update: dados, select: publicas });
