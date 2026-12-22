/** O que sai por e-mail e nos avisos (docs/varredura/VARREDURA-SAIDAS.md). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lembreteDoEnviado, podeLembrar } from "@/lib/orcamentos/lembretes";

const cfg = { lembreteOrcNaoRespondido: true, lembreteOrcVencendo: true, lembreteOrcVencido: true, diasLembreteOrcamento: 3, diasLembreteOrcamentoVencendo: 3, maxLembretesOrcamento: 3, pararSeVisualizado: true };
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const tarde = new Date("2026-12-22T18:00:00Z"); // 15h em Brasília

describe("lembretes de orçamento", () => {
  it("no dia da validade o orçamento ainda vale, a qualquer hora", () => {
    const o = { validadeEm: dia("2026-12-22"), enviadoEm: dia("2026-12-10") };
    expect(lembreteDoEnviado(cfg, o, tarde)).toBe("vencendo");
    expect(lembreteDoEnviado(cfg, o, new Date("2026-12-23T02:30:00Z"))).toBe("vencendo"); // 23h30 do dia 22
    expect(lembreteDoEnviado(cfg, o, new Date("2026-12-23T13:00:00Z"))).toBe("vencido");
  });
  it("vencido com o aviso desligado não vira 'aguarda resposta'; sem validade, conta do envio", () => {
    expect(lembreteDoEnviado({ ...cfg, lembreteOrcVencido: false }, { validadeEm: dia("2026-12-01"), enviadoEm: dia("2026-11-01") }, tarde)).toBeNull();
    expect(lembreteDoEnviado(cfg, { validadeEm: null, enviadoEm: new Date("2026-12-19T18:00:00Z") }, tarde)).toBe("nao_respondido");
    expect(lembreteDoEnviado(cfg, { validadeEm: null, enviadoEm: new Date("2026-12-21T18:00:00Z") }, tarde)).toBeNull();
  });
  it("'parar se visualizou' não cala o aviso do aprovado sem OS", () => {
    const o = { totalLembretes: 0, lembretesAtivos: true, visualizadoEm: dia("2026-12-10"), lembreteEnviadoEm: null };
    expect(podeLembrar(cfg, o, tarde)).toBe(false);
    expect(podeLembrar(cfg, o, tarde, true)).toBe(true);
  });
  it("um por dia do calendário: a rotina que roda segundos mais cedo não pula o dia", () => {
    const o = { totalLembretes: 1, lembretesAtivos: true, visualizadoEm: null, lembreteEnviadoEm: new Date("2026-12-21T18:00:05Z") };
    expect(podeLembrar(cfg, o, tarde)).toBe(true);
    expect(podeLembrar(cfg, o, new Date("2026-12-21T22:00:00Z"))).toBe(false);
    expect(podeLembrar(cfg, { ...o, totalLembretes: 3 }, tarde)).toBe(false);
  });
});

describe("avisos internos", () => {
  it("o vencimento do veículo abre a ficha (a rota /veiculos/[id] sozinha não existe)", () => {
    expect(readFileSync("lib/dashboard/visao-geral-server.ts", "utf8")).not.toMatch(/`\/veiculos\/\$\{v\.id\}`/);
  });
});
