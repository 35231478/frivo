/**
 * D-14 (aprovada pelo Edione, como no Conta Azul): a baixa não aceita data futura. A mesma regra e a mesma mensagem da
 * importação no Informar recebimento ou pagamento, na fatura, nas ações em lote das listas e do extrato.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { baixaFutura as daImportacao, msgBaixaFutura as msgDaImportacao } from "@/lib/importacao/receitas";
import { motivoPedidoInvalido } from "@/lib/financeiro/acoes-lote";
import { motivoPedidoExtratoInvalido } from "@/lib/financeiro/extrato-acoes";
import { chaveHojeBR } from "@/lib/fuso";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("D-14: baixa em data futura", () => {
  it("hoje e o passado passam; amanhã não; com ou sem a hora", () => {
    expect(baixaFutura("2026-12-22", "2026-12-22")).toBe(false);
    expect(baixaFutura("2026-12-21", "2026-12-22")).toBe(false);
    expect(baixaFutura("2026-12-23", "2026-12-22")).toBe(true);
    expect(baixaFutura("2026-12-23T00:00:00.000Z", "2026-12-22")).toBe(true);
    expect(baixaFutura(null, "2026-12-22")).toBe(false);
    expect(baixaFutura(chaveHojeBR(1))).toBe(true);
    expect(baixaFutura(chaveHojeBR())).toBe(false);
  });

  it("a importação usa a mesma regra e a mesma mensagem", () => {
    expect(daImportacao).toBe(baixaFutura);
    expect(msgDaImportacao).toBe(msgBaixaFutura);
    expect(msgBaixaFutura("Data do pagamento")).toBe("Data do pagamento: não pode ser uma data futura (o que ainda não foi pago fica sem esta data).");
  });

  it("lote das listas e do extrato: baixar ou quitar com data futura dá a mensagem; mudar o vencimento para o futuro pode", () => {
    const amanha = chaveHojeBR(1);
    expect(motivoPedidoInvalido("baixar", { data: amanha }, "pagar")).toBe(msgBaixaFutura("Data do pagamento"));
    expect(motivoPedidoInvalido("baixar", { data: amanha }, "receber")).toBe(msgBaixaFutura("Data do recebimento"));
    expect(motivoPedidoInvalido("baixar", { data: chaveHojeBR() }, "pagar")).toBeNull();
    expect(motivoPedidoInvalido("vencimento", { vencimento: { modo: "data", data: amanha } }, "pagar")).toBeNull();
    expect(motivoPedidoExtratoInvalido("quitar", { data: amanha })).toBe(msgBaixaFutura("Data da baixa"));
    expect(motivoPedidoExtratoInvalido("data", { data: amanha })).toBeNull();
  });

  it("telas: o Informar e o pagamento da fatura mostram o erro no campo e não deixam confirmar", () => {
    const painel = ler("components/financeiro/detalhe/painel-informar.tsx");
    expect(painel).toMatch(/const dataFutura = baixaFutura\(data\) \? msgBaixaFutura\(R\.data\) : null/);
    expect(painel).toMatch(/<FormField label=\{R\.data\} required error=\{dataFutura \?\? undefined\}>/);
    expect(painel).toMatch(/disabled=\{!!motivo \|\| !!dataFutura\}/);
    const fatura = ler("components/medicao/medicao-acoes.tsx");
    expect(fatura).toMatch(/error=\{baixaFutura\(dataPagamento\) \? msgBaixaFutura\("Data do recebimento"\) : undefined\}/);
    expect(fatura).toMatch(/disabled=\{baixaFutura\(dataPagamento\)\}/);
  });
});
