/**
 * PMOC — o plano que nasce do contrato (regras puras, lib/pmoc-do-contrato) e a seção "Planos de manutenção" da proposta
 * convertida (components/pmoc/planos-da-proposta). O servidor e as rotas estão em pmoc-do-contrato-pg.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  diaDoRascunho, intervaloDaPeriodicidade, locaisSemPlano, nomeDoRascunho, resumoDosRascunhos, tipoOsDoRascunho, vigenciaDoRascunho,
} from "@/lib/pmoc-do-contrato";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

describe("a vigência do rascunho", () => {
  it("começa no início do contrato e vale um ano", () => {
    expect(vigenciaDoRascunho({ dataInicio: "2027-02-01", dataFim: null }, "2026-12-15")).toEqual({ dataInicio: "2027-02-01", dataExpiracao: "2028-01-31" });
  });
  it("o contrato que já começou: começa hoje", () => {
    expect(vigenciaDoRascunho({ dataInicio: "2025-03-10", dataFim: "2028-03-09" }, "2026-12-15")).toEqual({ dataInicio: "2026-12-15", dataExpiracao: "2027-12-14" });
  });
  it("o contrato que termina antes de um ano: o plano termina junto", () => {
    expect(vigenciaDoRascunho({ dataInicio: "2027-01-01", dataFim: "2027-06-30" }, "2026-12-15")).toEqual({ dataInicio: "2027-01-01", dataExpiracao: "2027-06-30" });
  });
  it("o contrato já terminado (ou que termina no dia do início): um ano, e a pessoa ajusta", () => {
    expect(vigenciaDoRascunho({ dataInicio: "2025-01-01", dataFim: "2026-01-01" }, "2026-12-15")).toEqual({ dataInicio: "2026-12-15", dataExpiracao: "2027-12-14" });
    expect(vigenciaDoRascunho({ dataInicio: "2027-01-01", dataFim: "2027-01-01" }, "2026-12-15").dataExpiracao).toBe("2027-12-31");
  });
});

describe("a frequência, o dia, o tipo de OS e o nome", () => {
  it("a periodicidade do contrato vira os meses do cronograma (semanal e quinzenal: mensal)", () => {
    expect(["SEMANAL", "QUINZENAL", "MENSAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL"].map((p) => intervaloDaPeriodicidade(p as any))).toEqual([1, 1, 1, 2, 3, 6, 12]);
    expect(intervaloDaPeriodicidade(null)).toBe(1);
  });
  it("o dia de execução: o informado (até 28) ou o do início", () => {
    expect(diaDoRascunho(10, "2027-02-01")).toBe(10);
    expect(diaDoRascunho(31, "2027-02-01")).toBe(28);
    expect(diaDoRascunho(null, "2027-02-17")).toBe(17);
    expect(diaDoRascunho(undefined, "2027-02-30")).toBe(28);
  });
  it("o tipo de OS: o da recorrência antiga ativo, senão o de PMOC, senão o de preventiva; nenhum = null", () => {
    const tipos = [
      { id: "a", nome: "Instalação", ativo: true }, { id: "b", nome: "Manutenção Preventiva", ativo: true },
      { id: "c", nome: "Visita PMOC", ativo: true }, { id: "d", nome: "Antigo", ativo: false },
    ];
    expect(tipoOsDoRascunho(tipos, "a")).toBe("a");
    expect(tipoOsDoRascunho(tipos, "d")).toBe("c"); // o antigo inativo não serve
    expect(tipoOsDoRascunho(tipos.filter((t) => t.id !== "c"))).toBe("b");
    expect(tipoOsDoRascunho([{ id: "x", nome: "Manutencao preventiva mensal", ativo: true }])).toBe("x"); // sem acento
    expect(tipoOsDoRascunho([{ id: "a", nome: "Instalação", ativo: true }])).toBeNull();
  });
  it("o nome: o ano do início e o local", () => {
    expect(nomeDoRascunho("Loja Centro", "2027-02-01")).toBe("PMOC 2027 — Loja Centro");
    expect(nomeDoRascunho("x".repeat(200), "2027-02-01")).toHaveLength(150);
  });
  it("os locais sem plano e a frase do resultado", () => {
    const locais = [{ unidadeId: "u1", nome: "A", plano: null }, { unidadeId: "u2", nome: "B", plano: { id: "p", nome: "P" } }];
    expect(locaisSemPlano(locais).map((l) => l.unidadeId)).toEqual(["u1"]);
    expect(resumoDosRascunhos({ criados: [{ id: "1", nome: "", local: "", equipamentos: 1, comCronograma: true }], jaTinham: [] })).toBe("1 plano de manutenção criado em rascunho. Confira e publique.");
    expect(resumoDosRascunhos({ criados: [1, 2].map((i) => ({ id: String(i), nome: "", local: "", equipamentos: 1, comCronograma: true })), jaTinham: [] })).toMatch(/^2 planos de manutenção criados/);
    expect(resumoDosRascunhos({ criados: [], jaTinham: [{ id: "p", nome: "P", local: "B" }] })).toBe("Todos os locais do contrato já têm plano de manutenção.");
  });
});

describe("a seção Planos de manutenção da proposta convertida", () => {
  const render = async (props: any) => {
    const { PlanosDaProposta } = await import("@/components/pmoc/planos-da-proposta");
    return renderToStaticMarkup(createElement(PlanosDaProposta, props));
  };
  const locais = [
    { unidadeId: "u1", nome: "Sede", plano: { id: "p1", nome: "PMOC 2027 — Sede" } },
    { unidadeId: "u2", nome: "Anexo", plano: null },
    { unidadeId: "u3", nome: "Depósito", plano: null },
  ];

  it("oferece criar os que faltam, e o que já tem plano aparece com o link", async () => {
    const html = await render({ contratoId: "k1", locais, podeCriar: true });
    expect(html).toContain("2 locais ainda não têm plano.");
    expect(html).toMatch(/data-criar-planos[^>]*>[\s\S]*?Criar 2 planos em rascunho/);
    expect(html).toContain('href="/pmoc/p1"');
    expect(html).toContain("PMOC 2027"); // o local fica na primeira linha, sem repetir no nome do plano
    expect(html).not.toContain("PMOC 2027 — Sede");
  });
  it("um local só: a frase e o botão no singular", async () => {
    const html = await render({ contratoId: "k1", locais: [locais[1]], podeCriar: true });
    expect(html).toContain("O local Anexo ainda não tem plano.");
    expect(html).toContain("Criar o plano em rascunho");
  });
  it("todos com plano: sem o botão", async () => {
    const html = await render({ contratoId: "k1", locais: [locais[0]], podeCriar: true });
    expect(html).not.toContain("data-criar-planos");
    expect(html).toContain('href="/pmoc/p1"');
  });
  it("sem PMOC › Criar: só a lista; sem plano nenhum, nada", async () => {
    expect(await render({ contratoId: "k1", locais, podeCriar: false })).not.toContain("data-criar-planos");
    expect(await render({ contratoId: "k1", locais: locais.slice(1), podeCriar: false })).toBe("");
  });
});
