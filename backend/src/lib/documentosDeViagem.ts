import { PAISES } from "./cidadesAmericaDoSul";

// Documentos que o turista brasileiro leva a cada país da América do Sul. A lista vem pronta no roteiro
// que sai do Brasil, e a pessoa vai marcando o que já separou (tabela documento_separado).
//
// Regra de fronteira muda: cada item diz de onde veio, e o que só apareceu em fonte não oficial (ou em
// fontes que se contradizem) leva `confirmar`. Ao rever a lista, atualize CONFERIDO_EM.
//
// O `codigo` fica gravado nos roteiros: não reaproveite um código para outro documento.

export const CONFERIDO_EM = "2026-12-29";

export type QuandoPrecisa = "sempre" | "menor" | "carro";

export interface DocumentoDeViagem {
  codigo: string;
  texto: string;
  detalhe: string;
  quando: QuandoPrecisa;
  /** A regra não foi confirmada em fonte oficial: a pessoa precisa conferir antes de viajar. */
  confirmar: boolean;
  fonte: { nome: string; url: string };
}

const PF = {
  nome: "Polícia Federal",
  url: "https://www.gov.br/pf/pt-br/assuntos/passaporte/suporte/duvidas_/inicio/mercosul",
};
const PF_MENORES = { nome: "Polícia Federal", url: "https://www.gov.br/pf/pt-br/assuntos/imigracao/duvidas-frequentes" };
const ANVISA = {
  nome: "Anvisa (lista de 2022)",
  url: "https://www.gov.br/anvisa/pt-br/assuntos/paf/certificado-internacional-de-vacinacao/arquivos/lista-simplificada-de-paises-que-exigem-o-civp-febre-amarela/@@display-file/file",
};
const EMBAIXADA_DA_FRANCA = {
  nome: "Embaixada da França no Brasil",
  url: "https://br.diplomatie.gouv.fr/pt-br/noticia-importante-franca-suspende-exigencia-de-visto-de-curta-duracao-para-brasileiros-que-viajem",
};
const GOVERNO_DA_GUIANA = { nome: "Ministério das Relações Exteriores da Guiana", url: "https://www.minfor.gov.gy/visa-information" };
const GUIA_DO_SURINAME = {
  nome: "Suriname Guide (não oficial)",
  url: "https://suriname-guide.com/planning/before-you-go/suriname-entry-requirements-e-visa/",
};
const CHUBB = {
  nome: "Chubb Seguros (não oficial)",
  url: "https://www.chubb.com/br-pt/individuals-families/recursos/paises-que-exigem-seguro-viagem-obrigatorio.html",
};
const OUVIRAM = {
  nome: "Ouviram (não oficial)",
  url: "https://ouviram.com.br/turismo/viagens-para-paises-vizinhos-documentos",
};
const CARTA_VERDE = {
  nome: "Bradesco Seguros",
  url: "https://www.bradescoseguros.com.br/clientes/produtos/seguro-auto/carta-verde",
};
const SEGUROS = { nome: "Seguro Viagem (não oficial)", url: "https://www.seguroviagem.srv.br/blog/seguros-mercosul/" };

type Item = Omit<DocumentoDeViagem, "codigo" | "quando" | "confirmar"> & { confirmar?: boolean; quando?: QuandoPrecisa };

const identidadeOuPassaporte: Item = {
  texto: "Carteira de identidade ou passaporte",
  detalhe:
    "Para turismo, a identidade (RG ou CIN) serve se foi emitida há menos de 10 anos e a foto permite reconhecer você. CNH, carteira profissional e certidão de nascimento não são aceitas. Viagem que não é de turismo pede passaporte.",
  fonte: PF,
};

const febreAmarela: Item = {
  texto: "Certificado Internacional de Vacinação contra febre amarela (CIVP)",
  detalhe: "A dose precisa ter sido tomada pelo menos 10 dias antes da viagem. A emissão é gratuita, pela internet. A lista consultada é antiga: confira se a exigência continua.",
  confirmar: true,
  fonte: ANVISA,
};

const autorizacaoDeMenor: Item = {
  quando: "menor",
  texto: "Autorização de viagem para menor de 18 anos",
  detalhe:
    "Necessária quando a criança ou o adolescente viaja sem um dos pais ou sem os dois: autorização assinada com firma reconhecida, em duas vias por menor. O documento de identidade do menor também é obrigatório.",
  fonte: PF_MENORES,
};

