-- Modelos de orçamento: um orçamento guardado para começar outros por ele.
--   conteudo (JSON): os itens (cadastro, descrição, quantidade, observação, pavimento, ambiente, metros e materiais mudados),
--   o prazo, as garantias, o não incluso e as normas. Nunca guarda preço, custo, desconto, cliente nem equipamento.
-- Só acréscimo: uma tabela nova e vazia. Nenhum orçamento muda. Pode rodar mais de uma vez.
BEGIN;

CREATE TABLE IF NOT EXISTS "orcamento_modelos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "conteudo" JSONB NOT NULL,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orcamento_modelos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "orcamento_modelos_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "orcamento_modelos_empresa_id_nome_key" ON "orcamento_modelos" ("empresa_id", "nome");

COMMIT;
