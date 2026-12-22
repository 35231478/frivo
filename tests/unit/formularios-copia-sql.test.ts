/**
 * Formulários, modelo único: o 2-copia.sql é gerado de lib/formularios/copia-sql.ts (o mesmo SQL que o código usa para
 * espelhar cada gravação). Se alguém mudar um sem o outro, este teste avisa:
 *   npx tsx scripts/formularios/gerar-copia-sql.ts
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { copiaCompleta, espelho, type Escopo } from "@/lib/formularios/copia-sql";

const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-01_formularios_copia/2-copia.sql");

describe("SQL da cópia dos formulários", () => {
  it("o 2-copia.sql é o que lib/formularios/copia-sql.ts gera", () => {
    const sql = readFileSync(ARQUIVO, "utf8");
    expect(sql.slice(sql.indexOf("BEGIN;"))).toBe(copiaCompleta() + "\n");
  });

  it("a cópia só faz INSERT, numa transação", () => {
    const corpo = copiaCompleta();
    expect(corpo.startsWith("BEGIN;")).toBe(true);
    expect(corpo.trimEnd().endsWith("COMMIT;")).toBe(true);
    expect(corpo).not.toMatch(/\b(DELETE|UPDATE\s+"|DROP|TRUNCATE|ALTER)\b/);
    expect(corpo).not.toMatch(/\$\d/);
  });

  const escopos: Escopo[] = [
    { tipo: "checklistDoTipo", empresaId: "e1", tipoEquipamentoId: "te1" },
    { tipo: "checklistDaAtividade", empresaId: "e1", atividadeId: "a1" },
    { tipo: "veiculoModelo", empresaId: "e1", templateId: "ct1" },
    { tipo: "veiculoPreenchido", empresaId: "e1", preenchidoId: "cp1" },
  ];
  it.each(escopos)("espelho de $tipo: todo comando filtra pela empresa e pelo id, com parâmetros", (e) => {
    const comandos = espelho(e);
    expect(comandos.length).toBeGreaterThan(0);
    for (const c of comandos) {
      expect(c.sql).toContain("$1");
      expect(c.sql).toContain("$2");
      expect(c.sql).not.toContain("e1");
      expect(c.params[0]).toBe("e1");
    }
  });
});