const habilitacaoECarro: Item = {
  quando: "carro",
  texto: "CNH física e documento do carro (CRLV) impresso",
  detalhe:
    "A versão digital pode não ser aceita. Se o carro não está no seu nome, leve autorização do dono com firma reconhecida e apostilada.",
  confirmar: true,
  fonte: OUVIRAM,
};

const cartaVerde: Item = {
  quando: "carro",
  texto: "Seguro Carta Verde",
  detalhe: "Seguro obrigatório contra danos a terceiros para carro brasileiro. Contrate antes de cruzar a fronteira.",
  confirmar: true,
  fonte: CARTA_VERDE,
};

const seguroLocal = (nome: string, detalhe: string): Item => ({
  quando: "carro",
  texto: nome,
  detalhe,
  confirmar: true,
  fonte: SEGUROS,
});

const equipamentos: Item = {
  quando: "carro",
  texto: "Dois triângulos e extintor de incêndio",
  detalhe: "Costumam ser cobrados na fiscalização da estrada.",
  confirmar: true,
  fonte: OUVIRAM,
};

const DOCUMENTOS: Record<string, Record<string, Item>> = {
  AR: {
    identidade: identidadeOuPassaporte,
    seguro: {
      texto: "Seguro de saúde de viagem",
      detalhe: "Um decreto de 2025 (366/2025) passou a exigir seguro de saúde na entrada, mas a cobrança na fronteira varia. Leve a apólice.",
      confirmar: true,
      fonte: CHUBB,
    },
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
    "carro-seguro": cartaVerde,
    "carro-equipamentos": equipamentos,
  },
  BO: {
    identidade: identidadeOuPassaporte,
    "febre-amarela": febreAmarela,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
    "carro-seguro": seguroLocal(
      "Seguro para o carro na Bolívia",
      "As fontes se contradizem: umas pedem o SOAT boliviano, outras aceitam a Carta Verde. Pergunte à seguradora e ao consulado antes de ir.",
    ),
  },
  CL: {
    identidade: identidadeOuPassaporte,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
    "carro-seguro": seguroLocal("Seguro SOAPEX", "Seguro obrigatório para carro estrangeiro no Chile. Contrate antes de cruzar a fronteira."),
  },
  CO: {
    identidade: identidadeOuPassaporte,
    "febre-amarela": febreAmarela,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
    "carro-seguro": seguroLocal("Seguro SOAT", "Seguro obrigatório na Colômbia, contratado para o período da viagem."),
  },
  EC: {
    identidade: identidadeOuPassaporte,
    "febre-amarela": febreAmarela,
    galapagos: {
      texto: "Se for a Galápagos: cartão de trânsito e seguro de viagem",
      detalhe: "As ilhas cobram o cartão de controle de trânsito (cerca de US$ 20) e pedem seguro. No continente não é preciso.",
      confirmar: true,
      fonte: CHUBB,
    },
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
  },
  GF: {
    passaporte: {
      texto: "Passaporte",
      detalhe: "Válido por pelo menos 3 meses depois da data de saída. A identidade não serve.",
      fonte: EMBAIXADA_DA_FRANCA,
    },
    visto: {
      texto: "Conferir se a isenção de visto ainda vale",
      detalhe:
        "Desde 31/07/2026 o brasileiro não precisa de visto para ficar até 30 dias, mas a isenção é temporária: foi anunciada por seis meses, até cerca de 31/01/2027. Confira antes de comprar a passagem.",
      confirmar: true,
      fonte: EMBAIXADA_DA_FRANCA,
    },
    seguro: {
      texto: "Seguro de viagem de pelo menos € 30.000",
      detalhe: "Precisa cobrir despesas médicas e repatriação durante toda a estadia.",
      fonte: EMBAIXADA_DA_FRANCA,
    },
    hospedagem: {
      texto: "Comprovante de hospedagem e de dinheiro para a viagem",
      detalhe: "Reserva de hotel ou declaração de quem vai receber você, e prova de que pode pagar a estadia.",
      fonte: EMBAIXADA_DA_FRANCA,
    },
    "febre-amarela": {
      texto: "Certificado Internacional de Vacinação contra febre amarela (CIVP)",
      detalhe: "A dose precisa ter sido tomada pelo menos 10 dias antes da viagem. A emissão é gratuita, pela internet.",
      fonte: EMBAIXADA_DA_FRANCA,
    },
    menor: autorizacaoDeMenor,
    "carro-documentos": {
      quando: "carro",
      texto: "CNH, documento do carro no seu nome e seguro francês",
      detalhe: "O seguro é vendido na fronteira (de € 95 por 15 dias a € 170 por mês). O controle de Saint-Georges funciona das 7h às 19h.",
      fonte: EMBAIXADA_DA_FRANCA,
    },
  },
  GY: {
    passaporte: {
      texto: "Passaporte",
      detalhe: "O brasileiro com passaporte comum não precisa de visto para ficar até 90 dias. Não conte com a identidade.",
      fonte: GOVERNO_DA_GUIANA,
    },
    "febre-amarela": febreAmarela,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
  },
  PE: {
    identidade: identidadeOuPassaporte,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
    "carro-seguro": seguroLocal("Seguro SOAT", "Seguro obrigatório no Peru, contratado para o período da viagem."),
  },
  PY: {
    identidade: identidadeOuPassaporte,
    "febre-amarela": febreAmarela,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
    "carro-seguro": cartaVerde,
    "carro-equipamentos": equipamentos,
  },
  SR: {
    passaporte: {
      texto: "Passaporte",
      detalhe: "Válido por pelo menos 6 meses. Não conte com a identidade.",
      confirmar: true,
      fonte: GUIA_DO_SURINAME,
    },
    taxa: {
      texto: "Taxa de entrada paga pela internet",
      detalhe: "Cerca de US$ 50 mais a tarifa do serviço, paga antes da viagem. Dispensa o visto para ficar até 90 dias.",
      confirmar: true,
      fonte: GUIA_DO_SURINAME,
    },
    formulario: {
      texto: "Formulário de imigração preenchido pela internet",
      detalhe: "Feito em icf.sr antes de chegar.",
      confirmar: true,
      fonte: GUIA_DO_SURINAME,
    },
    "febre-amarela": febreAmarela,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
  },
  UY: {
    identidade: identidadeOuPassaporte,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
    "carro-seguro": cartaVerde,
  },
  VE: {
    passaporte: {
      texto: "Passaporte",
      detalhe: "Há fontes que dizem que a identidade é aceita, mas não achamos confirmação oficial. O passaporte é o mais seguro.",
      confirmar: true,
      fonte: PF,
    },
    seguro: {
      texto: "Seguro de viagem",
      detalhe: "Aparece como exigência de entrada em fontes não oficiais. Confirme com o consulado da Venezuela.",
      confirmar: true,
      fonte: CHUBB,
    },
    "febre-amarela": febreAmarela,
    menor: autorizacaoDeMenor,
    "carro-documentos": habilitacaoECarro,
  },
};

