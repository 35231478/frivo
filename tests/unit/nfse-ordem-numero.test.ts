/**
 * O nº da NF na medição com várias notas autorizadas sai em ordem de número ("1, 2, 10"), e não na ordem em que o
 * banco devolveu as notas (o teste 'já passou da NF' do nfse-emissao-pg ora via "1, 2", ora "2, 1").
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ordemNumeroNf } from "@/lib/nfse/emissao-server";

describe("ordemNumeroNf", () => {
  it("numérica: 2 antes de 10; sem número (id) por último", () => {
    expect(["10", "2", "1"].sort(ordemNumeroNf)).toEqual(["1", "2", "10"]);
    expect(["cmnota000001", "3", "2"].sort(ordemNumeroNf)).toEqual(["2", "3", "cmnota000001"]);
  });
  it("a autorização ordena a lista antes de gravar em nfNumero", () => {
    expect(readFileSync("lib/nfse/emissao-server.ts", "utf8")).toMatch(/\.map\(\(n\) => n\.numero \?\? n\.id\)\.sort\(ordemNumeroNf\)\.join\(", "\)/);
  });
});
