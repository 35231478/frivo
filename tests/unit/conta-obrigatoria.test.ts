/**
 * Pergunta 7 (Edione, 10/12): conta bancária obrigatória ao informar pagamento e recebimento, na linha e no lote.
 *  - a regra é pura e comum aos dois lados (lib/financeiro/conta-obrigatoria): cada lado liga a sua chave;
 *  - os dois lados ligados, com o mesmo campo comum;
 *  - no lote com "A de cada conta", a conta sem conta bancária fica de fora, com o motivo;
 *  - no receber, a linha vem com a conta da própria conta ou a padrão da empresa, e recuperar a perda também pede.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONTA_OBRIGATORIA, ROTULO_CONTA, SEM_CONTA, SEM_CONTA_NO_LOTE, motivoSemConta } from "@/lib/financeiro/conta-obrigatoria";
import { motivoLotePagar, motivoLoteReceber, resumoPagar, resumoReceber } from "@/lib/financeiro/acoes-lote";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const cp = (o: Record<string, unknown> = {}) => ({ id: "x", numero: "CP-1", status: "PENDENTE", valorPago: 0, saldoRestante: 100, ...o });
const cr = (o: Record<string, unknown> = {}) => ({ id: "x", numero: "CR-1", status: "A_RECEBER", valor: 100, dataVencimento: "2026-11-20T00:00:00.000Z", ...o });

describe("pergunta 7: a regra", () => {
  it("pagar: sem conta (vazia, só espaço ou nula) não informa o pagamento; com conta, pode", () => {
    expect(CONTA_OBRIGATORIA.pagar).toBe(true);
    for (const sem of [null, undefined, "", "  "]) expect(motivoSemConta("pagar", sem)).toBe("Informe a conta de pagamento.");
    expect(motivoSemConta("pagar", "cb1")).toBeNull();
  });

  it("receber: ligado, com os textos do lado", () => {
    expect(CONTA_OBRIGATORIA.receber).toBe(true);
    expect([ROTULO_CONTA.receber, SEM_CONTA.receber, SEM_CONTA_NO_LOTE.receber]).toEqual([
      "Conta de recebimento", "Informe a conta de recebimento.", "Sem conta de recebimento: escolha a conta no lote.",
    ]);
    for (const sem of [null, undefined, "", "  "]) expect(motivoSemConta("receber", sem)).toBe("Informe a conta de recebimento.");
    expect(motivoSemConta("receber", "cb1")).toBeNull();
  });

  it("lote do receber: igual ao do pagar", () => {
    expect(motivoLoteReceber("baixar", cr({ contaBancariaId: "cb1" }))).toBeNull();
    expect(motivoLoteReceber("baixar", cr({ contaBancariaId: null }))).toBe(SEM_CONTA_NO_LOTE.receber);
    expect(motivoLoteReceber("baixar", cr({ contaBancariaId: null }), undefined, "cb9")).toBeNull();
    expect(motivoLoteReceber("baixar", cr({ status: "RECEBIDO", valorRecebido: 100 }))).toBe("Esta conta já foi recebida. Atualize a página.");
    expect(motivoLoteReceber("cancelar", cr({ contaBancariaId: null }))).toBeNull();
    expect(motivoLoteReceber("vencimento", cr({ contaBancariaId: null }), { modo: "dias", dias: 5 })).toBeNull();
    const contas = [cr({ id: "a", contaBancariaId: "cb1" }), cr({ id: "b", numero: "CR-2", contaBancariaId: null, valor: 40 })];
    expect(resumoReceber("baixar", contas).ignoradas.map((i) => [i.id, i.motivo])).toEqual([["b", SEM_CONTA_NO_LOTE.receber]]);
    expect(resumoReceber("baixar", contas, undefined, "cb2").total).toBe(140);
  });

  it("lote do pagar: conta escolhida vale para todas; sem ela, cada uma da sua, e a sem conta fica de fora", () => {
    expect(motivoLotePagar("baixar", cp({ contaBancariaId: "cb1" }))).toBeNull();
    expect(motivoLotePagar("baixar", cp({ contaBancariaId: null }))).toBe(SEM_CONTA_NO_LOTE.pagar);
    expect(motivoLotePagar("baixar", cp({ contaBancariaId: null }), undefined, "cb9")).toBeNull();
    // o motivo de sempre vem antes: paga e cancelada continuam dizendo por quê
    expect(motivoLotePagar("baixar", cp({ status: "PAGO_TOTAL", saldoRestante: 0 }))).toBe("Esta conta já foi paga. Atualize a página.");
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
    // PR C: o Informar pagamento é o mesmo PainelInformar do receber (tipo despesa → lado "pagar")
    expect(ler("components/financeiro/conta-pagar-acoes.tsx")).toContain('<PainelInformar aberto={aberto} tipo="despesa"');
    const painel = ler("components/financeiro/detalhe/painel-informar.tsx");
    expect(painel).toContain('<CampoContaBancaria lado={tipo === "receita" ? "receber" : "pagar"} valor={contaId} onChange={setContaId}');
    expect(painel).toContain('const semConta = motivoSemConta(tipo === "receita" ? "receber" : "pagar", contaId);');
    expect(ler("app/api/contas-pagar/[id]/pagamentos/route.ts")).toContain('const semConta = motivoSemConta("pagar", saida.contaBancariaId);');
  });

  it("o lote: o mesmo campo comum e a mesma regra no resumo e no servidor", () => {
    expect(ler("components/financeiro/acoes-lote.tsx")).toMatch(/<CampoContaBancaria\s+lado=\{tipo\}/);
    expect(ler("components/financeiro/acoes-lote.tsx")).toContain("resumoPagar(acao, lista.contas, vencimento, contaBancariaId || null, extra)");
    expect(ler("lib/financeiro/lote-server.ts")).toContain("motivoLotePagar(p.acao, regra, p.vencimento ?? undefined, p.contaBancariaId, extra)");
    // PR 7: o receber leva também o valor novo (Alterar valor) — a conta do lote é o mesmo 4º argumento
    expect(ler("components/financeiro/acoes-lote.tsx")).toContain("resumoReceber(acao, lista.contas, vencimento, contaBancariaId || null, extra)");
    expect(ler("lib/financeiro/lote-server.ts")).toContain("motivoLoteReceber(p.acao, regra, p.vencimento ?? undefined, p.contaBancariaId, extra)");
  });

  it("o recebimento da linha e a recuperação da perda: campo comum, conta da própria conta ou a padrão, e a rota recusa sem conta", () => {
    const tela = ler("components/financeiro/conta-receber-acoes.tsx");
    // A recuperação da perda (modal) ...
    expect(tela.match(/<CampoContaBancaria lado="receber" valor=\{contaBancariaId\} onChange=\{setContaBancariaId\} \/>/g)).toHaveLength(1);
    expect(tela.match(/useState\(contaSugerida\(conta\)\)/g)).toHaveLength(1);
    expect(tela).toContain('const semConta = modo === "RECUPERAR" ? motivoSemConta("receber", contaBancariaId) : null;');
    // ... e o recebimento (PR B do detalhe: o painel "Informar recebimento", comum ao receber e ao pagar)
    expect(tela).toContain("contaBancariaId: contaSugerida(conta) }");
    expect(tela).toContain('(c.contaBancariaInativa ? "" : c.contaBancariaId) || c.contaPadraoId || ""');
    const painel = ler("components/financeiro/detalhe/painel-informar.tsx");
    expect(painel).toContain('<CampoContaBancaria lado={tipo === "receita" ? "receber" : "pagar"} valor={contaId} onChange={setContaId}');
    expect(painel).toContain('const semConta = motivoSemConta(tipo === "receita" ? "receber" : "pagar", contaId);');
    for (const rota of ["app/api/contas-receber/[id]/recebimentos/route.ts", "app/api/contas-receber/[id]/perda/reverter/route.ts"]) {
      expect(ler(rota), rota).toContain('const semConta = daConta && motivoSemConta("receber", daConta.contaBancariaId);');
    }
  });
});