/** Os documentos de um país; vazio no Brasil e em país que não atendemos. */
export function documentosDoPais(pais: string): DocumentoDeViagem[] {
  return Object.entries(DOCUMENTOS[pais] ?? {}).map(([nome, { quando = "sempre", confirmar = false, ...item }]) => ({
    codigo: `${pais}-${nome}`,
    ...item,
    quando,
    confirmar,
  }));
}

export interface DocumentosDoPais {
  pais: string;
  nome: string;
  itens: (DocumentoDeViagem & { feito: boolean })[];
}

/** O que separar para os países do roteiro, com o que já foi marcado. Vazio se a viagem não sai do Brasil. */
export function documentosDaViagem(paises: string[], separados: string[]): DocumentosDoPais[] {
  const feitos = new Set(separados);

  return paises
    .filter((pais) => pais in DOCUMENTOS)
    .map((pais) => ({
      pais,
      nome: PAISES[pais],
      itens: documentosDoPais(pais).map((item) => ({ ...item, feito: feitos.has(item.codigo) })),
    }));
}

/** Se o código é de algum documento da lista. */
export function documentoExiste(codigo: string): boolean {
  return Object.keys(DOCUMENTOS).some((pais) => documentosDoPais(pais).some((d) => d.codigo === codigo));
}
