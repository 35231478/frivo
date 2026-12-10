import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  dadosDoTipo, errosDoSaldo, errosDosDados, OUTROS_TIPOS, podeSerPadrao, resumoDosDados, rotuloNome, rotuloTipoConta, TIPOS_PRINCIPAIS,
} from "@/lib/financeiro/contas-financeiras";

/** F9 (docs/fluxo-extrato/proposta.md, Parte 6): Contas financeiras, regras puras do cadastro em passos */
const ler = (f: string) => readFileSync(f, "utf8");
const corrente = { tipo: "CORRENTE", nome: "Inter PJ", codigoBanco: "077", agencia: "0001", conta: "12345-6", modalidade: "PJ" };
const cartao = {
  tipo: "CARTAO_CREDITO", nome: "Cartão Inter", cartaoFinal: "4321", cartaoBandeira: "Mastercard", cartaoEmissor: "Banco Inter",
  cartaoContaPagamentoId: "inter", cartaoDiaFechamento: 3, cartaoDiaVencimento: "10",
};

describe("F9: o tipo de conta", () => {
  it("os três principais e as outras opções, na ordem do Conta Azul", () => {
    expect([...TIPOS_PRINCIPAIS].map(rotuloTipoConta)).toEqual(["Conta corrente", "Conta Caixinha", "Cartão de crédito"]);
    expect([...OUTROS_TIPOS].map(rotuloTipoConta)).toEqual(["Investimento", "Conta poupança", "Conta recebimento", "Aplicação automática", "Outras contas"]);
    expect(rotuloTipoConta(null)).toBe("");
    expect(rotuloTipoConta("QUALQUER")).toBe("");
  });
  it("o nome tem o rótulo de cada tipo", () => {
    expect([rotuloNome("CORRENTE"), rotuloNome("CAIXINHA"), rotuloNome("CARTAO_CREDITO"), rotuloNome("POUPANCA")])
      .toEqual(["Nome da conta", "Nome da conta caixinha", "Nome do cartão", "Nome da conta"]);
  });
  it("o cartão não é conta padrão", () => {
    expect(podeSerPadrao("CARTAO_CREDITO")).toBe(false);
    expect(podeSerPadrao("CORRENTE")).toBe(true);
    expect(podeSerPadrao(null)).toBe(true);
  });
});

describe("F9: os dados de cada tipo (passo 2)", () => {
  it("sem tipo, pede o tipo", () => {
    expect(errosDosDados({ nome: "X" })).toEqual({ tipo: "Escolha o tipo de conta." });
  });
  it("conta corrente: banco, agência sem dígito, conta com dígito, nome e modalidade", () => {
    expect(errosDosDados(corrente)).toEqual({});
    expect(Object.keys(errosDosDados({ tipo: "CORRENTE" }))).toEqual(["nome", "codigoBanco", "agencia", "conta", "modalidade"]);
    expect(errosDosDados({ ...corrente, agencia: "0001-9" }).agencia).toBe("Só os números da agência, sem o dígito.");
  });
  it("caixinha e os outros tipos: só o nome (o banco é opcional)", () => {
    expect(errosDosDados({ tipo: "CAIXINHA" })).toEqual({ nome: "Informe o nome da conta caixinha." });
    expect(errosDosDados({ tipo: "CAIXINHA", nome: "Dinheiro" })).toEqual({});
    expect(errosDosDados({ tipo: "INVESTIMENTO", nome: "CDB" })).toEqual({});
  });
  it("cartão de crédito: final com 4 números, bandeira, emissor, conta de pagamento e os dias de 1 a 31", () => {
    expect(errosDosDados(cartao)).toEqual({});
    expect(Object.keys(errosDosDados({ tipo: "CARTAO_CREDITO", nome: "C" })))
      .toEqual(["cartaoFinal", "cartaoBandeira", "cartaoEmissor", "cartaoContaPagamentoId", "cartaoDiaFechamento", "cartaoDiaVencimento"]);
    expect(errosDosDados({ ...cartao, cartaoFinal: "123", cartaoDiaVencimento: 32 })).toEqual({
      cartaoFinal: "Informe os últimos 4 números do cartão.", cartaoDiaVencimento: "Informe o dia do vencimento (1 a 31).",
    });
  });
  it("o que não é do tipo vai vazio; os dias do cartão viram número", () => {
    expect(dadosDoTipo({ ...corrente, cartaoFinal: "1111" })).toMatchObject({ codigoBanco: "077", cartaoFinal: null });
    expect(dadosDoTipo({ ...cartao, codigoBanco: "077", agencia: "1" })).toMatchObject({ codigoBanco: null, agencia: null, cartaoDiaVencimento: 10, cartaoDiaFechamento: 3 });
    expect(dadosDoTipo({ tipo: "CAIXINHA", nome: "Dinheiro", codigoBanco: "077", modalidade: "PJ" })).toMatchObject({ codigoBanco: null, modalidade: null });
    expect(dadosDoTipo({ tipo: "POUPANCA", nome: "P", codigoBanco: "341", agencia: "1" })).toMatchObject({ codigoBanco: "341", agencia: null });
  });
  it("o resumo do passo feito", () => {
    const banco = (c: string | null | undefined) => (c === "077" ? "Banco Inter" : "");
    expect(resumoDosDados(corrente, banco)).toBe("Inter PJ · Banco Inter · 0001 / 12345-6");
    expect(resumoDosDados(cartao, banco)).toBe("Cartão Inter · Mastercard · final 4321");
    expect(resumoDosDados({ tipo: "CAIXINHA", nome: "Dinheiro" }, banco)).toBe("Dinheiro");
  });
});

