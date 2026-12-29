-- Blog da página inicial: dicas e roteiros prontos escritos pela moderação.
CREATE TYPE "TipoPublicacao" AS ENUM ('DICA', 'ROTEIRO');

CREATE TABLE "publicacao" (
    "id" SERIAL NOT NULL,
    "tipo" "TipoPublicacao" NOT NULL,
    "titulo" TEXT NOT NULL,
    "resumo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "imagem_url" TEXT,
    "publicada_em" TIMESTAMP(3),
    "id_autor" INTEGER NOT NULL,
    "id_roteiro" INTEGER,
    "data_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data_atualizacao" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "publicacao_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "publicacao_publicada_em_idx" ON "publicacao"("publicada_em");

ALTER TABLE "publicacao" ADD CONSTRAINT "publicacao_id_autor_fkey" FOREIGN KEY ("id_autor") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "publicacao" ADD CONSTRAINT "publicacao_id_roteiro_fkey" FOREIGN KEY ("id_roteiro") REFERENCES "roteiro"("id") ON DELETE SET NULL ON UPDATE CASCADE;
