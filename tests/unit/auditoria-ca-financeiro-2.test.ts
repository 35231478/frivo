/**
 * Auditoria de padrão Conta Azul, parte 2 (docs/financeiro/auditoria-padrao-ca.md): o que faltava nas telas do
 * financeiro, conferido com os prints do CA.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CADASTROS } from "@/lib/cadastros/registro";
import { EXCLUIR_SEM_USO } from "@/lib/cadastros/excluir-sem-uso";

const ler = (f: string) => readFileSync(f, "utf8");

describe("auditoria padrão CA, parte 2", () => {
  it("Centros de custo: coluna Situação e Excluir (só sem uso), como no CA", () => {
    const def = CADASTROS["centros-custo"];
    expect(def.colunas.map((c) => c.label)).toEqual(["Centro de custo", "Situação", "Contas a pagar"]);
    // o Excluir é o botão da tela (D-09, excluir-sem-uso.ts); com o do cadastro padrão, a linha teria duas lixeiras
    expect(EXCLUIR_SEM_USO.has("centros-custo")).toBe(true);
    expect(def.excluivel).toBeFalsy();
    // a aba Todos não ganha uma segunda Situação
    expect(ler("components/cadastros/cadastro-padrao.tsx")).toMatch(/aba === "todos" && !def\.colunas\.some\(\(c\) => c\.label === "Situação"\)/);
  });

  it("Contas financeiras: Configurar conciliação no topo, a mesma janela de dentro da conta", () => {
    const v = ler("components/financeiro/contas-financeiras-view.tsx");
    expect(v).toContain("data-configurar-conciliacao");
    expect(v).toMatch(/<ConfigurarConciliacao aberto=\{configurando\}/);
    expect(ler("components/financeiro/conciliacao/janelas.tsx")).toMatch(/export function ConfigurarConciliacao/);
    expect(ler("app/(dashboard)/financeiro/contas-financeiras/page.tsx")).toContain("preferenciasDaEmpresa(u.empresaId)");
  });

  it("Conta financeira: Análise por categorias ao lado de Ações da conta, já na conta e no mês", () => {
    const t = ler("components/financeiro/conta-financeira-topo.tsx");
    expect(t).toContain("data-analise-categorias");
    expect(t).toMatch(/\/financeiro\/fluxo-caixa\/categorias\?/);
    expect(t).toMatch(/q\.set\("contas", conta\.id\)/);
  });

  it("Painel: Relação de contas a receber/pagar acima de A receber e A pagar", () => {
    const p = ler("app/(dashboard)/financeiro/page.tsx");
    expect(p).toMatch(/href="\/financeiro\/relatorios\/relacao-contas" data-relacao-contas/);
  });

  it("Fluxo de caixa diário: o mês antes de Diário|Mensal, como no CA", () => {
    const f = ler("components/financeiro/fluxo-diario-view.tsx");
    expect(f.indexOf("<BarraPeriodo")).toBeLessThan(f.indexOf("<AlternarVisaoFluxo"));
  });

  it("Relatórios: sem o limite estreito de largura (o do financeiro, como no CA)", () => {
    expect(ler("components/financeiro/relatorios-view.tsx")).not.toMatch(/max-w-5xl/);
  });
});
