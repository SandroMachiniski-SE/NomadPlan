interface ErroApi {
  response?: {
    data?: {
      erro?: string;
    };
  };
}

export function extrairMensagemErro(err: unknown, mensagemPadrao: string): string {
  if (typeof err === "object" && err !== null && "response" in err) {
    const possivelErro = err as ErroApi;

    if (typeof possivelErro.response?.data?.erro === "string") {
      return possivelErro.response.data.erro;
    }
  }

  return mensagemPadrao;
}

/** A API respondeu 404 (e não uma falha de rede ou do servidor). */
export function ehNaoEncontrado(err: unknown): boolean {
  return (err as { response?: { status?: number } } | null)?.response?.status === 404;
}
