import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PASTA = join(process.cwd(), "docs/financeiro/conferencia");
type Linha = { confere?: string; faz?: unknown; fora?: string; decisao?: string; aberta?: string };
type TelaDoRobo = { id: string; nome: string; rota: string; linhas?: Record<string, Linha> };

const telas: TelaDoRobo[] = [];
for (const f of readdirSync(join(PASTA, "telas"))) telas.push(...((await import(/* @vite-ignore */ join(PASTA, "telas", f))) as { default: TelaDoRobo[] }).default);
const doRobo = telas.flatMap((t) => Object.entries(t.linhas ?? {}));

describe("robô da conferência contra o Conta Azul", () => {
  it("cada linha da tabela de diferenças tem uma conferência, e só uma", () => {
    const tabela = [...readFileSync(join(PASTA, "../diferencas-conta-azul.csv"), "utf8").matchAll(/^"?(\d+)"?;/gm)].map((m) => Number(m[1]));
    const conferidas = doRobo.map(([n]) => Number(n));
    expect(tabela.filter((n) => !conferidas.includes(n)), "linha da tabela sem conferência em telas/").toEqual([]);
    expect(conferidas.filter((n, i) => conferidas.indexOf(n) !== i), "linha conferida duas vezes").toEqual([]);
  });

  it("cada conferência diz o que confere, e a que não clica diz por quê", () => {
    const mudas = doRobo.filter(([, c]) => !c.confere || (typeof c.faz !== "function" && !c.fora && !c.decisao)).map(([n]) => n);
    expect(mudas).toEqual([]);
  });

  it("o resultado guardado traz todas as linhas, e nenhum retrato guarda um clique que não abriu", () => {
    const linhas = (arq: string) => [...readFileSync(join(PASTA, arq), "utf8").matchAll(/^"?(\d+)"?;/gm)].map((m) => Number(m[1])).sort((a, b) => a - b);
    expect(linhas("resultado.csv")).toEqual(linhas("../diferencas-conta-azul.csv"));
    expect(readdirSync(join(PASTA, "retratos")).filter((f) => readFileSync(join(PASTA, "retratos", f), "utf8").includes("não abriu"))).toEqual([]);
  });

  it("as telas têm nome próprio", () => {
    const ids = telas.map((t) => t.id);
    expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
  });
});
