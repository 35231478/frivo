/** Proposta 5.4 (CT-03): o SQL dos dias de aviso do contrato é aditivo e idempotente, e bate com o schema. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-05-13_contrato_aviso_dias.sql"), "utf8");
const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");

describe("SQL dos dias de aviso do contrato", () => {
  it("só ADD COLUMN IF NOT EXISTS; nenhum UPDATE, DELETE, DROP ou INSERT", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT)\b/i);
    expect(comandos).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "contrato_aviso_dias" INTEGER NOT NULL DEFAULT 60;`);
  });

  it("o schema tem a mesma coluna, com o padrão de fábrica 60", () => {
    expect(schema).toMatch(/contratoAvisoDias\s+Int\s+@default\(60\) @map\("contrato_aviso_dias"\)/);
  });
});
