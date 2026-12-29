import { AGENTE } from "../lib/baixarCidade";
import {
  converterCidadesDoGeoNames,
  extrairDoZip,
  gravarArquivoDeCidades,
  lerRegioes,
  PAISES,
} from "../lib/cidadesAmericaDoSul";

// Uso: npm run cidades:baixar
//
// Baixa do GeoNames (CC BY 4.0) as cidades com mais de 500 habitantes, e as sedes administrativas, dos
// países da América do Sul fora o Brasil e grava prisma/dados/cidades-america-do-sul.json. Depois,
// "npm run cidades:importar" leva ao banco.

const BASE = "https://download.geonames.org/export/dump";
// São mais de 5 mil: bem menos que isso é resposta errada.
const MINIMO_DE_CIDADES = 4000;

async function baixar(arquivo: string): Promise<Buffer> {
  const resposta = await fetch(`${BASE}/${arquivo}`, {
    headers: { "User-Agent": AGENTE },
    signal: AbortSignal.timeout(200_000),
  });

  if (!resposta.ok) throw new Error(`${BASE}/${arquivo} respondeu ${resposta.status}.`);

  return Buffer.from(await resposta.arrayBuffer());
}

async function main() {
  const [zip, regioes] = await Promise.all([baixar("cities500.zip"), baixar("admin1CodesASCII.txt")]);
  const cidades = converterCidadesDoGeoNames(
    extrairDoZip(zip, "cities500.txt").toString("utf8"),
    lerRegioes(regioes.toString("utf8")),
  );
  const semCidade = Object.keys(PAISES).filter((pais) => !cidades.some((c) => c.pais === pais));

  if (cidades.length < MINIMO_DE_CIDADES || semCidade.length > 0) {
    throw new Error(`Vieram ${cidades.length} cidades (países sem nenhuma: ${semCidade.join(", ") || "-"}); arquivo não gravado.`);
  }

  gravarArquivoDeCidades(cidades, new Date().toISOString().slice(0, 10));
  console.log(`${cidades.length} cidades gravadas em prisma/dados/cidades-america-do-sul.json.`);
}

main().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
