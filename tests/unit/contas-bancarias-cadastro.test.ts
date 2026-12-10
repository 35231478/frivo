/**
 * Contas bancárias — a lista de bancos (Banco Central), a validação do cadastro e a tela (sem banco):
 *  - a lista tem códigos de 3 dígitos únicos, os dez mais usados no topo, nomes curtos dos principais;
 *  - o banco da conta: pelo código; conta antiga sem código mostra o que foi digitado;
 *  - o schema: código fora da lista é recusado; saldo com sinal e no formato brasileiro; data AAAA-MM-DD;
 *  - a gaveta e a tela: Excluir travado com movimento ou boleto; Emite boleto só para quem configura o banco;
 *    a cobrança nova vem com a conta padrão.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { BANCOS, BANCOS_PRINCIPAIS, bancoDaConta, bancoDoCodigo, rotuloBanco } from "@/lib/financeiro/bancos";
import { motivoExcluirNaTela } from "@/components/cadastros/editores/editor-conta-bancaria";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("Lista de bancos do Banco Central", () => {
  it("códigos de 3 dígitos, únicos; os dez principais no topo, na ordem; o resto por código", () => {
    expect(BANCOS.length).toBeGreaterThan(300);
    expect(BANCOS.every((b) => /^\d{3}$/.test(b.codigo) && b.nome.trim().length > 1)).toBe(true);
    expect(new Set(BANCOS.map((b) => b.codigo)).size).toBe(BANCOS.length);
    expect(BANCOS.slice(0, 10).map((b) => b.codigo)).toEqual([...BANCOS_PRINCIPAIS]);
    const resto = BANCOS.slice(10).map((b) => b.codigo);
    expect(resto).toEqual([...resto].sort());
    expect(BANCOS.slice(0, 10).map((b) => b.nome)).toEqual([
      "Banco Inter", "Itaú Unibanco", "Bradesco", "Santander", "Banco do Brasil", "Caixa Econômica Federal", "Sicoob", "Sicredi", "Nubank", "C6 Bank",
    ]);
  });

  it("o banco da conta: pelo código; sem código, o texto antigo; nada = vazio", () => {
    expect(rotuloBanco(bancoDoCodigo("077"))).toBe("077 · Banco Inter");
    expect(bancoDaConta({ codigoBanco: "341", banco: "Itau" })).toBe("341 · Itaú Unibanco");
    expect(bancoDaConta({ codigoBanco: null, banco: " Bradesco (237) " })).toBe("Bradesco (237)");
    expect(bancoDaConta({})).toBe("");
    expect(bancoDoCodigo("999")).toBeNull();
  });
});

describe("Cadastro de conta bancária — validação", async () => {
  const { CADASTROS } = await import("@/lib/cadastros/registro");
  const schema = CADASTROS["contas-bancarias"].schemaCriar;

  it("código fora da lista é recusado no campo; o da lista passa", () => {
    const r = schema.safeParse({ nome: "X", codigoBanco: "999" });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toMatch(/Escolha o banco na lista/);
    expect(schema.safeParse({ nome: "X", codigoBanco: "077" }).success).toBe(true);
  });

  it("saldo inicial: negativo, com milhar e vírgula; data AAAA-MM-DD", () => {
    const valor = (v: unknown) => { const r = schema.safeParse({ nome: "X", saldoInicial: v }); return r.success ? (r.data as any).saldoInicial : "erro"; };
    expect([valor("1.234,56"), valor("-250,10"), valor("1234.5"), valor(-3), valor(""), valor("abc")]).toEqual([1234.56, -250.1, 1234.5, -3, null, "erro"]);
    expect(schema.safeParse({ nome: "X", saldoInicialEm: "2026-11-01" }).success).toBe(true);
    expect(schema.safeParse({ nome: "X", saldoInicialEm: "01/11/2026" }).success).toBe(false);
  });
});

describe("Contas bancárias — gaveta e tela", () => {
  it("Excluir travado com movimento ou boleto ligado, com o motivo", () => {
    expect(motivoExcluirNaTela(null)).toBeNull();
    expect(motivoExcluirNaTela({ movimentos: 0, boleto: null })).toBeNull();
    expect(motivoExcluirNaTela({ movimentos: 3, boleto: null })).toMatch(/^Excluir bloqueado: há lançamentos nesta conta\. Inative/);
    expect(motivoExcluirNaTela({ movimentos: 0, boleto: { texto: "Ligada" } })).toMatch(/o boleto cai nesta conta\. Desligue “Emite boleto” antes/);
  });

  it("a gaveta: banco da lista com busca, Emite boleto só para quem configura o banco e só Inter; segredo nenhum", () => {
    const src = ler("components/cadastros/editores/editor-conta-bancaria.tsx");
    expect(src).toMatch(/<BuscaSelect value=\{f\.codigoBanco\}/);
    expect(src).toMatch(/const podeConfigurarBanco = pode\("configuracoes", "gerenciar"\)/);
    expect(src).toMatch(/disabled=\{ligando \|\| !podeConfigurarBanco/);
    // "Emite boleto" só aparece na conta já criada
    expect(src).toContain("{item && (\n          <div className=\"border border-surface-border rounded-lg px-3\" data-emite-boleto>");
    expect(src).toMatch(/\/api\/contas-bancarias\/\$\{item\.id\}\/boleto/);
    expect(src).not.toMatch(/clientSecret|chavePrivada|certificado/);
  });

  it("a tela: situação do boleto junto do nome, saldo e o total de todas as contas; a cobrança nova vem com a conta padrão", () => {
    const tela = ler("components/cadastros/telas/contas-bancarias.tsx");
    expect(tela).toMatch(/\{c\.boleto && <StatusPill tom=\{c\.boleto\.tom\} tamanho="sm" className="whitespace-normal" data-boleto>/);
    expect(tela).toMatch(/Saldo de todas as contas/);
    expect(ler("app/(dashboard)/financeiro/contas-receber/nova/page.tsx")).toMatch(/<FormLancamento tipo="receita" contaPadraoId=\{await contaPadraoDaEmpresa\(u\.empresaId\)\}/);
    // Nova receita: a conta de recebimento nasce com a padrão (e volta a ela no "Salvar e nova em branco")
    expect(ler("components/financeiro/lancamento/form-lancamento.tsx")).toMatch(/contaBancariaId: contaPadraoId \?\? ""/);
    expect(ler("components/financeiro/lancamento/form-lancamento.tsx")).toMatch(/useState<Form>\(\(\) => vazio\(contaPadraoId, categoriaInicial\)\)/);
  });
});
