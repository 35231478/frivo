/**
 * Ações em lote do Contas a Pagar, as do P7 (lib/financeiro/acoes-lote) — regras PURAS, as mesmas na tela e no
 * servidor: o menu do Conta Azul (ordem e nomes); quem entra e quem fica de fora em Definir como em aberto, Marcar e
 * Desmarcar como agendado, Alterar vencimento e/ou previsão, Alterar valor e Alterar conta; a validação do pedido; o
 * selo "Agendado" (só o selo: os cards seguem a situação de sempre).
 */
import { describe, expect, it } from "vitest";
import {
  ACOES_DA_LISTA, CAMPOS_DA_LISTA, COM_PAGAMENTO, JA_AGENDADA, JA_EM_ABERTO_PAGAR, MSG_RATEIO_LOTE, NAO_AGENDADA, motivoLotePagar,
  motivoNaoAgendar, motivoNaoDefinirEmAbertoPagar, motivoNaoDesagendar, motivoNaoMudarValorPagar, motivoNaoMudarVencimentoPagar,
  motivoNaoTrocarContaPagar, motivoPedidoInvalido, resumoPagar, rotuloCampoData, rotuloLote,
} from "@/lib/financeiro/acoes-lote";
import { situacaoPagar, statusVisualPagar } from "@/lib/financeiro-status";

const cp = (o: Record<string, unknown> = {}) => ({
  id: "x", numero: "CP-1", status: "PENDENTE", valorTotal: 1000, valorPago: 0, saldoRestante: 1000, dataVencimento: "2027-01-20T00:00:00.000Z",
  contaBancariaId: "cb1", previsaoPagamento: null, agendadoEm: null, ...o,
});
const PAGA = { status: "PAGO_TOTAL", valorPago: 1000, saldoRestante: 0 };

describe("o menu", () => {
  it("as do Conta Azul, na ordem e com os nomes dele (o Cancelar é só do Frivo); o agendado só no pagar", () => {
    expect(ACOES_DA_LISTA.pagar.map((a) => rotuloLote("pagar", a).rotulo)).toEqual([
      "Definir como pago", "Definir como em aberto", "Marcar como agendado", "Desmarcar como agendado", "Alterar vencimento e/ou previsão",
      "Alterar valor", "Alterar conta", "Cancelar", "Excluir",
    ]);
    expect(ACOES_DA_LISTA.receber).not.toContain("agendar");
    expect(CAMPOS_DA_LISTA.pagar.map((c) => rotuloCampoData("pagar", c))).toEqual(["Vencimento", "Previsão de pagamento", "Os dois"]);
    expect(CAMPOS_DA_LISTA.receber.map((c) => rotuloCampoData("receber", c))).toEqual(["Vencimento", "Previsão de recebimento"]);
  });
});

describe("Excluir = o Excluir lançamento da linha", () => {
  it("em aberto e cancelada entram; paga, paga em parte e parcela ficam, com o motivo", () => {
    expect(motivoLotePagar("excluir", cp())).toBeNull();
    expect(motivoLotePagar("excluir", cp({ status: "CANCELADO" }))).toBeNull();
    expect(motivoLotePagar("excluir", cp(PAGA))).toBe("Despesa paga: estorne o pagamento antes.");
    expect(motivoLotePagar("excluir", cp({ status: "PAGO_PARCIAL", valorPago: 10 }))).toBe("Já tem pagamento: estorne antes de excluir.");
    const parcela = "Parcela: exclua o lançamento parcelado inteiro ou use Cancelar.";
    expect(motivoLotePagar("excluir", cp({ ehParcela: true }))).toBe(parcela);
    expect(motivoLotePagar("excluir", cp({ lancamentoId: "l1", parcelaNumero: 2 }))).toBe(parcela);
  });
});

