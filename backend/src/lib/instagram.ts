import fs from "fs";
import path from "path";
import prisma from "./prisma";
import { cifrar, decifrar } from "./criptografia";
import { detectarTipoImagem, EXTENSAO_POR_TIPO } from "./imagem";
import { RAIZ_UPLOADS } from "./caminhos";
import { ErroDaRequisicao, invalido } from "./requisicao";
import { normalizarLinkDePost } from "./validacaoInstagram";

// Reels da conta profissional do NomadPlan, pela API oficial do Instagram (login pelo Instagram, permissão
// instagram_business_basic). O administrador escolhe quais viram dica, em rascunho. O vídeo não é copiado:
// a dica guarda a capa e abre o Reel no Instagram. Sem conta conectada, o resto do app não muda.
// O token vai no endereço de cada chamada, como a API pede: nenhum endereço daqui pode ir para o log.

const API = "https://graph.instagram.com";
const VERSAO = "v26.0";
const TEMPO_LIMITE_MS = 10_000;
const DIA_MS = 24 * 60 * 60 * 1000;
const VALIDADE_PADRAO_DIAS = 60;
/** Renova quando falta menos que isto; a Meta só aceita renovar tokens com mais de um dia. */
const RENOVAR_FALTANDO_DIAS = 30;
const ID = 1;
const REELS_POR_PAGINA = 24;
const CAMPOS = "id,media_type,permalink,thumbnail_url,timestamp,username";
const LIMITE_DA_CAPA_BYTES = 5 * 1024 * 1024;
const TAMANHO_DO_TITULO = 100;
const TAMANHO_DA_ANOTACAO = 2000;

const SEM_CONEXAO = "A conta do Instagram não está conectada. Conecte em Configurações.";
const TOKEN_RECUSADO = "O Instagram recusou o token. Gere outro no painel da Meta e conecte a conta de novo.";
const FORA_DO_AR = "O Instagram não respondeu agora. Tente de novo em alguns minutos.";

interface MidiaDaApi {
  id: string;
  media_type?: string;
  permalink?: string;
  thumbnail_url?: string;
  timestamp?: string;
  username?: string;
  caption?: string;
}

export interface Reel {
  id: string;
  link: string;
  capaUrl: string | null;
  legenda: string | null;
  publicadoEm: string | null;
  usuario: string | null;
}

class ErroDoInstagram extends ErroDaRequisicao {
  constructor(
    status: number,
    mensagem: string,
    /** Código do erro na API: 190 é token inválido ou vencido, 100 é parâmetro ou campo não aceito. */
    readonly codigo: number | null,
  ) {
    super(status, mensagem);
  }
}

