/** Quadros de situação largos em Produtos e a engrenagem antes da seta nos Relatórios (auditoria do Conta Azul, 704 e 705) */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(p, "utf8");

describe("quadros de situação e grupos de relatórios", () => {
  it("Produtos e Serviços usam a mesma faixa de quadros de Clientes", () => {
    const lista = ler("components/cadastros/cadastro-padrao.tsx");
    expect(lista).toContain("const abasDoAlto = contaAzul && !def.faixas ? (");
    expect(lista).toContain("<FaixaQuantidade");
    expect(ler("components/clientes/topo-lista-clientes.tsx")).toContain("FaixaQuantidade");
  });
  it("filtros, quadros, barra de seleção e tabela num painel só em todas as listas do financeiro e do comercial (linha 682)", () => {
    const telas = ["components/financeiro/contas-receber-view.tsx", "components/financeiro/contas-pagar-view.tsx", "components/financeiro/extrato-view.tsx", "components/financeiro/competencia-view.tsx",
      "components/fiscal/notas-central.tsx", "components/fiscal/nfe-central.tsx", "components/compras/lista-compras.tsx", "components/historico/historico-view.tsx",
      "components/estoque/contagem/lista-inventarios.tsx", "components/estoque/movimentacoes-manuais.tsx", "components/estoque/estoque-barra.tsx", "components/compras/topo-lista-notas.tsx", "components/orcamento/topo-lista-orcamentos.tsx", "components/financeiro/fluxo-diario-view.tsx", "components/contratos/contratos-lista-client.tsx",
      "components/clientes/topo-lista-clientes.tsx", "app/(dashboard)/financeiro/faturas/page.tsx"];
    for (const t of telas) expect(ler(t).split("<PainelDaLista>").length, t).toBe(2);
    expect(ler("components/cadastros/cadastro-padrao.tsx")).toContain("const Caixa = noPainel ? PainelDaLista : Fragment;");
    // Os menus da barra abrem por cima das linhas: o painel não corta o que passa da borda
    expect(ler("components/listagem/painel-lista.tsx")).not.toMatch(/className=\{cn\("[^"]*overflow-hidden/);
  });
  it("a seta fica na ponta direita de todos os grupos e a engrenagem vem antes dela", () => {
    const grupo = ler("components/financeiro/relatorios-view.tsx");
    expect(grupo).toMatch(/data-configurar-grupo=\{g\.id\}\s+className="absolute right-11 /);
    expect(grupo).toContain('configurar && "pr-10"');
  });
});
