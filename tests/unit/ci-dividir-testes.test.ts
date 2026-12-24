// Divisão dos testes entre os shards do CI pelo tempo (scripts/ci/dividir-testes.mjs): nenhum teste fica de fora,
// nenhum roda duas vezes, e os shards saem equilibrados.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { arquivosDeTeste, dividir, pesos, lerMedidas, CUSTO_FIXO_MS } from "../../scripts/ci/dividir-testes.mjs";
import { duracoesDoLog } from "../../scripts/ci/atualizar-duracoes.mjs";

describe("CI: shards divididos pelo tempo", () => {
  const arquivos = arquivosDeTeste();

  it("todo arquivo de teste cai em exatamente um shard (nenhum fica de fora, nenhum repete)", () => {
    for (const n of [1, 5, 6, 8]) {
      const shards = dividir(pesos(arquivos, lerMedidas()), n);
      const todos = shards.flatMap((s) => s.arquivos);
      expect(todos.length, `n=${n}`).toBe(arquivos.length);
      expect(new Set(todos).size).toBe(arquivos.length);
      expect([...todos].sort()).toEqual(arquivos);
    }
  });

  it("acha os mesmos arquivos que o include do vitest (tests/unit/**/*.test.ts), inclusive este", () => {
    expect(arquivos).toContain("tests/unit/ci-dividir-testes.test.ts");
    expect(arquivos.every((a) => /^tests\/unit\/.+\.test\.ts$/.test(a))).toBe(true);
  });

  it("equilibra pelo peso e é determinística", () => {
    const peso = new Map([["a", 9000], ["b", 5000], ["c", 4000], ["d", 3000], ["e", 3000], ["f", 2000]]);
    const s = dividir(peso, 2);
    // guloso (maior primeiro, no shard mais leve): a diferença entre shards não passa do menor arquivo
    const ps = s.map((x) => x.peso);
    expect(ps.reduce((a, b) => a + b)).toBe(26000);
    expect(Math.max(...ps) - Math.min(...ps)).toBeLessThanOrEqual(2000);
    expect(dividir(peso, 2)).toEqual(s);
  });

  it("com as medidas reais, os 8 shards do CI ficam a menos de 2% um do outro", () => {
    const ps = dividir(pesos(arquivos, lerMedidas()), 8).map((x) => x.peso);
    expect((Math.max(...ps) - Math.min(...ps)) / Math.max(...ps)).toBeLessThan(0.02);
  });

  it("o CI roda todos os shards em que a suíte é dividida (número trocado num lugar só deixaria teste de fora)", () => {
    const ci = readFileSync(".github/workflows/ci.yml", "utf8");
    const total = Number(ci.match(/dividir-testes\.mjs \$\{\{ matrix\.shard \}\} (\d+)/)![1]);
    const lista = ci.match(/shard: \[([\d, ]+)\]/)![1].split(",").map(Number);
    expect(lista).toEqual(Array.from({ length: total }, (_, i) => i + 1));
  });

  it("arquivo sem medida entra com a mediana, mais o custo fixo", () => {
    const p = pesos(["x", "y", "z", "novo"], { x: 1000, y: 2000, z: 3000 }, () => "");
    expect(p.get("novo")).toBe(2000 + CUSTO_FIXO_MS);
    expect(p.get("x")).toBe(1000 + CUSTO_FIXO_MS);
  });

  it("lê a duração de cada arquivo no log do vitest (com as cores do terminal)", () => {
    const log = "2026-12-22T08:58Z \x1b[32m✓\x1b[39m tests/unit/a-pg.test.ts \x1b[2m(12 tests)\x1b[22m\x1b[33m 3456\x1b[2mms\x1b[22m\x1b[39m\n ✓ tests/unit/b.test.ts (1 test) 12ms\n";
    expect(duracoesDoLog(log)).toEqual({ "tests/unit/a-pg.test.ts": 3456, "tests/unit/b.test.ts": 12 });
  });
});
