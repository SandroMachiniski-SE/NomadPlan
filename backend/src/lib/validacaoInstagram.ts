// Links do Instagram que o administrador cola: o de um post (dica) e o do perfil da marca (configuração).
// O sistema guarda e abre o link; nada é lido da página do Instagram.

const HOSTS = new Set(["instagram.com", "www.instagram.com"]);
const CAMINHO_DE_POST = /^\/(reel|reels|p|tv)\/([\w-]+)\/?$/;
const USUARIO = /^(?!.*\.\.)(?!\.)[a-z0-9._]{1,30}(?<!\.)$/;
// Primeiro trecho do endereço que é uma área do Instagram, e não o nome de um perfil.
const NAO_SAO_PERFIS = new Set(["p", "reel", "reels", "tv", "stories", "explore", "accounts", "direct", "share", "instagram.com", "www.instagram.com"]);

function lerEndereco(texto: string): URL | null {
  const limpo = texto.trim();

  if (!limpo || /\s/.test(limpo)) return null;

  try {
    const url = new URL(/^https?:\/\//i.test(limpo) ? limpo : `https://${limpo}`);

    return HOSTS.has(url.host) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** Link de um post, Reel ou vídeo, sem os parâmetros de rastreio; nulo se não for um. */
export function normalizarLinkDePost(texto: string): string | null {
  const partes = CAMINHO_DE_POST.exec(lerEndereco(texto)?.pathname ?? "");

  return partes && `https://www.instagram.com/${partes[1]}/${partes[2]}/`;
}

/** Perfil a partir de "@usuario", "usuario" ou do endereço dele; nulo se não for um perfil. */
export function normalizarPerfil(texto: string): { instagramUrl: string; instagramUsuario: string } | null {
  const limpo = texto.trim();
  const nome = limpo.includes("/") ? (/^\/([^/]+)\/?$/.exec(lerEndereco(limpo)?.pathname ?? "")?.[1] ?? "") : limpo.replace(/^@/, "");
  const usuario = nome.toLowerCase();

  if (!USUARIO.test(usuario) || NAO_SAO_PERFIS.has(usuario)) return null;

  return { instagramUrl: `https://www.instagram.com/${usuario}`, instagramUsuario: usuario };
}