describe("F9: o saldo (passo 3)", () => {
  it("o início dos lançamentos até hoje e o saldo final do dia anterior (pode ser negativo ou zero)", () => {
    expect(errosDoSaldo({ saldoInicialEm: "2026-12-01", saldoInicial: "1.234,56" }, "2026-12-10")).toEqual({});
    expect(errosDoSaldo({ saldoInicialEm: "2026-12-01", saldoInicial: -50 }, "2026-12-10")).toEqual({});
    expect(errosDoSaldo({ saldoInicialEm: "2026-12-01", saldoInicial: "0" }, "2026-12-10")).toEqual({});
    expect(errosDoSaldo({ saldoInicialEm: "2026-12-11", saldoInicial: "1" }, "2026-12-10")).toEqual({ saldoInicialEm: "A data vai até hoje." });
    expect(errosDoSaldo({}, "2026-12-10")).toEqual({
      saldoInicialEm: "Informe o início dos lançamentos no Frivo.", saldoInicial: "Informe o saldo final da conta no dia anterior.",
    });
  });
});

describe("F9: onde fica", () => {
  it("o menu e o endereço novos; o antigo leva ao novo", () => {
    expect(ler("components/layout/sidebar.tsx")).toContain('{ href: "/financeiro/contas-financeiras", icone: Landmark, label: "Contas financeiras", modulo: "financeiro" }');
    expect(ler("app/(dashboard)/financeiro/contas-bancarias/page.tsx")).toContain('redirect("/financeiro/contas-financeiras")');
    expect(ler("lib/cadastros/registro.ts")).toContain('singular: "conta financeira", plural: "contas financeiras"');
  });
  it("o detalhe pede o Fluxo de caixa, busca só da empresa e trava o extrato na conta", () => {
    const d = ler("app/(dashboard)/financeiro/contas-financeiras/[id]/page.tsx");
    expect(d).toContain('"financeiro", "fluxoCaixa"');
    expect(d).toContain("prisma.contaBancaria.findFirst({ where: { id, empresaId } })");
    expect(d).toContain("const sp = { ...sp0, contas: conta.id };");
    expect(d).toContain("<ExtratoView\n        contaFixa");
  });
  it("o SQL é só aditivo", () => {
    const sql = ler("prisma/sql/2027-05-20_contas_financeiras_tipo.sql");
    // Nenhum comando que apaga, muda ou preenche (o ON DELETE/ON UPDATE da chave estrangeira não é comando)
    expect(sql).not.toMatch(/^\s*(DROP|UPDATE|DELETE|TRUNCATE|INSERT)\b/im);
    expect(sql).not.toMatch(/\b(RENAME|DROP COLUMN|ALTER COLUMN)\b/i);
    expect(sql.match(/^ALTER TABLE "contas_bancarias" ADD COLUMN IF NOT EXISTS/gm)).toHaveLength(8);
  });
});
