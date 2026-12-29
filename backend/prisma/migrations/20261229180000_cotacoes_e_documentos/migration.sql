-- Cotação do real nas moedas dos países atendidos, guardada para não consultar o serviço a cada tela
-- e para continuar mostrando a última quando ele estiver fora do ar.
CREATE TABLE "cotacao" (
    "moeda" CHAR(3) NOT NULL,
    "por_real" DOUBLE PRECISION NOT NULL,
    "data" DATE NOT NULL,
    "buscada_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cotacao_pkey" PRIMARY KEY ("moeda")
);

-- Documentos de viagem já separados num roteiro. A lista de documentos fica no código
-- (backend/src/lib/documentosDeViagem.ts); aqui só o que a pessoa marcou.
CREATE TABLE "documento_separado" (
    "id_roteiro" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,

    CONSTRAINT "documento_separado_pkey" PRIMARY KEY ("id_roteiro", "codigo"),
    CONSTRAINT "documento_separado_id_roteiro_fkey" FOREIGN KEY ("id_roteiro") REFERENCES "roteiro"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
