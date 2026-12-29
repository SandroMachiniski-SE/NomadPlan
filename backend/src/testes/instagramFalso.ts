// API do Instagram de mentira: intercepta graph.instagram.com e as capas; o resto segue para o fetch de verdade.

export type RespostaFalsa = { status?: number; corpo: unknown } | undefined;

export function instalarInstagramFalso(responder: (url: URL) => RespostaFalsa, capa: Buffer) {
  const original = globalThis.fetch;
  const chamadas: URL[] = [];

  globalThis.fetch = (async (entrada: string | URL | Request, init?: RequestInit) => {
    const url = new URL(entrada instanceof Request ? entrada.url : entrada);

    if (url.hostname.endsWith("cdninstagram.com")) return new Response(new Uint8Array(capa));
    if (url.hostname !== "graph.instagram.com") return original(entrada, init);

    chamadas.push(url);

    const { status = 200, corpo } = responder(url) ?? { status: 404, corpo: {} };

    return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  return {
    chamadas,
    desinstalar: () => {
      globalThis.fetch = original;
    },
  };
}
