import { Router } from "express";
import { z } from "zod";
import prisma from "../lib/prisma";
import { limiteInteresse } from "../middleware/rateLimit";
import { idSchema, invalido, ler, lerId, naoEncontrado, rota, simOuNao, textoOpcional } from "../lib/requisicao";
import { idsComTexto, passeioNoAr, selecaoDoPasseio } from "../lib/vitrine";

// Vitrine de passeios de parceiros. O NomadPlan só apresenta o passeio e recebe o pedido de informação:
// não reserva, não cobra e não avisa o parceiro sozinho (o administrador repassa).

const passeiosRouter = Router();
const NAO_ENCONTRADO = "Passeio não encontrado.";

/** Muda quando o texto do aceite em FormularioInteresse.tsx muda. */
export const VERSAO_DO_CONSENTIMENTO = "interesse-passeio-v1";

const listaSchema = z.object({
  destino: z.string().trim().max(120).optional(),
  etiqueta: z.string().trim().max(40).optional(),
  parceiroId: idSchema.optional(),
  destaque: simOuNao,
});

const interesseSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  email: z.string().trim().max(254).pipe(z.email()),
  telefone: textoOpcional(30).refine((telefone) => !telefone || /^(?=(?:\D*\d){8,15}\D*$)[+\d\s().-]+$/.test(telefone), {
    message: "Informe um telefone válido, com DDD, ou deixe em branco.",
  }),
  periodoPretendido: textoOpcional(120),
  quantidadePessoas: z.number().int().min(1).max(200).nullable().optional(),
  mensagem: textoOpcional(1000),
});

passeiosRouter.get(
  "/",
  rota("listar os passeios", async (req, res) => {
    const { destino, etiqueta, parceiroId, destaque } = ler(listaSchema, req.query, "Filtros inválidos.");

    const [passeios, comEtiquetas] = await Promise.all([
      prisma.passeio.findMany({
        where: {
          ...passeioNoAr,
          destaque,
          idParceiro: parceiroId,
          ...(etiqueta ? { etiquetas: { has: etiqueta } } : {}),
          ...(destino ? { id: { in: await idsComTexto("passeio", ["destino"], destino) } } : {}),
        },
        orderBy: [{ destaque: "desc" }, { ordem: "asc" }, { id: "desc" }],
        select: selecaoDoPasseio,
      }),
      prisma.passeio.findMany({ where: passeioNoAr, select: { etiquetas: true } }),
    ]);

    // Todas as etiquetas no ar, e não só as do filtro atual: são as opções da tela.
    const etiquetas = [...new Set(comEtiquetas.flatMap((p) => p.etiquetas))].sort((a, b) => a.localeCompare(b, "pt-BR"));

    return res.json({ total: passeios.length, dados: passeios, etiquetas });
  }),
);

passeiosRouter.get(
  "/:id",
  rota("buscar o passeio", async (req, res) => {
    const id = lerId(req, NAO_ENCONTRADO);
    const passeio = await prisma.passeio.findFirst({ where: { id, ...passeioNoAr }, select: selecaoDoPasseio });

    if (!passeio) throw naoEncontrado(NAO_ENCONTRADO);

    return res.json(passeio);
  }),
);

passeiosRouter.post(
  "/:id/interesses",
  limiteInteresse,
  rota("registrar o interesse", async (req, res) => {
    const idPasseio = lerId(req, NAO_ENCONTRADO);

    if (req.body?.consentimento !== true) {
      throw invalido("Marque a autorização para enviarmos seus dados à empresa que organiza o passeio.");
    }

    const dados = ler(interesseSchema, req.body, "Confira o nome, o e-mail e os outros campos do formulário.");

    if (!(await prisma.passeio.count({ where: { id: idPasseio, ...passeioNoAr } }))) throw naoEncontrado(NAO_ENCONTRADO);

    await prisma.interessePasseio.create({
      data: { ...dados, idPasseio, consentimentoEm: new Date(), consentimentoVersao: VERSAO_DO_CONSENTIMENTO },
    });

    return res.status(201).json({ mensagem: "Recebemos seu interesse. A empresa entra em contato." });
  }),
);

export default passeiosRouter;
