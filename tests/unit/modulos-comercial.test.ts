/**
 * Loja de Módulos — PR 6, as regras puras de Orçamentos e Contratos:
 *  - Orçamentos reivindica SÓ as ações da proposta: "Ver custo", "Alterar preço de tabela" e "Trocar vendedor"
 *    servem também à OS, à medição, ao estoque e ao contrato — nunca caem com o módulo;
 *  - o bloco Comercial do painel some só com os dois desligados;
 *  - o assistente (IA) não oferece ferramenta de módulo desligado (vale para todos os módulos).
 */
import { describe, expect, it } from "vitest";
import { moduloDaPermissao, permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { blocosPermitidos } from "@/lib/dashboard/blocos";
import { FERRAMENTAS, ferramentasDisponiveis } from "@/lib/ia/ferramentas";
import { permissoesTotais } from "@/lib/permissoes";

describe("os pares de RBAC caem no módulo certo", () => {
  it("as ações da proposta são de Orçamentos; as compartilhadas, de ninguém", () => {
    for (const a of ["visualizar", "criar", "editar", "aprovar", "excluir", "verSoProprios"]) expect(moduloDaPermissao("orcamentos", a), a).toBe("orcamentos");
    for (const a of ["verCusto", "alterarPrecoTabela", "trocarVendedor"]) expect(moduloDaPermissao("orcamentos", a), a).toBeNull();
    for (const a of ["visualizar", "criar", "editar", "excluir"]) expect(moduloDaPermissao("contratos", a), a).toBe("contratos");
  });

  it("com Orçamentos desligado, as compartilhadas continuam na matriz de Perfis (preço de tabela da OS, custo do estoque)", () => {
    const d = new Set(["orcamentos"]);
    expect(permissaoDeModuloDesligado(d, "orcamentos", "criar")).toBe(true);
    expect(permissaoDeModuloDesligado(d, "orcamentos", "alterarPrecoTabela")).toBe(false);
    expect(permissaoDeModuloDesligado(d, "orcamentos", "verCusto")).toBe(false);
    expect(permissaoDeModuloDesligado(d, "orcamentos", "trocarVendedor")).toBe(false);
  });
});

// 18/12 (Visão geral): o bloco Comercial saiu do painel; os contratos que vencem entram em "Vence nos próximos dias"
describe("painel: os contratos em Vence nos próximos dias", () => {
  const ids = (desligados: string[]) => blocosPermitidos("operacional", permissoesTotais(), "ADMIN", new Set(desligados)).map((b) => b.id);
  it("sem Orçamentos e Contratos, a seção fica pelas outras fontes", () => {
    expect(ids([])).toContain("vencimentos");
    expect(ids(["orcamentos", "contratos"])).toContain("vencimentos");
    expect(ids(["orcamentos", "contratos"])).not.toContain("comercial");
  });
});

describe("assistente (IA)", () => {
  const nomes = (desligados: string[]) =>
    ferramentasDisponiveis({ empresaId: "e1", usuarioId: "u1", permissoes: permissoesTotais(), role: "ADMIN", desligados: new Set(desligados) }).map((f) => f.nome);
  it("ferramenta de módulo desligado nem é oferecida; tudo ligado, a lista de sempre", () => {
    expect(nomes([])).toContain("status_contrato");
    expect(nomes(["contratos"])).not.toContain("status_contrato");
    // só saem as que pedem Contratos
    const sairam = nomes([]).filter((n) => !nomes(["contratos"]).includes(n));
    for (const n of sairam) expect(FERRAMENTAS.find((f) => f.nome === n)!.exige.some(([m]) => m === "contratos"), n).toBe(true);
  });
});
