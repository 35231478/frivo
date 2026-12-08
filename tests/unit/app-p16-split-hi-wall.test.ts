/**
 * P-16 (aprovada pelo Edione em 08/12): um tipo só para o split de parede, "Split Hi-Wall (parede)", o de fábrica
 * (chave AR_CONDICIONADO_SPLIT), no lugar de "Split" e "Split Hi-Wall".
 *  - a lista de fábrica (rótulos, checklist sugerido, backfill dos formulários) tem um tipo de split de parede só, com o
 *    mesmo nome;
 *  - a semente não cria mais o "Split" personalizado: cria o de fábrica, com a chave;
 *  - a importação e a leitura de etiqueta ("split", "hi-wall", "parede") caem no tipo de fábrica;
 *  - os dois SQL (aplicados à mão; nenhum roda sozinho): o de conferência só lê; o aplicar roda numa transação, por
 *    empresa, sem DELETE, e os dois reconhecem os mesmos nomes antigos.
 * O efeito do SQL no banco está em tests/unit/sql-split-hi-wall.test.ts (Postgres).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TIPOS_PADRAO, TIPOS_PADRAO_E1 } from "@/lib/checklist/padrao";
import { APELIDOS_TIPO_EQUIPAMENTO } from "@/lib/importacao/entidades";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";

const NOME = "Split Hi-Wall (parede)";
/** A mesma chave do SQL: minúsculas, sem espaço nem pontuação */
const chave = (nome: string) => nome.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const ehSplitDeParede = (nome: string) => /^(split|arcondsplit|arcondicionadosplit)/.test(chave(nome)) && !/piso|teto|cassete|multi/.test(chave(nome));

const ler = (arquivo: string) => readFileSync(arquivo, "utf8");
const semComentario = (sql: string) => sql.replace(/--.*$/gm, "");
const CONFERIR = ler("prisma/sql/2027-05-07_split_hi_wall_conferir.sql");
const APLICAR = ler("prisma/sql/2027-05-07_split_hi_wall_aplicar.sql");
const listaDeNomes = (sql: string) => {
  const m = semComentario(sql).match(/IN \(('split'[^)]*)\)/);
  return m ? m[1].split(",").map((s) => s.trim().replace(/'/g, "")) : [];
};

describe("a lista de fábrica tem um split de parede só", () => {
  it("os rótulos: só AR_CONDICIONADO_SPLIT é split de parede, com o nome da proposta", () => {
    const splits = Object.entries(LABELS_TIPO_EQUIPAMENTO).filter(([, nome]) => ehSplitDeParede(nome));
    expect(splits).toEqual([["AR_CONDICIONADO_SPLIT", NOME]]);
  });

  it("o checklist sugerido de fábrica: um tipo, o mesmo nome e a mesma chave", () => {
    for (const lista of [TIPOS_PADRAO, TIPOS_PADRAO_E1]) {
      const splits = lista.filter((t) => ehSplitDeParede(t.nome));
      expect(splits.map((t) => [t.chave, t.nome])).toEqual([["AR_CONDICIONADO_SPLIT", NOME]]);
    }
  });

  it("o backfill dos formulários por tipo usa o mesmo nome", () => {
    const pares = [...ler("prisma/seed-formularios-tipo.ts").matchAll(/\["([A-Z_]+)", "([^"]+)"\]/g)].map((m) => [m[1], m[2]]);
    expect(pares.filter(([, nome]) => ehSplitDeParede(nome))).toEqual([["AR_CONDICIONADO_SPLIT", NOME]]);
  });
});

describe("a semente", () => {
  const seed = ler("prisma/seed.ts");
  const bloco = seed.slice(seed.indexOf("// ======== TIPOS DE EQUIPAMENTO"), seed.indexOf("// ======== SERVIÇOS"));

  it("cria o split de parede de fábrica, com a chave AR_CONDICIONADO_SPLIT", () => {
    expect(bloco).toContain(`nome: "${NOME}", chaveEnum: "AR_CONDICIONADO_SPLIT"`);
  });

  it("não cria mais o \"Split\" personalizado (nem outro nome de split sem chave)", () => {
    const lista = bloco.match(/const tiposEquip = \[([\s\S]*?)\]/);
    expect(lista).not.toBeNull();
    const nomes = [...lista![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(nomes.length).toBeGreaterThan(0);
    expect(nomes.filter(ehSplitDeParede)).toEqual([]);
    expect(nomes).not.toContain("Split");
  });
});

describe("importação: os apelidos de split vão para o tipo de fábrica", () => {
  it.each(["split", "hi-wall", "split hi-wall", "parede", "split parede"])("%s", (apelido) => {
    const donos = Object.entries(APELIDOS_TIPO_EQUIPAMENTO).filter(([, lista]) => lista.includes(apelido)).map(([k]) => k);
    expect(donos).toEqual(["AR_CONDICIONADO_SPLIT"]);
  });
});

describe("os SQL da P-16 (aplicados à mão)", () => {
  it("o de conferência só lê", () => {
    expect(semComentario(CONFERIR)).not.toMatch(/\b(UPDATE|INSERT|DELETE|DROP|TRUNCATE|ALTER|CREATE)\b/i);
    expect(semComentario(CONFERIR).match(/\bSELECT\b/gi)?.length).toBeGreaterThan(2);
  });

  it("o aplicar: transação, uma empresa por vez, sem apagar nada", () => {
    // as tabelas temporárias do próprio script somem no COMMIT (ON COMMIT DROP); fora isso, nada é apagado
    const sql = semComentario(APLICAR).replace(/ON COMMIT DROP/g, "");
    expect(sql.match(/CREATE TEMP TABLE/g)?.length).toBe(3);
    expect(sql).toMatch(/^\s*BEGIN;/m);
    expect(sql).toMatch(/^\s*COMMIT;/m);
    expect(sql).toContain(":'empresa_id'");
    expect(sql).not.toMatch(/\b(DELETE|DROP|TRUNCATE)\b/i);
    expect(sql).toContain("equipamentos movidos:");
  });

  it("os dois reconhecem os mesmos nomes antigos, todos de split de parede, e não o nome de outro tipo", () => {
    const nomes = listaDeNomes(CONFERIR);
    expect(nomes).toEqual(listaDeNomes(APLICAR));
    expect(nomes).toEqual(expect.arrayContaining(["split", "splithiwall", chave(NOME), chave("Ar-cond. Split")]));
    for (const n of nomes) expect(ehSplitDeParede(n)).toBe(true);
    const outros = Object.entries(LABELS_TIPO_EQUIPAMENTO).filter(([k]) => k !== "AR_CONDICIONADO_SPLIT").map(([, nome]) => chave(nome));
    expect(nomes.filter((n) => outros.includes(n))).toEqual([]);
  });
});
