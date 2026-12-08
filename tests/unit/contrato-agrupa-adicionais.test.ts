/**
 * "Agrupa adicionais na fatura" lido do contrato, com queda para o cliente enquanto o contrato não tiver o
 * campo (pedido de coordenação de 07/12: a opção sai do cliente e vai para o contrato).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { agrupaAdicionaisDoContrato, agrupaAdicionaisNaFatura } from "@/lib/faturamento/agrupa-adicionais";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("agrupa adicionais: contrato, com queda para o cliente", () => {
  it("contrato sem o campo (nulo ou ausente) vale o cliente; preenchido vale o contrato", () => {
    expect(agrupaAdicionaisDoContrato({ agrupaAdicionais: null }, { agrupaAdicionais: true })).toBe(true);
    expect(agrupaAdicionaisDoContrato({}, { agrupaAdicionais: false })).toBe(false);
    expect(agrupaAdicionaisDoContrato({ agrupaAdicionais: false }, { agrupaAdicionais: true })).toBe(false);
    expect(agrupaAdicionaisDoContrato({ agrupaAdicionais: true }, { agrupaAdicionais: false })).toBe(true);
  });

  it("fatura única com vários contratos: agrupa quando algum agrupa; sem contrato, vale o cliente", () => {
    const cli = { agrupaAdicionais: false };
    expect(agrupaAdicionaisNaFatura([{ agrupaAdicionais: null }, { agrupaAdicionais: true }], cli)).toBe(true);
    expect(agrupaAdicionaisNaFatura([{ agrupaAdicionais: null }, { agrupaAdicionais: false }], cli)).toBe(false);
    expect(agrupaAdicionaisNaFatura([{ agrupaAdicionais: false }, { agrupaAdicionais: false }], { agrupaAdicionais: true })).toBe(false);
    expect(agrupaAdicionaisNaFatura([], { agrupaAdicionais: true })).toBe(true);
  });

  it("o faturamento lê pelo contrato (nada mais lê a opção direto do cliente)", () => {
    const src = ler("lib/faturamento/medicao-contrato-server.ts");
    expect(src).toContain("agrupaAdicionaisNaFatura(o.contratos, cliente)");
    expect(src).not.toMatch(/cliente\.agrupaAdicionais/);
  });

  it("SQL: a coluna é aditiva e nula; a cópia é outro arquivo, só UPDATE nos vazios", () => {
    const coluna = ler("prisma/sql/2027-05-01_contrato_agrupa_adicionais.sql");
    const codigo = coluna.split("\n").filter((l) => !l.startsWith("--")).join("\n");
    expect(codigo.trim()).toBe('ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "agrupa_adicionais" BOOLEAN;');
    const copia = ler("prisma/sql/2027-05-01_contrato_agrupa_adicionais_copiar.sql");
    const corpo = copia.split("\n").filter((l) => !l.startsWith("--")).join("\n");
    expect(corpo).toMatch(/UPDATE "contratos"/);
    expect(corpo).toMatch(/c\."agrupa_adicionais" IS NULL/);
    expect(corpo).not.toMatch(/DELETE|DROP|ALTER/i);
    expect(ler("prisma/schema.prisma")).toMatch(/agrupaAdicionais\s+Boolean\?\s+@map\("agrupa_adicionais"\)/);
  });
});
