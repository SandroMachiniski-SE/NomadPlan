import { Router, Request, Response } from "express";
import { z } from "zod";
import { autenticar } from "../middleware/auth";
import { limiteBuscaCidade, limitePrepararCidade } from "../middleware/rateLimit";
import { cidadesComPontos, normalizarCidade } from "../lib/cidades";
import { buscarCidadesNoBrasil, ErroGeocodificacao, localizarEndereco, UFS, type CidadeEncontrada } from "../lib/geocodificacao";
import { buscarMunicipiosPorNome, municipioMaisProximo, procurarMunicipio, separarUf } from "../lib/municipios";
import { PAISES } from "../lib/cidadesAmericaDoSul";
import {
  buscarCidadesDoPais,
  cidadeDeFora,
  cidadeDigitada,
  contarLugaresDaCidadeDeFora,
  SIGLAS_DOS_PAISES,
} from "../lib/cidadesDeFora";
import {
  consultarPreparo,
  consultarPreparoDeFora,
  PONTOS_PARA_CIDADE_PRONTA,
  pontosDaCidade,
  prepararCidade,
  prepararCidadeDeFora,
  type PreparoDeCidade,
} from "../lib/cidadesSobDemanda";

const cidadesRouter = Router();

const NOME_DE_CIDADE = /^[\p{L}0-9 .'’-]+$/u;

const buscaSchema = z.object({
  q: z.string().trim().min(2, "Digite ao menos 2 letras.").max(80),
  pais: z.enum(SIGLAS_DOS_PAISES, { message: "Escolha um país da América do Sul." }).default("BR"),
});

const prepararSchema = z.object({
  cidade: z.string().trim().min(2).max(80).regex(NOME_DE_CIDADE),
  uf: z.enum(UFS),
  // Coordenadas do centro, como o Nominatim devolveu na busca: servem só para distinguir
  // cidades de mesmo nome em estados diferentes. Têm de cair dentro do Brasil.
  latitude: z.coerce.number().min(-34).max(6),
  longitude: z.coerce.number().min(-74).max(-28),
});

// Cidade de outro país: o código basta (nome e centro vêm do nosso banco).
const cidadeDeForaSchema = z.object({ codigoIbge: z.coerce.number().int().positive().max(2_147_483_647) });

const pertoSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

// Mais longe que isso da sede mais próxima, a pessoa não está no Brasil (ou está no mar).
const DISTANCIA_MAXIMA_DA_SEDE_KM = 50;

const consultaSchema = z.object({
  cidade: z.string().trim().min(2).max(80),
  uf: z.enum(UFS),
});

const enderecoSchema = z.object({
  endereco: z.string().trim().max(200).default(""),
  cidade: z.string().trim().min(2).max(120),
});

function resumoDoPreparo(preparo: PreparoDeCidade | undefined) {
  return preparo
    ? { estado: preparo.estado, etapa: preparo.etapa, pontos: preparo.pontos ?? null, erro: preparo.erro ?? null }
    : null;
}

// Busca cidades pelo nome, num país da América do Sul (Brasil, se não vier outro). Cada resultado diz se a cidade já tem dados
// ("disponivel") ou se precisa ser preparada antes (POST /cidades/preparar).
cidadesRouter.get("/buscar", limiteBuscaCidade, async (req: Request, res: Response) => {
  try {
    const consulta = buscaSchema.safeParse(req.query);

    if (!consulta.success) {
      return res.status(400).json({ erro: consulta.error.issues[0]?.message ?? "Busca inválida." });
    }

    const { q: texto, pais } = consulta.data;

    if (pais !== "BR") {
      const deFora = await buscarCidadesDoPais(pais, texto);
      const dados = await Promise.all(
        deFora.map(async ({ fuso: _fuso, populacao: _populacao, ...cidade }) => {
          const pontos = await contarLugaresDaCidadeDeFora({ ...cidade, fuso: _fuso, populacao: _populacao });

          return {
            ...cidade,
            uf: null,
            pontos,
            disponivel: pontos >= PONTOS_PARA_CIDADE_PRONTA,
            preparo: resumoDoPreparo(consultarPreparoDeFora(cidade.codigoIbge)),
          };
        }),
      );

      return res.json({ dados, semServidorDeMapas: false });
    }

    const alvo = normalizarCidade(texto);
    let encontradas: (CidadeEncontrada & { codigoIbge?: number })[] = [];
    let semServidorDeMapas = false;

    try {
      encontradas = await buscarCidadesNoBrasil(texto);
    } catch (erro) {
      // Sem o serviço de busca, os municípios do IBGE no banco (e as cidades que já têm dados).
      console.error("Erro ao buscar cidades:", erro);
      semServidorDeMapas = true;
      encontradas = await buscarMunicipiosPorNome(texto);
    }

    const dados = await Promise.all(
      encontradas.map(async (c) => {
        const pontos = await pontosDaCidade(c.cidade, c.latitude, c.longitude);
        const codigoIbge = c.codigoIbge ?? (await procurarMunicipio(`${c.cidade}/${c.uf}`))[0]?.codigoIbge ?? null;

        return {
          ...c,
          pais: "BR",
          codigoIbge,
          pontos,
          disponivel: pontos >= PONTOS_PARA_CIDADE_PRONTA,
          preparo: resumoDoPreparo(consultarPreparo(c.cidade, c.uf)),
        };
      }),
    );

    // Cidades já cadastradas que a busca externa não trouxe (ou que ela não achou).
    const jaListadas = new Set(dados.map((d) => normalizarCidade(d.cidade)));
    const locais = (await cidadesComPontos())
      .filter((c) => normalizarCidade(c.cidade).includes(alvo) && !jaListadas.has(normalizarCidade(c.cidade)))
      .map((c) => ({
        cidade: c.cidade,
        pais: "BR",
        uf: null,
        latitude: null,
        longitude: null,
        codigoIbge: null,
        pontos: c.pontos,
        disponivel: true,
        preparo: null,
      }));

    return res.json({ dados: [...dados, ...locais], semServidorDeMapas });
  } catch (error) {
    console.error("Erro ao buscar cidades:", error);

    return res.status(500).json({ erro: "Erro interno ao buscar cidades." });
  }
});

// Município de quem usa o GPS: a sede mais próxima das coordenadas. É POST para que as
// coordenadas não apareçam na URL (e no log de acesso); elas não são gravadas.
cidadesRouter.post("/perto", limiteBuscaCidade, async (req: Request, res: Response) => {
  try {
    const pedido = pertoSchema.safeParse(req.body);

    if (!pedido.success) {
      return res.status(400).json({ erro: "Coordenadas inválidas." });
    }

    const municipio = await municipioMaisProximo(pedido.data.latitude, pedido.data.longitude);

    if (!municipio || municipio.distanciaKm > DISTANCIA_MAXIMA_DA_SEDE_KM) {
      return res.status(404).json({ erro: "Não encontramos um município do Brasil perto de você." });
    }

    const { distanciaKm: _distancia, ...dados } = municipio;

    return res.json(dados);
  } catch {
    // Sem o erro no log: ele pode carregar as coordenadas da consulta.
    console.error("Erro ao procurar o município mais próximo.");

    return res.status(500).json({ erro: "Erro interno ao procurar a sua cidade." });
  }
});

// Posição do endereço de um lugar que está sendo cadastrado: quem cadastra quase nunca sabe as
// coordenadas. Sem achar o endereço (ou sem o Nominatim), devolve o centro da cidade, para a pessoa
// marcar o lugar exato no mapa; "precisao" diz qual dos dois veio.
cidadesRouter.get("/endereco", autenticar, limiteBuscaCidade, async (req: Request, res: Response) => {
  try {
    const consulta = enderecoSchema.safeParse(req.query);

    if (!consulta.success) {
      return res.status(400).json({ erro: "Informe a cidade (e o endereço) para localizar." });
    }

    const { endereco, cidade } = consulta.data;
    let semServidorDeMapas = false;

    if (endereco) {
      try {
        // "Santa Maria - RN": a UF digitada também filtra o resultado (há cidades de mesmo nome).
        const achado = await localizarEndereco(endereco, cidade, separarUf(cidade).uf);

        if (achado) {
          return res.json({ ...achado, precisao: "endereco" });
        }
      } catch (erro) {
        if (!(erro instanceof ErroGeocodificacao)) throw erro;

        console.error("Erro ao localizar endereço:", erro.message);
        semServidorDeMapas = true;
      }
    }

    const [municipio] = await procurarMunicipio(cidade);

    if (municipio) {
      return res.json({
        latitude: municipio.latitude,
        longitude: municipio.longitude,
        descricao: `${municipio.cidade}/${municipio.uf}`,
        precisao: "cidade",
      });
    }

    // Cidade de outro país que já tem lugares: ao menos o centro dela.
    const { deFora } = await cidadeDigitada(cidade);

    if (deFora) {
      return res.json({
        latitude: deFora.latitude,
        longitude: deFora.longitude,
        descricao: `${deFora.cidade}, ${PAISES[deFora.pais]}`,
        precisao: "cidade",
      });
    }

    return semServidorDeMapas
      ? res.status(503).json({ erro: "Não foi possível consultar o endereço agora." })
      : res.status(404).json({ erro: "Não encontramos esse endereço nem a cidade." });
  } catch (error) {
    console.error("Erro ao localizar endereço:", error);

    return res.status(500).json({ erro: "Erro interno ao localizar o endereço." });
  }
});

// Pede a preparação de uma cidade nova: baixa os lugares do OpenStreetMap em segundo plano.
cidadesRouter.post("/preparar", autenticar, limitePrepararCidade, async (req: Request, res: Response) => {
  try {
    const porCodigo = cidadeDeForaSchema.safeParse(req.body);
    const deFora = porCodigo.success ? await cidadeDeFora(porCodigo.data.codigoIbge) : null;
    const pedido = prepararSchema.safeParse(req.body);

    if (!deFora && !pedido.success) {
      return res.status(400).json({ erro: "Cidade inválida. Escolha uma das opções da busca." });
    }

    const resultado = deFora
      ? await prepararCidadeDeFora(deFora, req.usuario!.id)
      : await prepararCidade(pedido.data!.cidade, pedido.data!.uf, pedido.data!.latitude, pedido.data!.longitude, req.usuario!.id);

    if (resultado.situacao === "ocupado") {
      return res.status(429).json({
        erro: "Outras cidades estão sendo preparadas agora. Tente novamente em alguns minutos.",
      });
    }

    if (resultado.situacao === "pronta") {
      return res.json({ estado: "pronta", pontos: resultado.pontos });
    }

    return res.status(202).json(resumoDoPreparo(resultado.preparo));
  } catch (error) {
    console.error("Erro ao preparar cidade:", error);

    return res.status(500).json({ erro: "Erro interno ao preparar a cidade." });
  }
});

// Acompanhamento do preparo (a tela consulta de poucos em poucos segundos).
cidadesRouter.get("/preparar", async (req: Request, res: Response) => {
  const porCodigo = cidadeDeForaSchema.safeParse(req.query);
  const consulta = consultaSchema.safeParse(req.query);

  if (!porCodigo.success && !consulta.success) {
    return res.status(400).json({ erro: "Informe a cidade e a UF." });
  }

  const preparo = porCodigo.success
    ? consultarPreparoDeFora(porCodigo.data.codigoIbge)
    : consultarPreparo(consulta.data!.cidade, consulta.data!.uf);

  if (!preparo) {
    return res.status(404).json({ erro: "Esta cidade não está sendo preparada." });
  }

  return res.json(resumoDoPreparo(preparo));
});

export default cidadesRouter;
