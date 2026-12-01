-- Custo por pessoa nas paradas, número de pessoas no roteiro e posição (marcada no mapa) das paradas livres.
ALTER TABLE "roteiro" ADD COLUMN "numero_pessoas" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "item_roteiro" ADD COLUMN "custo_por_pessoa" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION;
