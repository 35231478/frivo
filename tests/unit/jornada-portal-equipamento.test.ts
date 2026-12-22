/**
 * Jornada do cliente (QA, 20/12, 18 equipamentos sem nome cadastrado numa escola): no iPhone, a lista do portal
 * cortava o nome na capacidade ("Split Hi-Wall (parede) Gree — 9....", todos iguais) e repetia o tipo na linha de
 * baixo; o cartão "precisam de atenção" chamava o equipamento de "Gree G-Top" e cortava a linha antes da sala.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ler = (p: string) => readFileSync(p, "utf8");

describe("Jornada 20/12: equipamentos no portal", () => {
  it("lista no celular: o nome quebra em até 2 linhas, o local não corta e o tipo não se repete", () => {
    const c = ler("components/portal/equipamentos-portal.tsx");
    expect(c).toContain('className="text-sm font-medium text-ink line-clamp-2 break-words" data-nome-equipamento');
    expect(c).toContain('className="text-xs break-words" data-local-tipo-cartao');
    expect(c).toContain(": e.tipo && !e.nome.startsWith(e.tipo) && ");
  });

  it("cartão de atenção: o nome e o local quebram (sem truncate)", () => {
    const c = ler("components/portal/atencao-portal.tsx");
    expect(c).toContain('break-words" data-atencao-nome');
    expect(c).toContain('break-words" data-atencao-local');
    expect(c).not.toContain("truncate");
  });
});
