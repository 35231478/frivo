/**
 * Loja de Módulos — PR 7, as regras puras do Financeiro: o que o módulo reivindica, Fornecedores fora do gate,
 * o bloco do Painel, os passos da OS, as ações em massa de fornecedor e as telas que perguntam ao módulo.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { moduloCatalogo, moduloDaPermissao, moduloDaRotaModular, permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { BLOCOS } from "@/lib/dashboard/blocos";
import { centralDaOs } from "@/lib/os/central";
import { ENTIDADE } from "@/lib/acoes-massa/acoes";

const ler = (arq: string) => readFileSync(path.resolve(__dirname, "../..", arq), "utf8");

describe("o que o Financeiro reivindica", () => {
  it("as ações do dinheiro (antecipar reembolso inclusive); NFS-e e folha são os módulos deles", () => {
    for (const a of ["visualizar", "medicoes", "contasReceber", "fluxoCaixa", "perdas", "anteciparReembolso", "encargosBoleto"]) expect(moduloDaPermissao("financeiro", a), a).toBe("financeiro");
    expect(moduloDaPermissao("financeiro", "fiscal")).toBe("fiscal");
    expect(moduloDaPermissao("financeiro", "folha")).toBe("folha");
    expect(moduloCatalogo("financeiro")!.gateAtivo).toBe(true);
  });

  it("Fornecedores mora em /financeiro mas não é do módulo: não some do menu nem redireciona", () => {
    expect(moduloDaRotaModular("/financeiro/fornecedores")).toBeNull();
    expect(moduloDaRotaModular("/financeiro/fornecedores/abc")).toBeNull();
    for (const r of ["/financeiro", "/financeiro/contas-pagar", "/financeiro/medicoes/1", "/financeiro/contas-bancarias", "/financeiro/despesas-campo"]) expect(moduloDaRotaModular(r), r).toBe("financeiro");
    // um prefixo parecido não escapa
    expect(moduloDaRotaModular("/financeiro/fornecedores-x")).toBe("financeiro");
  });

  it("as seções de R$ do Painel são do módulo", () => {
    for (const id of ["receber-pagar", "saldo", "fluxo", "faturamento"]) expect(BLOCOS.find((b) => b.id === id)!.modulo, id).toBe("financeiro");
  });
});

describe("os passos da OS", () => {
  const os = (semFinanceiro: boolean) => centralDaOs({
    status: "CONCLUIDA", statusManual: true, previsaoConclusao: null, atividades: [], itensOrcamento: [], orcamentos: [],
    medicoes: [], contratoId: null, semFinanceiro,
  } as any);

  it("com o Financeiro desligado, 'Faturar a OS' não é passo a fazer", () => {
    expect(os(false).falta.map((p) => p.chave)).toContain("faturar");
    expect(os(true).falta.map((p) => p.chave)).not.toContain("faturar");
  });
});

describe("ações em massa de fornecedor", () => {
  it("as mesmas portas do cadastro: fluxo de caixa OU Configurações › Gerenciar", () => {
    expect(ENTIDADE.fornecedores.acoes.inativar!.permissao).toEqual([["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]]);
    expect(ENTIDADE.fornecedores.acoes.reativar!.permissao).toEqual([["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]]);
  });

  it("o módulo só barra quando TODA porta que a pessoa TEM é de módulo desligado (cadastro e ações em massa)", () => {
    for (const arq of ["lib/cadastros/rotas.ts", "app/api/acoes-massa/route.ts"]) {
      const src = ler(arq);
      expect(src, arq).toMatch(/const minhas = .*\.filter\(\(\[m, a\]\) => pode\(/);
      expect(src, arq).toContain("const barra = minhas.map(");
    }
    // só fluxo de caixa: barrado; com Configurações também: passa
    const desl = new Set(["financeiro"]);
    expect([["financeiro", "fluxoCaixa"]].every(([m, a]) => permissaoDeModuloDesligado(desl, m, a))).toBe(true);
    expect([["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]].every(([m, a]) => permissaoDeModuloDesligado(desl, m, a))).toBe(false);
  });
});

describe("as telas perguntam ao módulo (um jeito só: useModulos / temModulo)", () => {
  it.each([
    ["components/os/os-detalhe.tsx", 'modulos.tem("financeiro")'],
    ["components/os/os-financeiro.tsx", 'useModulos().tem("financeiro")'],
    ["components/os/os-relatorios.tsx", 'useModulos().tem("financeiro")'],
    ["components/compras/conciliacao-nota.tsx", 'useModulos().tem("financeiro")'],
    ["components/projetos/projeto-financeiro.tsx", 'useModulos().tem("financeiro")'],
    ["components/projetos/projeto-medicoes.tsx", 'useModulos().tem("financeiro")'],
    ["components/layout/header.tsx", "permissaoDeModuloDesligado(new Set(desligados)"],
    ["app/(dashboard)/estoque/notas/[id]/page.tsx", 'temModulo(u.empresaId, "financeiro")'],
    ["app/(dashboard)/clientes/[id]/page.tsx", 'temModulo(u.empresaId, "financeiro")'],
    ["app/(dashboard)/colaboradores/[id]/editar/page.tsx", "podeVerDadosPagamento(user.permissoes, user.role, desligados)"],
    ["app/(dashboard)/ordens/[id]/page.tsx", 'temModulo(empresaId, "financeiro")'],
  ])("%s", (arq, trecho) => {
    expect(ler(arq)).toContain(trecho);
  });

  it("as escritas entrelaçadas usam if no servidor, nunca recusa", () => {
    expect(ler("lib/compras/notas.ts")).toContain('const temFinanceiroAqui = await temModulo(empresaId, "financeiro")');
    expect(ler("app/api/publico/relatorios/[token]/aprovar/route.ts")).toContain('if (await temModulo(relatorio.empresaId, "financeiro"))');
    expect(ler("lib/desempenho/fechamento-server.ts")).toContain("if (total <= 0 || !temFinanceiro) continue;");
    expect(ler("lib/projetos/medicao-aprovacao-server.ts")).toContain("if (temFinanceiro) await faturarMedicao(");
    expect(ler("lib/financeiro-server.ts")).toContain('if (!(await temModulo(contrato.empresaId, "financeiro"))) return 0;');
  });
});