describe("Definir como em aberto = o estorno da linha em cada pagamento", () => {
  it("com pagamento que vale entra (paga ou em parte); sem pagamento e cancelada ficam", () => {
    expect(motivoNaoDefinirEmAbertoPagar(cp({ ...PAGA, pagamentos: [{ estornadoEm: null }] }))).toBeNull();
    expect(motivoNaoDefinirEmAbertoPagar(cp({ status: "PAGO_PARCIAL", valorPago: 300 }))).toBeNull(); // a tela não tem os pagamentos: vale o valor pago
    expect(motivoNaoDefinirEmAbertoPagar(cp())).toBe(JA_EM_ABERTO_PAGAR);
    expect(motivoNaoDefinirEmAbertoPagar(cp({ valorPago: 100, pagamentos: [{ estornadoEm: new Date() }] }))).toBe(JA_EM_ABERTO_PAGAR);
    expect(motivoNaoDefinirEmAbertoPagar(cp({ status: "CANCELADO", valorPago: 100 }))).toBe("Conta cancelada.");
  });
});

describe("Agendado", () => {
  it("marca só a conta em aberto e ainda não agendada; desmarca só a agendada", () => {
    expect(motivoNaoAgendar(cp())).toBeNull();
    expect(motivoNaoAgendar(cp({ status: "VENCIDO" }))).toBeNull();
    expect(motivoNaoAgendar(cp({ status: "PAGO_PARCIAL", valorPago: 100, saldoRestante: 900 }))).toBeNull();
    expect(motivoNaoAgendar(cp(PAGA))).toBe("Esta conta já foi paga. Atualize a página.");
    expect(motivoNaoAgendar(cp({ status: "CANCELADO" }))).toBe("Conta cancelada.");
    expect(motivoNaoAgendar(cp({ agendadoEm: "2026-12-10T12:00:00Z" }))).toBe(JA_AGENDADA);
    expect(motivoNaoDesagendar(cp({ agendadoEm: "2026-12-10T12:00:00Z" }))).toBeNull();
    expect(motivoNaoDesagendar(cp())).toBe(NAO_AGENDADA);
    const r = resumoPagar("agendar", [cp({ id: "1" }), cp({ id: "2", agendadoEm: "2026-12-10" }), cp({ id: "3", ...PAGA })]);
    expect([r.elegiveis.map((e) => e.id), r.porMotivo.map((m) => m.motivo)]).toEqual([["1"], [JA_AGENDADA, "Esta conta já foi paga. Atualize a página."]]);
  });

  it("o selo: Agendado na em aberto (também vencida), até ser paga; os cards seguem a situação de sempre", () => {
    const agora = new Date("2026-12-10T15:00:00Z");
    expect(situacaoPagar("PENDENTE", "2027-01-20", "2026-12-10", agora).label).toBe("Agendado");
    const vencida = situacaoPagar("VENCIDO", "2026-11-01", "2026-12-10", agora);
    expect([vencida.label, vencida.chave, vencida.linhaVermelha]).toEqual(["Agendado", "AGENDADO", false]);
    expect(situacaoPagar("PAGO_TOTAL", "2026-11-01", "2026-12-10", agora).label).toBe("Pago");
    expect(situacaoPagar("CANCELADO", "2026-11-01", "2026-12-10", agora).label).toBe("Cancelado");
    expect(situacaoPagar("VENCIDO", "2026-11-01", null, agora)).toEqual(statusVisualPagar("VENCIDO", "2026-11-01", agora));
  });
});

describe("Alterar vencimento e/ou previsão", () => {
  it("vencimento: paga e cancelada ficam; por dias, a sem vencimento fica", () => {
    expect(motivoNaoMudarVencimentoPagar(cp(), { modo: "dias", dias: 5 })).toBeNull();
    expect(motivoNaoMudarVencimentoPagar(cp({ dataVencimento: null }), { modo: "dias", dias: 5 })).toBe("Sem vencimento: escolha uma data única.");
    expect(motivoNaoMudarVencimentoPagar(cp(PAGA), { modo: "data", data: "2027-01-01" })).toBe("Conta paga.");
  });
  it("previsão: por dias, a sem previsão fica; os dois seguem o vencimento (a previsão vazia fica vazia)", () => {
    expect(motivoLotePagar("vencimento", cp(), { modo: "dias", dias: 5, campo: "previsao" })).toBe("Sem previsão: escolha uma data única.");
    expect(motivoLotePagar("vencimento", cp({ previsaoPagamento: "2027-01-25" }), { modo: "dias", dias: 5, campo: "previsao" })).toBeNull();
    expect(motivoLotePagar("vencimento", cp(), { modo: "data", data: "2027-02-01", campo: "previsao" })).toBeNull();
    expect(motivoLotePagar("vencimento", cp(), { modo: "dias", dias: 5, campo: "ambos" })).toBeNull();
    expect(motivoLotePagar("vencimento", cp({ dataVencimento: null }), { modo: "dias", dias: 5, campo: "ambos" })).toBe("Sem vencimento: escolha uma data única.");
    expect(motivoLotePagar("vencimento", cp({ status: "CANCELADO" }), { modo: "data", data: "2027-02-01", campo: "previsao" })).toBe("Conta cancelada.");
  });
});

