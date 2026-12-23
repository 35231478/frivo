import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Tela única (22/12): o SQL só tira a trava NOT NULL do documento do cliente; não mexe em dado nem em tipo
describe("SQL 2027-07-02: CPF/CNPJ do cliente opcional", () => {
  const sql = readFileSync("prisma/sql/2027-07-02_cliente_cpf_cnpj_opcional.sql", "utf8");
  const comandos = sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).join(" ").split(";").map((c) => c.trim()).filter(Boolean);
  it("um comando só: DROP NOT NULL na coluna cpf_cnpj de clientes", () => {
    expect(comandos).toEqual(['ALTER TABLE "clientes" ALTER COLUMN "cpf_cnpj" DROP NOT NULL']);
  });
  it("nada de UPDATE, DELETE, DROP TABLE/COLUMN, RENAME ou TYPE", () => {
    expect(comandos.join(" ")).not.toMatch(/\b(UPDATE|DELETE|DROP\s+(TABLE|COLUMN|INDEX|CONSTRAINT)|RENAME|TYPE)\b/i);
  });
  it("o schema do Prisma já diz que o documento é opcional", () => {
    expect(readFileSync("prisma/schema.prisma", "utf8")).toContain('cpfCnpj                    String?          @map("cpf_cnpj")');
  });
});
