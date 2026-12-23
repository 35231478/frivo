/** Data do orçamento: o arquivo que cria a coluna não muda dado; o preenchimento é à parte e só nas linhas vazias */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const fonte = (f: string) => readFileSync(path.resolve(__dirname, "../../prisma/sql", f), "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

it("criar a coluna e preencher são arquivos separados", () => {
  expect(fonte("2027-07-07_venda_data_natureza.sql")).not.toMatch(/\b(UPDATE "|DELETE FROM|DROP|RENAME|INSERT)\b/i);
  const preencher = fonte("2027-07-07_venda_data_natureza_preencher.sql");
  expect(preencher.match(/\bUPDATE\b/gi)).toHaveLength(1);
  expect(preencher).toMatch(/WHERE "data_orcamento" IS NULL/);
  expect(preencher).not.toMatch(/\b(DELETE|DROP|ALTER|RENAME|INSERT)\b/i);
});
