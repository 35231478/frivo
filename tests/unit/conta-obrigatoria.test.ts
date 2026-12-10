/**
 * Pergunta 7 (Edione, 10/12): conta bancária obrigatória ao informar pagamento e recebimento, na linha e no lote.
 *  - a regra é pura e comum aos dois lados (lib/financeiro/conta-obrigatoria): cada lado liga a sua chave;
 *  - o pagar liga agora; o receber liga na sessão de Contas a receber, com o mesmo campo comum;
 *  - no lote com "A de cada conta", a conta sem conta de pagamento fica de fora, com o motivo.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONTA_OBRIGATORIA, ROTULO_CONTA, SEM_CONTA, SEM_CONTA_NO_LOTE, motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { motivoLotePagar, resumoPagar } from "@/lib/financeiro/acoes-lote";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const cp = (o: Record<string, unknown> = {}) => ({ id: "x", numero: "CP-1", status: "PENDENTE", valorPago: 0, saldoRestante: 100, ...o });

describe("pergunta 7: a regra", () => {
  it("pagar: sem conta (vazia, só espaço ou nula) não informa o pagamento; com conta, pode", () => {
    expect(CONTA_OBRIGATORIA.pagar).toBe(true);
    for (const sem of [null, undefined, "", "  "]) expect(motivoSemConta("pagar", sem)).toBe("Informe a conta de pagamento.");
    expect(motivoSemConta("pagar", "cb1")).toBeNull();
  });

  it("receber: os textos já estão prontos; a chave liga com a sessão de Contas a receber", () => {
    expect([ROTULO_CONTA.receber, SEM_CONTA.receber, SEM_CONTA_NO_LOTE.receber]).toEqual([
      "Conta de recebimento", "Informe a conta de recebimento.", "Sem conta de recebimento: escolha a conta no lote.",
    ]);
    expect(motivoSemConta("receber", null)).toBe(CONTA_OBRIGATORIA.receber ? SEM_CONTA.receber : null);
  });

  it("lote do pagar: conta escolhida vale para todas; sem ela, cada uma da sua, e a sem conta fica de fora", () => {
    expect(motivoLotePagar("baixar", cp({ contaBancariaId: "cb1" }))).toBeNull();
    expect(motivoLotePagar("baixar", cp({ contaBancariaId: null }))).toBe(SEM_CONTA_NO_LOTE.pagar);
    expect(motivoLotePagar("baixar", cp({ contaBancariaId: null }), undefined, "cb9")).toBeNull();
    // o motivo de sempre vem antes: paga e cancelada continuam dizendo por quê
    expect(motivoLotePagar("baixar", cp({ status: "PAGO_TOTAL", saldoRestante: 0 }))).toBe("Esta conta já foi paga.");
    // só a baixa pede conta
    expect(motivoLotePagar("cancelar", cp({ contaBancariaId: null }))).toBeNull();
    expect(motivoLotePagar("vencimento", cp({ contaBancariaId: null }), { modo: "dias", dias: 5 })).toBe("Sem vencimento: escolha uma data única.");

    const contas = [cp({ id: "a", contaBancariaId: "cb1" }), cp({ id: "b", numero: "CP-2", contaBancariaId: null, saldoRestante: 40 })];
    expect(resumoPagar("baixar", contas).ignoradas.map((i) => [i.id, i.motivo])).toEqual([["b", SEM_CONTA_NO_LOTE.pagar]]);
    expect(resumoPagar("baixar", contas, undefined, "cb2").total).toBe(140);
  });
});

describe("pergunta 7: onde a regra é usada (o mesmo campo e a mesma regra na tela e no servidor)", () => {
  it("o pagamento da linha: campo comum obrigatório e a rota recusa sem conta", () => {
    const tela = ler("components/financeiro/conta-pagar-acoes.tsx");
    expect(tela).toContain('<CampoContaBancaria lado="pagar" valor={contaBancariaId} onChange={setContaBancariaId} />');
    expect(tela).toContain('const semConta = motivoSemConta("pagar", contaBancariaId);');
    expect(ler("app/api/contas-pagar/[id]/pagamentos/route.ts")).toContain('const semConta = motivoSemConta("pagar", saida.contaBancariaId);');
  });

  it("o lote: o mesmo campo comum e a mesma regra no resumo e no servidor", () => {
    expect(ler("components/financeiro/acoes-lote.tsx")).toMatch(/<CampoContaBancaria\s+lado=\{tipo\}/);
    expect(ler("components/financeiro/acoes-lote.tsx")).toContain("resumoPagar(acao, lista.contas, vencimento, contaBancariaId || null)");
    expect(ler("lib/financeiro/lote-server.ts")).toContain("motivoLotePagar(p.acao, linha, p.vencimento ?? undefined, p.contaBancariaId)");
  });
});
