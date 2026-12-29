// O NomadPlan nasceu no Brasil: horários de funcionamento, o início do passeio e o dia das métricas
// valem no horário de Brasília, seja qual for o fuso do servidor (o contêiner da VPS roda em UTC,
// e com o relógio dele um museu que abre às 13h parecia aberto às 12:14).
//
// Nos outros países, "aberto agora" usa o fuso da cidade (municipio.fuso). Já o roteiro gerado é um
// plano no relógio de quem está lá: "9h" quer dizer 9h na cidade visitada. As contas usam o relógio de
// Brasília do começo ao fim (entrada, horários de funcionamento e tela), então o número não muda.

export const FUSO_PADRAO = "America/Sao_Paulo";

const DIAS_DA_SEMANA = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Criar um formatador custa caro: um por fuso, na primeira vez.
const formatadores = new Map<string, Intl.DateTimeFormat>();

function formatadorDe(fuso: string): Intl.DateTimeFormat {
  let formatador = formatadores.get(fuso);

  if (!formatador) {
    formatador = new Intl.DateTimeFormat("en-US", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatadores.set(fuso, formatador);
  }

  return formatador;
}

export interface HoraLocal {
  ano: number;
  /** 1 a 12. */
  mes: number;
  dia: number;
  /** 0 = domingo, como Date.getDay(). */
  diaDaSemana: number;
  hora: number;
  minuto: number;
}

/** Data e hora que o relógio do lugar (Brasília, sem outro fuso) marca no instante dado. */
export function horaLocal(data: Date, fuso: string = FUSO_PADRAO): HoraLocal {
  const partes = Object.fromEntries(formatadorDe(fuso).formatToParts(data).map((p) => [p.type, p.value]));

  return {
    ano: Number(partes.year),
    mes: Number(partes.month),
    dia: Number(partes.day),
    diaDaSemana: DIAS_DA_SEMANA.indexOf(partes.weekday),
    hora: Number(partes.hour),
    minuto: Number(partes.minute),
  };
}

/** O instante em que o relógio de Brasília marca a data e a hora pedidas (dia além do mês vira o seguinte). */
export function instanteLocal(ano: number, mes: number, dia: number, hora: number, minuto = 0): Date {
  const comoSeFosseUtc = Date.UTC(ano, mes - 1, dia, hora, minuto);
  const local = horaLocal(new Date(comoSeFosseUtc));
  const diferenca = Date.UTC(local.ano, local.mes - 1, local.dia, local.hora, local.minuto) - comoSeFosseUtc;

  return new Date(comoSeFosseUtc - diferenca);
}
