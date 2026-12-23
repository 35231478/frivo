import { describe, expect, it } from "vitest";
import { dentroDoPrazoDeApagar, podeApagar } from "@/lib/chat/regras";
import { bloqueioDaCorrecao, correcaoSchema } from "@/lib/execucao/corrigir-despesa";
import { bloqueioDoCancelamento, dentroDoPrazoDoComentario } from "@/lib/portal/voltas";

/** As regras puras das decisões de 22/12/2026 (o banco e as rotas: decisoes-dono-pg) */
const AGORA = new Date("2026-12-22T12:00:00Z");
const ha = (min: number) => new Date(AGORA.getTime() - min * 60_000);

describe("prazo de 15 minutos", () => {
  it("vale até o minuto 15, no chat e no comentário do portal", () => {
    for (const f of [dentroDoPrazoDeApagar, dentroDoPrazoDoComentario]) expect([0, 14.9, 15, 20].map((m) => f(ha(m), AGORA))).toEqual([true, true, false, false]);
  });
  it("a tela só oferece Apagar na própria mensagem, já enviada e ainda não apagada", () => {
    const m = { id: "m1", meu: true, pendente: false, apagada: false, criadoEm: ha(5).toISOString() } as Parameters<typeof podeApagar>[0];
    expect(podeApagar(m, AGORA)).toBe(true);
    for (const x of [{ meu: false }, { id: null }, { pendente: true }, { apagada: true }, { criadoEm: ha(16).toISOString() }]) expect(podeApagar({ ...m, ...x } as typeof m, AGORA)).toBe(false);
  });
});

describe("cancelar o chamado no portal", () => {
  const os = (x: object = {}) => ({ origem: "PORTAL_CLIENTE", status: "AGENDADA", contatoOrigemId: "k1", atividades: [{ status: "AGENDADA", iniciadaEm: null, avisos: 0 }], ...x });
  it("aberta, aguardando ou agendada e ninguém saiu: pode", () => {
    for (const status of ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"]) expect(bloqueioDoCancelamento(os({ status }), "k1")).toBeNull();
  });
  it("saiu, chegou, começou, pausou, espera peça ou encerrou: não pode; só quem abriu", () => {
    expect(bloqueioDoCancelamento(os({ atividades: [{ status: "AGENDADA", iniciadaEm: null, avisos: 1 }] }), "k1")).toMatch(/já começou/);
    expect(bloqueioDoCancelamento(os({ atividades: [{ status: "CONCLUIDA", iniciadaEm: null, avisos: 0 }] }), "k1")).toMatch(/já começou/);
    for (const status of ["EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"]) expect(bloqueioDoCancelamento(os({ status }), "k1")).toMatch(/já começou/);
    for (const status of ["CONCLUIDA", "CANCELADA"]) expect(bloqueioDoCancelamento(os({ status }), "k1")).toMatch(/encerrado/);
    expect(bloqueioDoCancelamento(os(), "k2")).toMatch(/Só quem abriu/);
    expect(bloqueioDoCancelamento(os({ origem: "MANUAL" }), "k1")).toMatch(/Só quem abriu/);
  });
});

describe("corrigir a despesa antes de pagar", () => {
  const d = (x: object = {}) => ({ status: "APROVADA", pagamento: "PROPRIO", contaPagar: null, reembolso: { status: "PENDENTE", pago: 0 }, ...x });
  it("a aprovar sempre; aprovada do bolso até pagar; paga em parte, paga pela empresa e recusada não", () => {
    expect(bloqueioDaCorrecao(d({ status: "PENDENTE", reembolso: null }))).toBeNull();
    expect(bloqueioDaCorrecao(d())).toBeNull();
    expect(bloqueioDaCorrecao(d({ reembolso: { status: "PENDENTE", pago: 1 } }))).toMatch(/já foi paga/);
    expect(bloqueioDaCorrecao(d({ reembolso: { status: "PAGO_TOTAL" } }))).toMatch(/já foi paga/);
    expect(bloqueioDaCorrecao(d({ pagamento: "EMPRESA", contaPagar: {}, reembolso: null }))).toMatch(/já foi paga/);
    expect(bloqueioDaCorrecao(d({ status: "RECUSADA" }))).toMatch(/recusada/);
  });
  it("valor positivo com até 2 casas, categoria conhecida e motivo", () => {
    const c = { valor: 10.5, categoria: "PEDAGIO", motivo: "Cupom" };
    expect(correcaoSchema.safeParse(c).success).toBe(true);
    for (const x of [{ valor: 0 }, { valor: 1.234 }, { categoria: "X" }, { motivo: "a" }, { outro: 1 }]) expect(correcaoSchema.safeParse({ ...c, ...x }).success).toBe(false);
  });
});
