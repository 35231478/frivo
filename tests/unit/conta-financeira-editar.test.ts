/**
 * Contas financeiras, paridade com o Conta Azul (docs/financeiro/paridade-demais-telas.md, Parte 3):
 *  - "Editar saldo da conta": o saldo de hoje informado vira um acerto no saldo inicial, sem lançamento inventado;
 *  - o "Editar" da lista abre a página da conta (cartões Informações da conta e Saldo inicial, Ações, Voltar);
 *  - "N pendências" leva à conciliação da conta; Excluir oferece Inativar quando a conta tem movimento;
 *  - a página só mostra conta da empresa de quem chama e pede a mesma permissão da lista.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { saldoInicialParaAcertar } from "@/lib/financeiro/contas-financeiras";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("Editar saldo da conta: acerta o saldo inicial pela diferença", () => {
  it("o saldo de hoje informado menos o do Frivo entra no saldo inicial", () => {
    // saldo inicial 1.000, movimentos -250 → Frivo diz 750; o banco diz 800 → saldo inicial passa a 1.050
    expect(saldoInicialParaAcertar({ saldoInicial: 1000, saldoInicialEm: "2026-08-31", saldo: 750 }, 800)).toBe(1050);
    // banco abaixo do Frivo: o saldo inicial desce, pode ficar negativo
    expect(saldoInicialParaAcertar({ saldoInicial: 0, saldoInicialEm: "2026-08-31", saldo: 300 }, 0)).toBe(-300);
  });

  it("igual ao do Frivo não muda nada; centavos sem erro de arredondamento", () => {
    expect(saldoInicialParaAcertar({ saldoInicial: 10000, saldoInicialEm: "2026-08-31", saldo: 9876.54 }, 9876.54)).toBe(10000);
    expect(saldoInicialParaAcertar({ saldoInicial: 0.1, saldoInicialEm: "2026-08-31", saldo: 0.3 }, 0.2)).toBe(0);
  });

  it("sem data do saldo inicial não há o que acertar (a tela pede para informar o saldo inicial)", () => {
    expect(saldoInicialParaAcertar({ saldoInicial: null, saldoInicialEm: null, saldo: 0 }, 500)).toBeNull();
    expect(saldoInicialParaAcertar({ saldoInicial: 0, saldoInicialEm: "2026-08-31", saldo: 0 }, Number.NaN)).toBeNull();
  });
});

describe("A página da conta (Editar da lista)", () => {
  const pg = ler("app/(dashboard)/financeiro/contas-financeiras/[id]/editar/page.tsx");
  const v = ler("components/financeiro/conta-financeira-editar.tsx");
  const lista = ler("components/financeiro/contas-financeiras-view.tsx");

  it("só a conta da empresa de quem chama, com a permissão da lista", () => {
    expect(pg).toMatch(/exigirModuloNaPagina\("financeiro"\)/);
    expect(pg).toMatch(/!p\("financeiro", "fluxoCaixa"\) && !p\("configuracoes", "gerenciar"\)\) redirect\("\/sem-permissao"\)/);
    expect(pg).toMatch(/contasFinanceirasDaEmpresa\(u\.empresaId, agora\)/);
    expect(pg).toMatch(/if \(!conta\) notFound\(\)/);
  });

  it("os cartões e os botões do Conta Azul, cada um com ação", () => {
    for (const t of ["Informações da conta", "Saldo inicial", "Editar informações", "Editar saldo inicial", "Editar saldo da conta", "Excluir conta", "Reativar conta", "Voltar"]) {
      expect(v).toContain(t);
    }
    expect(v).toMatch(/data-editar-cartao=\{dados\}/);
    expect(v).toMatch(/dados="informacoes"/);
    expect(v).toMatch(/dados="saldo"/);
    expect(v).toMatch(/foco=\{editando === "saldo" \? "saldo" : undefined\}/);
    expect(v).toMatch(/<AcertarSaldo /);
    expect(v).toMatch(/excluirContaFinanceira\(/);
    expect(v).toMatch(/mudarAtivoConta\(/);
  });

  it("na lista, a linha abre a conta (sem o Fluxo de caixa, esta página), o lápis edita na gaveta e N pendências leva à conciliação", () => {
    expect(lista).toMatch(/\/financeiro\/contas-financeiras\/\$\{encodeURIComponent\(c\.id\)\}\/editar|\/financeiro\/contas-financeiras\/\$\{c\.id\}\/editar/);
    expect(lista).toMatch(/aoAbrir: !hrefDetalhe\(c\) && podeEditar \? \(\) => router\.push\(hrefPagina\(c\)\) : undefined/);
    expect(lista).toMatch(/onClick=\{\(\) => setEditando\(c\)\} data-editar-conta/);
    expect(lista).toMatch(/data-abrir-pendencias/);
    expect(lista).toMatch(/aba=pendentes/);
  });

  it("Excluir com lançamentos abre a janela que pede a outra conta; Inativar e Reativar usam o cadastro padronizado", () => {
    const ex = ler("components/financeiro/excluir-conta-financeira.ts");
    expect(ex).toMatch(/method: "DELETE"/);
    expect(ex).toMatch(/if \(!situacao\.semUso\)[\s\S]*EVENTO_ENCERRAR_CONTA/);
    expect(ex).toMatch(/\/api\/cadastros\/contas-bancarias\//);
  });

  it("a rota nova está entre as páginas do painel", () => {
    expect(ler("lib/navegacao/paginas-painel.ts")).toContain('"/financeiro/contas-financeiras/[id]/editar"');
  });
});
