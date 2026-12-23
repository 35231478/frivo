/**
 * Vocabulário único (aprovado pelo Edione em 07/12): Início (o painel do operacional; não Dashboard), Agenda (não Calendário), Obra (não Projeto),
 * Local (não Endereço/Unidade para o local de atendimento), Fluido refrigerante (não Gás). Aqui, o que é comum a todas as
 * telas: menu lateral, navegação do celular, trilha do cabeçalho, catálogo de módulos, perfis de acesso, tela inicial e
 * numeração. As telas de cada área seguem o mesmo vocabulário (registro em docs/vocabulario.md).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MODULOS_CATALOGO } from "@/lib/modulos/catalogo";
import { MODULOS, SECOES } from "@/lib/permissoes";
import { NUMERACOES } from "@/lib/numeracao";

const fonte = (p: string) => readFileSync(p, "utf8");
const ANTIGOS = /\b(Dashboard|Calendário|Projetos?|Gás)\b/;

describe("vocabulário único nos lugares comuns", () => {
  it("menu lateral e navegação do celular: Início, Agenda, Obras", () => {
    const menu = fonte("components/layout/sidebar.tsx") + fonte("components/layout/mobile-bottom-nav.tsx");
    const rotulos = [...menu.matchAll(/label: "([^"]+)"/g)].map((m) => m[1]);
    expect(rotulos).toEqual(expect.arrayContaining(["Início", "Agenda", "Obras"]));
    expect(rotulos.filter((r) => ANTIGOS.test(r))).toEqual([]);
  });

  it("trilha do cabeçalho: /dashboard, /calendario e /projetos com os nomes novos", () => {
    const h = fonte("components/layout/header.tsx");
    expect(h).toContain('dashboard: "Início"');
    expect(h).toContain('calendario: "Agenda"');
    expect(h).toContain('projetos: "Obras"');
  });

  it("catálogo de módulos, perfis de acesso e numeração", () => {
    const nomes = [
      ...MODULOS_CATALOGO.map((m) => m.nome),
      ...SECOES.flatMap((s) => s.modulos.map((m) => m.label)),
      ...MODULOS.map((m) => m.label),
      ...Object.values(NUMERACOES).map((t) => t.rotulo),
    ];
    expect(nomes.filter((n) => ANTIGOS.test(n))).toEqual([]);
    expect(nomes).toEqual(expect.arrayContaining(["Início", "Agenda", "Obras", "Obra"]));
  });

  it("tela inicial: Agenda e Início", () => {
    const t = fonte("lib/inicio/tela-inicial.ts");
    expect(t).toContain('rotulo: "Agenda"');
    expect(t).toContain('rotulo: "Início"');
    expect(t).not.toMatch(/rotulo: "(Calendário|Dashboard)"/);
  });
});
