import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { removerArquivoLocal, removerArquivoPublico } from "./arquivos";
import { caminhoPublicoImagem } from "../middleware/upload";

// Peças repetidas das rotas de dicas, passeios e configurações.

export const idSchema = z.coerce.number().int().positive().max(2_147_483_647);

/** Campo de texto que pode ficar vazio: "" e null viram null (limpa o campo). */
export const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .nullable()
    .optional()
    .transform((texto) => (texto === "" ? null : texto));

/** "true"/"false" de um endereço. */
export const simOuNao = z
  .enum(["true", "false"])
  .transform((valor) => valor === "true")
  .optional();

/** Erro com uma resposta pronta para quem chamou (o resto vira 500). */
export class ErroDaRequisicao extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export const invalido = (mensagem: string) => new ErroDaRequisicao(400, mensagem);
export const naoEncontrado = (mensagem: string) => new ErroDaRequisicao(404, mensagem);

/** Id do endereço, ou 404 com a mensagem dada. */
export function lerId(req: Request, mensagem: string): number {
  const id = idSchema.safeParse(req.params.id);

  if (!id.success) throw naoEncontrado(mensagem);

  return id.data;
}

/** Valida com o schema, ou 400 com a mensagem do primeiro campo recusado. */
export function ler<T extends z.ZodType>(schema: T, dados: unknown, mensagem: string): z.output<T> {
  const resultado = schema.safeParse(dados);

  if (resultado.success) return resultado.data;

  const { message, code } = resultado.error.issues[0];

  throw invalido(code === "custom" ? message : mensagem);
}

/**
 * ErroDaRequisicao vira a resposta dela e o resto, 500. No log fica só o tipo do erro, nunca a mensagem:
 * as do Prisma repetem os valores gravados, que podem ser dados pessoais.
 */
function responderErro(res: Response, contexto: string, error: unknown) {
  if (error instanceof ErroDaRequisicao) return res.status(error.status).json({ erro: error.message });

  const { name, code } = error as { name?: string; code?: string };

  console.error(`Erro ao ${contexto}: ${name ?? "erro desconhecido"}${code ? ` (${code})` : ""}`);

  return res.status(500).json({ erro: `Erro interno ao ${contexto}.` });
}

export function rota(contexto: string, tratar: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    try {
      await tratar(req, res);
    } catch (error) {
      responderErro(res, contexto, error);
    }
  };
}

/** Confere algo antes de seguir (por exemplo, se o registro existe, antes de aceitar um arquivo). */
export function antes(contexto: string, conferir: (req: Request) => Promise<unknown>): RequestHandler {
  return async (req, res, next) => {
    try {
      await conferir(req);
      next();
    } catch (error) {
      responderErro(res, contexto, error);
    }
  };
}

/** Troca a imagem de um registro: grava o endereço da nova e só então apaga a antiga. */
export async function trocarImagem(
  req: Request,
  pasta: string,
  anterior: string | null,
  gravar: (imagemUrl: string) => Promise<unknown>,
): Promise<string> {
  if (!req.file) throw invalido("Nenhuma imagem enviada.");

  const imagemUrl = caminhoPublicoImagem(req.file, pasta);

  try {
    await gravar(imagemUrl);
  } catch (erro) {
    await removerArquivoLocal(req.file.path);
    throw erro;
  }

  await removerArquivoPublico(anterior);

  return imagemUrl;
}
