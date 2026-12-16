/** Varredura operacional, PR 6: o SQL das despesas do veículo é aditivo e idempotente, e bate com o schema. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-05-11_veiculo_despesas_vencimento.sql"), "utf8");
const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");

describe("SQL das despesas do veículo", () => {
  it("só ADD COLUMN IF NOT EXISTS e CREATE INDEX IF NOT EXISTS; nenhum UPDATE, DELETE ou DROP", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT)\b/i);
    expect(comandos).toContain(`ALTER TABLE "veiculo_documentos" ADD COLUMN IF NOT EXISTS "valor" DECIMAL(12,2);`);
    expect(comandos).toContain(`ALTER TABLE "veiculo_documentos" ADD COLUMN IF NOT EXISTS "conta_pagar_id" TEXT;`);
    expect(comandos).toContain(`CREATE INDEX IF NOT EXISTS "veiculo_documentos_conta_pagar_id_idx"`);
    expect(comandos).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "veiculo_aviso_dias" INTEGER NOT NULL DEFAULT 30;`);
  });

  it("o schema tem as mesmas colunas, com o padrão de fábrica 30", () => {
    expect(schema).toMatch(/veiculoAvisoDias\s+Int\s+@default\(30\) @map\("veiculo_aviso_dias"\)/);
    expect(schema).toMatch(/contaPagarId\s+String\?\s+@map\("conta_pagar_id"\)/);
    expect(schema).toMatch(/valor\s+Decimal\?\s+@db\.Decimal\(12, 2\)/);
  });
});
