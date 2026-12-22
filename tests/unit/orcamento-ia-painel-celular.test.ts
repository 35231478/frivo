/**
 * "Elaborar com a IA" no celular (390): nada por cima do fim do painel.
 *  - o "N" flutuante do Next (só do `next dev`) fica desligado: tapava o texto e as linhas do painel nos prints;
 *  - o painel reserva embaixo a área da barra do iPhone (--area-segura-baixo), para a última linha e o botão
 *    "Levar ao orçamento" não ficarem embaixo dela.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("painel Elaborar com a IA no celular", () => {
  it("o indicador flutuante do Next está desligado", () => {
    expect(ler("next.config.ts")).toMatch(/^\s*devIndicators: false,/m);
  });

  it("o corpo do painel reserva a área segura de baixo", () => {
    const corpo = /<section className="([^"]+)" data-painel-ia-corpo>/.exec(ler("components/orcamento/elaborar-com-ia.tsx"));
    expect(corpo).toBeTruthy();
    expect(corpo![1]).toContain("pb-[var(--area-segura-baixo)]");
    expect(corpo![1]).toContain("h-full");
  });
});
