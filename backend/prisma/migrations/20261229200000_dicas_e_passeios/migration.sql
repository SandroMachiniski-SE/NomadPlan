-- Aba Dicas, vitrine de passeios de parceiros, interesses, configurações do site e ligação com o Instagram.
CREATE TYPE "StatusPublicacao" AS ENUM ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO');

CREATE TYPE "StatusInteresse" AS ENUM ('NOVO', 'ENVIADO_AO_PARCEIRO', 'CONCLUIDO', 'DESCARTADO');

CREATE TABLE "configuracao_site" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "instagram_url" TEXT,
    "instagram_usuario" TEXT,
    "data_atualizacao" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracao_site_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "conexao_instagram" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "token_cifrado" TEXT NOT NULL,
    "usuario" TEXT NOT NULL,
    "renovado_em" TIMESTAMP(3) NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conexao_instagram_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dica" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "anotacao" TEXT,
    "link_instagram" TEXT NOT NULL,
    "id_instagram" TEXT,
    "perfil_origem" TEXT,
    "id_ponto" INTEGER,
    "id_roteiro" INTEGER,
    "imagem_url" TEXT,
    "imagem_credito" TEXT,
    "status" "StatusPublicacao" NOT NULL DEFAULT 'RASCUNHO',
    "destaque" BOOLEAN NOT NULL DEFAULT false,
    "id_autor" INTEGER,
    "data_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data_atualizacao" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dica_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "parceiro" (
    "id" SERIAL NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "contato_nome" TEXT,
    "contato_email" TEXT,
    "contato_telefone" TEXT,
    "site" TEXT,
    "logo_url" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "observacoes" TEXT,
    "data_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parceiro_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "passeio" (
    "id" SERIAL NOT NULL,
    "id_parceiro" INTEGER NOT NULL,
    "titulo" TEXT NOT NULL,
    "resumo" TEXT NOT NULL,
    "descricao" TEXT,
    "destino" TEXT NOT NULL,
    "duracao_dias" INTEGER,
    "duracao_texto" TEXT,
    "preco_desde_centavos" INTEGER,
    "preco_observacao" TEXT,
    "etiquetas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "incluso" TEXT,
    "nao_incluso" TEXT,
    "organizador_texto" TEXT NOT NULL,
    "imagem_url" TEXT,
    "imagem_credito" TEXT,
    "imagem_fonte" TEXT,
    "status" "StatusPublicacao" NOT NULL DEFAULT 'RASCUNHO',
    "destaque" BOOLEAN NOT NULL DEFAULT false,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "data_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data_atualizacao" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "passeio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "interesse_passeio" (
    "id" SERIAL NOT NULL,
    "id_passeio" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "telefone" TEXT,
    "periodo_pretendido" TEXT,
    "quantidade_pessoas" INTEGER,
    "mensagem" TEXT,
    "consentimento_em" TIMESTAMP(3) NOT NULL,
    "consentimento_versao" TEXT NOT NULL,
    "status" "StatusInteresse" NOT NULL DEFAULT 'NOVO',
    "enviado_ao_parceiro_em" TIMESTAMP(3),
    "data_criacao" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interesse_passeio_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dica_id_instagram_key" ON "dica"("id_instagram");

CREATE INDEX "dica_status_idx" ON "dica"("status");

CREATE INDEX "dica_id_ponto_idx" ON "dica"("id_ponto");

CREATE INDEX "dica_id_roteiro_idx" ON "dica"("id_roteiro");

CREATE INDEX "passeio_status_idx" ON "passeio"("status");

CREATE INDEX "passeio_destino_idx" ON "passeio"("destino");

CREATE INDEX "passeio_id_parceiro_idx" ON "passeio"("id_parceiro");

CREATE INDEX "interesse_passeio_id_passeio_idx" ON "interesse_passeio"("id_passeio");

CREATE INDEX "interesse_passeio_status_idx" ON "interesse_passeio"("status");

ALTER TABLE "dica" ADD CONSTRAINT "dica_id_ponto_fkey" FOREIGN KEY ("id_ponto") REFERENCES "ponto_turistico"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "dica" ADD CONSTRAINT "dica_id_roteiro_fkey" FOREIGN KEY ("id_roteiro") REFERENCES "roteiro"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "dica" ADD CONSTRAINT "dica_id_autor_fkey" FOREIGN KEY ("id_autor") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "passeio" ADD CONSTRAINT "passeio_id_parceiro_fkey" FOREIGN KEY ("id_parceiro") REFERENCES "parceiro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "interesse_passeio" ADD CONSTRAINT "interesse_passeio_id_passeio_fkey" FOREIGN KEY ("id_passeio") REFERENCES "passeio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
