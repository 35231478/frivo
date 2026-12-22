/** Relatórios, item 3 (DRE configurável): o SQL é aditivo e idempotente, e bate com o schema. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-06-24_dre_configuravel.sql"), "utf8");
const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");

describe("SQL da DRE configurável", () => {
  it("só ADD COLUMN IF NOT EXISTS, sem padrão; nenhum UPDATE, DELETE, DROP ou INSERT", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT)\b/i);
    expect(comandos.trim()).toBe(`ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "linha_dre" VARCHAR(30);`);
  });

  it("o schema tem a mesma coluna, opcional", () => {
    expect(schema).toMatch(/linhaDre\s+String\?\s+@map\("linha_dre"\) @db\.VarChar\(30\)/);
  });
});
