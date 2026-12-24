// Divisão dos testes entre os shards do CI pelo tempo (scripts/ci/dividir-testes.mjs): nenhum teste fica de fora,
// nenhum roda duas vezes, e os shards saem equilibrados.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { arquivosDeTeste, dividir, pesos, lerMedidas, CUSTO_FIXO_MS } from "../../scripts/ci/dividir-testes.mjs";
import { duracoesDoLog, semAMaquina } from "../../scripts/ci/atualizar-duracoes.mjs";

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
    const p = pesos(["x", "y", "z", "novo"], { x: 1000, y: 2000, z: 3000 });
    expect(p.get("novo")).toBe(2000 + CUSTO_FIXO_MS);
    expect(p.get("x")).toBe(1000 + CUSTO_FIXO_MS);
  });

  it("a máquina lenta não deixa o arquivo mais pesado: o tempo sai sem a velocidade de cada job", () => {
    // 120 arquivos de 2 a 40 s, em três rodadas de quatro shards com divisões diferentes; uma máquina leva o dobro
    const real = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`f${i}`, 2000 + ((i * 37) % 39) * 1000]));
    const nomes = Object.keys(real);
    const shard = (rodada: number, k: number) => nomes.filter((_, i) => Math.floor(i / 4 ** rodada) % 4 === k);
    const lentidao = (rodada: number, k: number) => (rodada === 1 && k === 2 ? 2 : 1);
    const jobs = [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((k) => Object.fromEntries(shard(r, k).map((x) => [x, real[x] * lentidao(r, k)]))));
    const { tempo, fator } = semAMaquina(jobs);
    expect(fator[6] / fator[0]).toBeCloseTo(2, 1);
    const escala = tempo.f0 / real.f0;
    for (const x of nomes) expect(tempo[x] / real[x] / escala, x).toBeCloseTo(1, 1);
  });

  it("nenhum arquivo passa do tempo de um shard inteiro, e o limite do job cobre a máquina lenta (30 min)", () => {
    const peso = pesos(arquivos, lerMedidas());
    const total = [...peso.values()].reduce((a, b) => a + b, 0);
    expect(Math.max(...peso.values())).toBeLessThan(total / 8);
    const job = readFileSync(".github/workflows/ci.yml", "utf8").match(/\n  testes:\n[\s\S]*?timeout-minutes: (\d+)/)!;
    expect(Number(job[1])).toBe(30);
  });

  it("lê a duração de cada arquivo no log do vitest (com as cores do terminal)", () => {
    const log = "2026-12-22T08:58Z \x1b[32m✓\x1b[39m tests/unit/a-pg.test.ts \x1b[2m(12 tests)\x1b[22m\x1b[33m 3456\x1b[2mms\x1b[22m\x1b[39m\n ✓ tests/unit/b.test.ts (1 test) 12ms\n";
    expect(duracoesDoLog(log)).toEqual({ "tests/unit/a-pg.test.ts": 3456, "tests/unit/b.test.ts": 12 });
  });
});