describe("Alterar valor e Alterar conta: as travas do Editar da linha", () => {
  it("valor: só em aberto e sem pagamento; o mesmo valor fica; o rateio que não fecha fica", () => {
    expect(motivoNaoMudarValorPagar(cp(), 1500)).toBeNull();
    expect(motivoNaoMudarValorPagar(cp({ status: "VENCIDO" }), 1500)).toBeNull();
    expect(motivoNaoMudarValorPagar(cp({ status: "PAGO_PARCIAL", valorPago: 100, saldoRestante: 900 }), 1500)).toBe(COM_PAGAMENTO);
    expect(motivoNaoMudarValorPagar(cp(PAGA), 1500)).toBe("Conta já paga não muda: lance um estorno ou um ajuste.");
    expect(motivoNaoMudarValorPagar(cp({ status: "CANCELADO" }), 1500)).toBe("Conta cancelada não muda.");
    expect(motivoNaoMudarValorPagar(cp(), 1000)).toBe("Já tem este valor.");
    const rateio = [
      { categoriaId: "a", valor: 999.99, percentual: 99.999, centros: [] },
      { categoriaId: "b", valor: 0.01, percentual: 0.001, centros: [] },
    ];
    expect(motivoNaoMudarValorPagar(cp({ rateio }), 1)).toBe(MSG_RATEIO_LOTE);
    expect(motivoNaoMudarValorPagar(cp({ rateio }), 2000)).toBeNull();
  });
  it("conta: paga e cancelada ficam; a que já está na conta fica", () => {
    expect(motivoNaoTrocarContaPagar(cp(), "cb2")).toBeNull();
    expect(motivoNaoTrocarContaPagar(cp(), "cb1")).toBe("Já está nesta conta.");
    expect(motivoNaoTrocarContaPagar(cp(PAGA), "cb2")).toBe("Conta já paga não muda: lance um estorno ou um ajuste.");
    expect(motivoLotePagar("conta", cp({ contaBancariaId: null }), undefined, "cb2")).toBeNull();
  });
});

describe("validação do pedido no pagar", () => {
  it("os textos do pagar (previsão de pagamento, conta de pagamento) e os dois", () => {
    expect(motivoPedidoInvalido("vencimento", { vencimento: { modo: "data", data: "", campo: "previsao" } }, "pagar")).toBe("Informe a nova previsão de pagamento.");
    expect(motivoPedidoInvalido("vencimento", { vencimento: { modo: "data", data: "", campo: "ambos" } }, "pagar")).toBe("Informe a nova data.");
    expect(motivoPedidoInvalido("conta", {}, "pagar")).toBe("Escolha a conta de pagamento.");
    expect(motivoPedidoInvalido("agendar", {}, "pagar")).toBeNull();
    expect(motivoPedidoInvalido("emAberto", {}, "pagar")).toBeNull(); // só confirma, como no Conta Azul
    expect(motivoPedidoInvalido("vencimento", { vencimento: { modo: "datas" } }, "pagar")).toBe("Informe o novo vencimento ou a nova previsão de pagamento.");
    expect(motivoPedidoInvalido("vencimento", { vencimento: { modo: "datas", previsao: "2026-12-10" } }, "pagar")).toBeNull();
  });
});
