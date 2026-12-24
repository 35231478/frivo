/**
 * Auditoria de padrão Conta Azul, parte 2 (docs/financeiro/auditoria-padrao-ca.md): o que faltava nas telas do
 * financeiro, conferido com os prints do CA.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { CADASTROS } from "@/lib/cadastros/registro";

const ler = (f: string) => readFileSync(f, "utf8");

describe("auditoria padrão CA, parte 2", () => {
  it("Centros de custo: coluna Situação e Excluir (só sem uso), como no CA", () => {
    const def = CADASTROS["centros-custo"];
    expect(def.colunas.map((c) => c.label)).toEqual(["Código", "Nome", "Situação", "Usado em"]);
    // o Excluir fica no menu Ações da linha; no cadastro padrão, a lixeira sairia repetida
    expect(def.excluivel).toBeFalsy();
    expect(ler("components/cadastros/telas/centros-custo.tsx")).toContain("padraoCa");
    expect(ler("components/cadastros/cadastro-padrao.tsx")).toContain("excluirSemUso(entidade, item,");
    // a aba Todos não ganha uma segunda Situação
    expect(ler("components/cadastros/cadastro-padrao.tsx")).toMatch(/\(aba === "todos" \|\| contaAzul \|\| def\.situacaoSempre\) && !colunasDef\.some\(\(c\) => c\.label === "Situação"\)/);
    // o excluir conta todos os vínculos do centro antes de apagar
    const srv = ler("lib/cadastros/servidor.ts");
    for (const rel of ["contasPagar", "contasReceber", "rateiosPagar", "rateiosReceber", "recorrenciasPagar", "recorrenciasReceber", "contratos", "fornecedoresPadrao", "notasCompra", "conciliacaoAutomacoes"]) {
      expect(srv).toContain(`${rel}: true`);
    }
  });

  it("Contas financeiras: Configurar conciliação no topo, a mesma janela de dentro da conta", () => {
    const v = ler("components/financeiro/contas-financeiras-view.tsx");
    expect(v).toContain("data-configurar-conciliacao");
    expect(v).toMatch(/<ConfigurarConciliacao aberto=\{configurando\}/);
    expect(ler("components/financeiro/conciliacao/configurar-conciliacao.tsx")).toMatch(/export function ConfigurarConciliacao/);
    expect(ler("app/(dashboard)/financeiro/contas-financeiras/page.tsx")).toContain("preferenciasDaEmpresa(u.empresaId)");
  });

  it("Conta financeira: Análise por categorias ao lado de Ações da conta, já na conta e no mês", () => {
    const t = ler("components/financeiro/conta-financeira-topo.tsx");
    expect(t).toContain("data-analise-categorias");
    expect(t).toMatch(/\/financeiro\/fluxo-caixa\/categorias\?/);
    expect(t).toMatch(/q\.set\("contas", conta\.id\)/);
    // Linha 724: o item do menu tem o nome da janela que ele abre
    expect(t).toMatch(/id="ver-arquivados"[^\n]*>Ver lançamentos arquivados</);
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
