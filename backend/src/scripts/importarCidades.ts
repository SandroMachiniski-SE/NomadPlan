import "dotenv/config";
import prisma from "../lib/prisma";
import { lerCidades } from "../lib/cidadesAmericaDoSul";
import { ligarPontosSemCidade } from "../lib/cidadeDoPonto";
import { importarMunicipios } from "../lib/municipios";

// Uso: npm run cidades:importar
//
// Leva ao banco as cidades de prisma/dados/cidades-america-do-sul.json (gerado por "npm run
// cidades:baixar"). Pode ser repetido: atualiza pelo código. As telas ainda não mostram estas cidades.

async function main() {
  const total = await importarMunicipios(lerCidades());
  const ligados = await ligarPontosSemCidade();

  console.log(`${total} cidades gravadas; ${ligados} pontos ligados à sua cidade.`);
}

main()
  .catch((erro) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
