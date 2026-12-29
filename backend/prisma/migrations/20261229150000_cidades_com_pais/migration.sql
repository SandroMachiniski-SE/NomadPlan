-- Cidades com país: a tabela passa a aceitar cidades da América do Sul (GeoNames), além dos municípios
-- do IBGE. As linhas que já existem são do Brasil. Fora dele não há UF: vale a região (texto).
ALTER TABLE "municipio"
    ADD COLUMN "pais" CHAR(2) NOT NULL DEFAULT 'BR',
    ADD COLUMN "regiao" TEXT,
    ADD COLUMN "fuso" TEXT,
    ALTER COLUMN "uf" DROP NOT NULL,
    ADD CONSTRAINT "municipio_uf_no_brasil_check" CHECK ("pais" <> 'BR' OR "uf" IS NOT NULL);

-- Cada ponto aponta para a cidade exata: o nome sozinho não distingue cidades homônimas. Os pontos que já
-- existem são ligados por "npm run municipios:importar"; nulo = cidade não identificada.
ALTER TABLE "ponto_turistico" ADD COLUMN "codigo_municipio" INTEGER;

ALTER TABLE "ponto_turistico"
    ADD CONSTRAINT "ponto_turistico_codigo_municipio_fkey" FOREIGN KEY ("codigo_municipio")
    REFERENCES "municipio"("codigo_ibge") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "ponto_turistico_codigo_municipio_idx" ON "ponto_turistico" ("codigo_municipio");
