/**
 * Loja de Módulos — PR 8, as regras puras da NFS-e e do Custo de pessoal: o que cada um reivindica, as rotas, as
 * portas das ações em massa e dos dados de pagamento, e as telas que perguntam ao módulo (um jeito só).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { moduloCatalogo, moduloDaPermissao, moduloDaRotaModular } from "@/lib/modulos/catalogo";
import { podeAcao } from "@/lib/acoes-massa/acoes";
import { podeVerDadosPagamento } from "@/lib/reembolso/pagamento";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const ler = (arq: string) => readFileSync(path.resolve(__dirname, "../..", arq), "utf8");

describe("o que a NFS-e e o Custo de pessoal reivindicam", () => {
  it("cada um a sua permissão, com gate, dependendo do Financeiro", () => {
    expect(moduloDaPermissao("financeiro", "fiscal")).toBe("fiscal");
    expect(moduloDaPermissao("financeiro", "folha")).toBe("folha");
    for (const id of ["fiscal", "folha"]) {
      expect(moduloCatalogo(id)!.gateAtivo, id).toBe(true);
      expect(moduloCatalogo(id)!.dependeDe, id).toEqual(["financeiro"]);
    }
  });

  it("as rotas: o prefixo mais longo vence (a central de notas é da NFS-e, não do Financeiro)", () => {
    expect(moduloDaRotaModular("/financeiro/notas-fiscais")).toBe("fiscal");
    expect(moduloDaRotaModular("/financeiro/fiscal")).toBe("fiscal");
    expect(moduloDaRotaModular("/financeiro/custo-pessoal/encargos")).toBe("folha");
    expect(moduloDaRotaModular("/financeiro/contas-pagar")).toBe("financeiro");
    expect(moduloDaRotaModular("/financeiro/fornecedores")).toBeNull();
  });
});

describe("as portas com o módulo desligado (a tela diz o que o servidor faria)", () => {
  it("ações em massa: 'Aplicar dados fiscais' some com a NFS-e desligada (nem o admin); inativar serviço continua", () => {
    const desl = new Set(["fiscal"]);
    expect(podeAcao(permissoesTotais(), "ADMIN", "servicos", "aplicar-fiscal")).toBe(true);
    expect(podeAcao(permissoesTotais(), "ADMIN", "servicos", "aplicar-fiscal", desl)).toBe(false);
    expect(podeAcao(permissoesTotais(), "ADMIN", "servicos", "inativar", desl)).toBe(true);
  });

  it("dados de pagamento: cada porta só vale com o módulo dela ligado", () => {
    const folha = montarPermissoes({ financeiro: ["visualizar", "folha"] });
    const fluxo = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
    expect(podeVerDadosPagamento(folha, "OPERADOR")).toBe(true);
    expect(podeVerDadosPagamento(folha, "OPERADOR", new Set(["folha"]))).toBe(false);
    expect(podeVerDadosPagamento(fluxo, "OPERADOR", new Set(["folha"]))).toBe(true);
    expect(podeVerDadosPagamento(fluxo, "OPERADOR", new Set(["financeiro", "fiscal", "folha"]))).toBe(false);
  });
});

describe("as telas e o servidor perguntam ao módulo (um jeito só: useModulos / temModulo)", () => {
  it.each([
    ["components/os/os-detalhe.tsx", 'modulos.tem("fiscal")'],
    ["components/forms/contrato-form.tsx", 'useModulos().tem("fiscal")'],
    ["components/financeiro/detalhe/detalhe-conta-receber.tsx", 'useModulos().tem("fiscal")'],
    ["components/projetos/projeto-tela.tsx", 'useModulos().tem("folha")'],
    ["components/acoes-massa/barra.tsx", "podeAcao(permissoes, role, sel.entidade, a, desligados)"],
    ["lib/alertas/sino-server.ts", "e.fiscal && temFiscal ? avisosNfse(empresaId)"],
    ["app/api/fiscal/notas/route.ts", 'temModulo(empresaId, "fiscal")'],
    ["app/api/projetos/[id]/planilhas/[planilha]/apoio/route.ts", 'temModulo(empresaId, "folha")'],
    ["app/api/projetos/[id]/custo-real/recalcular/route.ts", 'exigirModuloNaApi(u.empresaId, "folha")'],
    ["app/(dashboard)/colaboradores/novo/page.tsx", 'temModulo(session!.user!.empresaId, "folha")'],
    ["app/(dashboard)/colaboradores/[id]/editar/page.tsx", 'empresaTemModulo(desligados, "folha")'],
    ["lib/folha/server.ts", 'if (!(await temModulo(empresaId, "folha"))) return;'],
  ])("%s", (arq, trecho) => {
    expect(ler(arq)).toContain(trecho);
  });

  it.each([
    ["app/(dashboard)/financeiro/notas-fiscais/page.tsx", "fiscal"],
    ["app/(dashboard)/financeiro/fiscal/page.tsx", "fiscal"],
    ["app/(dashboard)/financeiro/custo-pessoal/page.tsx", "folha"],
    ["app/(dashboard)/financeiro/custo-pessoal/encargos/page.tsx", "folha"],
    ["app/(dashboard)/financeiro/custo-pessoal/importar/page.tsx", "folha"],
    ["app/(dashboard)/financeiro/custo-pessoal/colaborador/[id]/page.tsx", "folha"],
  ])("página %s pede o módulo", (arq, mod) => {
    expect(ler(arq)).toContain(`exigirModuloNaPagina("${mod}")`);
  });

  it("a rotina do contrato usa if no servidor (espera a NF à mão), nunca recusa", () => {
    const src = ler("lib/faturamento/rotina-contratos-server.ts");
    expect(src).toContain('if (!(await temModulo(ct.empresaId, "fiscal"))) {');
    expect(src).toContain("O módulo NFS-e está desligado");
  });

  it("o aviso do PlugNotas e a reconciliação NÃO perguntam ao módulo: a nota que já está na prefeitura é fato externo", () => {
    for (const arq of ["lib/nfse/webhook-server.ts", "app/api/webhooks/plugnotas/route.ts", "app/api/fiscal/reconciliar/route.ts"]) {
      expect(ler(arq), arq).not.toMatch(/temModulo|exigirModulo|empresasComModulo/);
    }
  });
});