async function chamar<T>(caminho: string, parametros: Record<string, string>): Promise<T> {
  let resposta: Response;
  let corpo: (T & { error?: { code?: number } }) | null;

  try {
    resposta = await fetch(`${API}/${caminho}?${new URLSearchParams(parametros)}`, { signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
    corpo = (await resposta.json().catch(() => null)) as typeof corpo;
  } catch {
    throw new ErroDoInstagram(502, FORA_DO_AR, null);
  }

  if (resposta.ok && corpo) return corpo;

  const codigo = corpo?.error?.code ?? null;

  console.warn(`Instagram respondeu ${resposta.status}${codigo === null ? "" : ` (código ${Number(codigo)})`}.`);

  throw codigo === 190 ? new ErroDoInstagram(409, TOKEN_RECUSADO, codigo) : new ErroDoInstagram(502, FORA_DO_AR, codigo);
}

/**
 * Pede as mídias com a legenda. A referência da Meta diz que ela só existe no login pelo Facebook: se a API
 * recusar o campo, pede de novo sem ela, e o título da dica fica por conta do administrador.
 */
async function comLegendaSePuder<T>(caminho: string, token: string, parametros: Record<string, string> = {}): Promise<T> {
  try {
    return await chamar<T>(caminho, { ...parametros, fields: `${CAMPOS},caption`, access_token: token });
  } catch (erro) {
    if (!(erro instanceof ErroDoInstagram) || erro.codigo !== 100) throw erro;

    return chamar<T>(caminho, { ...parametros, fields: CAMPOS, access_token: token });
  }
}

function paraReel(midia: MidiaDaApi): Reel | null {
  const link = normalizarLinkDePost(midia.permalink ?? "");

  if (midia.media_type !== "VIDEO" || !link || !/\/reels?\//.test(link)) return null;

  return {
    id: midia.id,
    link,
    capaUrl: midia.thumbnail_url ?? null,
    legenda: midia.caption?.trim() || null,
    publicadoEm: midia.timestamp ?? null,
    usuario: midia.username ?? null,
  };
}

// ---------- Conexão ----------

export async function situacaoDaConexao() {
  const conexao = await prisma.conexaoInstagram.findUnique({ where: { id: ID } });

  return {
    conectado: conexao !== null && conexao.expiraEm > new Date(),
    usuario: conexao?.usuario ?? null,
    expiraEm: conexao?.expiraEm ?? null,
  };
}

/** Confere o token na API antes de guardar, criptografado. */
export async function conectar(token: string) {
  const conta = await chamar<{ username?: string }>(`${VERSAO}/me`, { fields: "user_id,username", access_token: token });

  if (!conta.username) throw invalido(TOKEN_RECUSADO);

  const agora = new Date();
  const dados = {
    tokenCifrado: cifrar(token),
    usuario: conta.username,
    renovadoEm: agora,
    expiraEm: new Date(agora.getTime() + VALIDADE_PADRAO_DIAS * DIA_MS),
  };

  await prisma.conexaoInstagram.upsert({ where: { id: ID }, create: { id: ID, ...dados }, update: dados });

  return situacaoDaConexao();
}

export const desconectar = () => prisma.conexaoInstagram.deleteMany({ where: { id: ID } });

/** Estende o token por mais 60 dias quando está perto de vencer. Chamado todo dia por server.ts. */
export async function renovarSePreciso(agora = new Date()): Promise<boolean> {
  const conexao = await prisma.conexaoInstagram.findUnique({ where: { id: ID } });

  if (!conexao) return false;

  const falta = conexao.expiraEm.getTime() - agora.getTime();

  if (falta <= 0 || falta > RENOVAR_FALTANDO_DIAS * DIA_MS || agora.getTime() - conexao.renovadoEm.getTime() < DIA_MS) return false;

  const novo = await chamar<{ access_token?: string; expires_in?: number }>("refresh_access_token", {
    grant_type: "ig_refresh_token",
    access_token: decifrar(conexao.tokenCifrado),
  });

  if (!novo.access_token) return false;

  const validadeMs = novo.expires_in ? novo.expires_in * 1000 : VALIDADE_PADRAO_DIAS * DIA_MS;

  // Só troca o token que foi renovado: se a conta foi reconectada enquanto isso, vale a conexão nova.
  const { count } = await prisma.conexaoInstagram.updateMany({
    where: { id: ID, tokenCifrado: conexao.tokenCifrado },
    data: { tokenCifrado: cifrar(novo.access_token), renovadoEm: agora, expiraEm: new Date(agora.getTime() + validadeMs) },
  });

  return count > 0;
}

async function tokenAtual(): Promise<string> {
  const conexao = await prisma.conexaoInstagram.findUnique({ where: { id: ID } });

  if (!conexao || conexao.expiraEm <= new Date()) throw new ErroDaRequisicao(409, SEM_CONEXAO);

  return decifrar(conexao.tokenCifrado);
}

// ---------- Reels ----------

/** Uma página dos Reels da conta, com a dica que cada um já virou. `proxima` é o cursor da seguinte. */
export async function listarReels(apos?: string) {
  const pagina = await comLegendaSePuder<{ data?: MidiaDaApi[]; paging?: { cursors?: { after?: string }; next?: string } }>(
    `${VERSAO}/me/media`,
    await tokenAtual(),
    { limit: String(REELS_POR_PAGINA), ...(apos ? { after: apos } : {}) },
  );
  const midias = pagina.data ?? [];
  const reels = midias.map(paraReel).filter((reel) => reel !== null);
  const dicas = await prisma.dica.findMany({
    where: { OR: [{ idInstagram: { in: reels.map((r) => r.id) } }, { linkInstagram: { in: reels.map((r) => r.link) } }] },
    select: { id: true, idInstagram: true, linkInstagram: true },
  });

  return {
    dados: reels.map((reel) => ({
      ...reel,
      idDica: dicas.find((d) => d.idInstagram === reel.id || d.linkInstagram === reel.link)?.id ?? null,
    })),
    // O cursor vem mesmo na última página: só há outra quando a API também manda o endereço dela.
    proxima: pagina.paging?.next ? (pagina.paging.cursors?.after ?? null) : null,
  };
}

/** Endereços de onde a Meta serve as capas: nada fora deles é baixado. */
export function ehCapaDoInstagram(endereco: string): boolean {
  try {
    const { protocol, hostname, port } = new URL(endereco);

    return protocol === "https:" && port === "" && /\.(cdninstagram\.com|fbcdn\.net)$/.test(hostname);
  } catch {
    return false;
  }
}

/** Copia a capa para os uploads (o endereço da Meta vence). Sem capa, a dica nasce sem imagem. */
async function baixarCapa(endereco: string | null): Promise<string | null> {
  if (!endereco || !ehCapaDoInstagram(endereco)) return null;

  try {
    const resposta = await fetch(endereco, { redirect: "error", signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });

    if (!resposta.ok || Number(resposta.headers.get("content-length") ?? 0) > LIMITE_DA_CAPA_BYTES) return null;

    const conteudo = Buffer.from(await resposta.arrayBuffer());
    const tipo = detectarTipoImagem(conteudo);

    if (!tipo || conteudo.length > LIMITE_DA_CAPA_BYTES) return null;

    const nome = `${Date.now()}-${Math.round(Math.random() * 1e9)}${EXTENSAO_POR_TIPO[tipo]}`;

    await fs.promises.mkdir(path.join(RAIZ_UPLOADS, "dicas"), { recursive: true });
    await fs.promises.writeFile(path.join(RAIZ_UPLOADS, "dicas", nome), conteudo);

    return `/uploads/dicas/${nome}`;
  } catch {
    return null;
  }
}

/** Primeira linha da legenda vira o título, e o resto, a anotação. As hashtags do fim ficam de fora. */
export function textoDaLegenda(legenda: string | null): { titulo: string; anotacao: string | null } {
  const semHashtags = (legenda ?? "").replace(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u, "").trim();
  const [primeira = "", ...resto] = semHashtags.split("\n");
  const linha = primeira.trim();
  const titulo = linha.length > TAMANHO_DO_TITULO ? `${linha.slice(0, TAMANHO_DO_TITULO - 1).trimEnd()}…` : linha;
  // Um título cortado perderia o fim da frase: nesse caso a anotação leva a legenda inteira.
  const anotacao = (titulo === linha ? resto.join("\n") : semHashtags).trim().slice(0, TAMANHO_DA_ANOTACAO);

  return { titulo: titulo || "Reel do NomadPlan", anotacao: anotacao || null };
}

/** Cria a dica em rascunho a partir de um Reel da conta conectada. Nulo se ele já virou dica ou não é um Reel. */
export async function importarReel(id: string, idAutor: number) {
  const reel = paraReel(await comLegendaSePuder<MidiaDaApi>(`${VERSAO}/${id}`, await tokenAtual()));

  if (!reel || (await prisma.dica.count({ where: { OR: [{ idInstagram: reel.id }, { linkInstagram: reel.link }] } }))) return null;

  return prisma.dica.create({
    data: {
      ...textoDaLegenda(reel.legenda),
      linkInstagram: reel.link,
      idInstagram: reel.id,
      perfilOrigem: reel.usuario,
      imagemUrl: await baixarCapa(reel.capaUrl),
      idAutor,
    },
  });
}
