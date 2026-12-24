/**
 * Ações em lote do Contas a Receber, as do PR 7 (lib/financeiro/acoes-lote) — regras PURAS, as mesmas na tela e no
 * servidor: o menu do Conta Azul (ordem e nomes); quem entra e quem fica de fora em Download de cobrança, Definir como em
 * aberto, a previsão do "Alterar vencimento ou previsão", Alterar valor (parcial, boleto, nota, rateio) e Alterar conta,
 * com os MESMOS motivos da ação da linha; a validação do pedido.
 */
import { describe, expect, it } from "vitest";
import {
  ACOES_DA_LISTA, JA_EM_ABERTO, MSG_RATEIO_LOTE, ROTULOS, SEM_BOLETO, motivoLoteReceber, motivoNaoDefinirEmAberto, motivoNaoMudarPrevisao,
  BOLETO_PRENDE_CONTA, motivoNaoMudarValor, motivoNaoTrocarConta, motivoPedidoInvalido, motivoSemCobranca, resumoReceber, rotuloLote,
} from "@/lib/financeiro/acoes-lote";
import { travasDaConta } from "@/lib/financeiro/conta-receber-gestao";
import { motivoNaoEstornar } from "@/lib/financeiro/perda-estorno";

const cr = (o: Record<string, unknown> = {}) => ({ id: "x", numero: "CR-1", status: "A_RECEBER", valor: 1000, dataVencimento: "2026-11-20T00:00:00.000Z", contaBancariaId: "cb1", ...o });

describe("o menu", () => {
  it("receber: as 7 do Conta Azul, na ordem e com os nomes dele, e o Emitir boletos, só do Frivo, no fim (o pagar do P7 está em acoes-lote-pagar.test.ts)", () => {
    // O "Renegociar" do Conta Azul (o 2º do menu) não é ação do lote no servidor: a tela o põe depois do Download
    expect(ACOES_DA_LISTA.receber.map((a) => ROTULOS.receber[a]!.rotulo)).toEqual([
      "Download de cobrança", "Definir como recebido", "Definir como em aberto", "Alterar vencimento e/ou previsão", "Alterar valor", "Alterar conta", "Cancelar", "Excluir", "Emitir boletos",
    ]);
    expect(ACOES_DA_LISTA.receber.map((a) => rotuloLote("receber", a).rotulo)).not.toContain("Marcar como agendado");
  });
});

describe("Download de cobrança", () => {
  it("só a conta com boleto emitido; as outras contam como sem boleto", () => {
    expect(motivoSemCobranca(cr({ boletoStatus: "EMITIDO" }))).toBeNull();
    for (const b of [null, "PAGO", "CANCELADO", "EXPIRADO"]) expect(motivoSemCobranca(cr({ boletoStatus: b }))).toBe(SEM_BOLETO);
    expect(motivoSemCobranca(cr({ boletoStatus: "EMITIDO", excluidaEm: new Date() }))).toBe("Esta conta foi excluída.");
    const r = resumoReceber("cobranca", [cr({ id: "1", boletoStatus: "EMITIDO" }), cr({ id: "2" }), cr({ id: "3" })]);
    expect([r.elegiveis.length, r.porMotivo]).toEqual([1, [{ motivo: SEM_BOLETO, n: 2 }]]);
  });
});

describe("Definir como em aberto = o estorno da linha em cada recebimento", () => {
  it("recebida (total ou em parte) entra; o pago pelo boleto não; a baixa antiga entra (a do boleto não)", () => {
    expect(motivoNaoDefinirEmAberto(cr({ status: "RECEBIDO", valorRecebido: 1000, recebimentos: [{ origem: "MANUAL" }] }))).toBeNull();
    expect(motivoNaoDefinirEmAberto(cr({ valorRecebido: 300, recebimentos: [{ origem: "MANUAL" }, { origem: "MEDICAO" }] }))).toBeNull();
    const boleto = cr({ status: "RECEBIDO", valorRecebido: 1000, recebimentos: [{ origem: "MANUAL" }, { origem: "BOLETO" }] });
    expect(motivoNaoDefinirEmAberto(boleto)).toBe(motivoNaoEstornar(boleto, { origem: "BOLETO" }));
    expect(motivoNaoDefinirEmAberto(boleto)).toBe("Pago pelo boleto no banco: o estorno é com o banco, não aqui.");
    // O estornado não conta
    expect(motivoNaoDefinirEmAberto(cr({ valorRecebido: 300, recebimentos: [{ origem: "BOLETO", estornadoEm: new Date() }, { origem: "MANUAL" }] }))).toBeNull();
    expect(motivoNaoDefinirEmAberto(cr({ status: "RECEBIDO", valorRecebido: 0 }))).toBeNull();
    expect(motivoNaoDefinirEmAberto(cr({ status: "RECEBIDO", valorRecebido: 0, boletoStatus: "PAGO" }))).toBe("Pago pelo boleto no banco: o estorno é com o banco, não aqui.");
  });
  it("sem recebimento, cancelada, parcelada, em perda e renegociada ficam de fora, com o motivo da linha", () => {
    expect(motivoNaoDefinirEmAberto(cr())).toBe(JA_EM_ABERTO);
    expect(motivoNaoDefinirEmAberto(cr({ status: "CANCELADO" }))).toBe("Conta cancelada.");
    expect(motivoNaoDefinirEmAberto(cr({ status: "PARCELADO" }))).toBe("Conta parcelada: as ações ficam em cada parcela.");
    expect(motivoNaoDefinirEmAberto(cr({ status: "PERDA", valorRecebido: 100 }))).toBe("Conta em perda: reverta a perda antes de estornar.");
    // Perda de mês fechado recuperada depois: em aberto não, porque o estorno volta para a perda
    expect(motivoNaoDefinirEmAberto(cr({ status: "RECEBIDO", valorRecebido: 1000, recebimentos: [{ origem: "RECUPERACAO_POSTERIOR" }] }))).toBe("Perda recuperada: estorne o recebimento na conta.");
    expect(motivoNaoDefinirEmAberto(cr({ status: "RENEGOCIADO" }))).toBe("Conta renegociada: desfaça a renegociação antes de estornar.");
    expect(motivoNaoDefinirEmAberto(cr({ excluidaEm: new Date() }))).toBe("Esta conta foi excluída.");
    expect(motivoLoteReceber("emAberto", cr())).toBe(JA_EM_ABERTO);
  });
});

describe("Alterar vencimento ou previsão: a previsão", () => {
  const prev = (modo: "data" | "dias" = "data") => (modo === "data" ? { modo, data: "2026-12-20", campo: "previsao" as const } : { modo, dias: 10, campo: "previsao" as const });
  it("conta em aberto entra, mesmo com boleto emitido (a previsão não mexe no boleto); recebida, cancelada, parcelada, perda e renegociada não", () => {
    expect(motivoLoteReceber("vencimento", cr({ boletoStatus: "EMITIDO" }), prev())).toBeNull();
    expect(motivoLoteReceber("vencimento", cr({ boletoStatus: "EMITIDO" }), { modo: "data", data: "2026-12-20" })).toBe("Boleto emitido: mude o vencimento na janela do boleto.");
    expect(motivoLoteReceber("vencimento", cr({ status: "ATRASADO", valorRecebido: 200 }), prev())).toBeNull();
    for (const status of ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"]) {
      expect(motivoNaoMudarPrevisao(cr({ status }), prev()), status).toBe(travasDaConta(cr({ status })).vencimento);
    }
    expect(motivoNaoMudarPrevisao(cr({ status: "RECEBIDO" }))).toBe("Conta recebida.");
  });
  it("±dias parte da previsão de cada uma: a sem previsão fica de fora (data única entra)", () => {
    expect(motivoLoteReceber("vencimento", cr(), prev("dias"))).toBe("Sem previsão: escolha uma data única.");
    expect(motivoLoteReceber("vencimento", cr({ previsaoRecebimento: "2026-12-01T00:00:00.000Z" }), prev("dias"))).toBeNull();
    expect(motivoLoteReceber("vencimento", cr({ dataVencimento: null }), prev("dias"))).toBe("Sem previsão: escolha uma data única.");
    expect(motivoLoteReceber("vencimento", cr({ dataVencimento: null }), prev())).toBeNull();
  });
});

describe("Alterar valor: a trava do valor do Editar, mais o rateio", () => {
  it("parcial, boleto emitido, nota fiscal, parcela, recebida, cancelada ficam, com o motivo do Editar", () => {
    const casos = [
      cr({ valorRecebido: 300 }), cr({ boletoStatus: "EMITIDO" }), cr({ notas: [{ status: "CONCLUIDO" }] }), cr({ lancamentoId: "l1" }),
      cr({ status: "RECEBIDO" }), cr({ status: "CANCELADO" }), cr({ status: "PARCELADO" }), cr({ status: "PERDA" }), cr({ renegociacao: true }),
    ];
    for (const c of casos) {
      expect(travasDaConta(c).valor).not.toBeNull();
      expect(motivoLoteReceber("valor", c, undefined, null, { valor: 500 })).toBe(travasDaConta(c).valor);
    }
    expect(motivoNaoMudarValor(cr({ valorRecebido: 300 }), 500)).toBe("Já tem recebimento: o valor não muda.");
    expect(motivoNaoMudarValor(cr({ boletoStatus: "EMITIDO" }), 500)).toBe("Boleto emitido: cancele o boleto para mudar.");
    expect(motivoNaoMudarValor(cr(), 500)).toBeNull();
    expect(motivoNaoMudarValor(cr({ status: "ATRASADO" }), 500)).toBeNull();
    expect(motivoNaoMudarValor(cr({ status: "PREVISTO" }), 500)).toBeNull();
    expect(motivoNaoMudarValor(cr(), 1000)).toBe("Já tem este valor.");
    expect(motivoNaoMudarValor(cr())).toBeNull(); // sem valor ainda: o resumo não acusa nada
  });
  it("com rateio: o valor novo é dividido na proporção; se uma linha ficaria sem valor, a conta fica de fora", () => {
    const rateio = [{ categoriaId: "a", valor: 700, percentual: 70, centros: [] }, { categoriaId: "b", valor: 300, percentual: 30, centros: [] }];
    expect(motivoNaoMudarValor(cr({ rateio }), 1500)).toBeNull();
    expect(motivoNaoMudarValor(cr({ rateio }), 0.5)).toBeNull();
    const torto = [{ categoriaId: "a", valor: 999.99, percentual: 99.999, centros: [] }, { categoriaId: "b", valor: 0.01, percentual: 0.001, centros: [] }];
    expect(motivoNaoMudarValor(cr({ rateio: torto }), 0.5)).toBe(MSG_RATEIO_LOTE);
    expect(motivoNaoMudarValor(cr({ rateio: torto }), 2000)).toBeNull();
    const r = resumoReceber("valor", [cr({ id: "1", rateio }), cr({ id: "2", rateio: torto }), cr({ id: "3", valorRecebido: 1 })], undefined, null, { valor: 0.5 });
    expect(r.elegiveis.map((i) => i.id)).toEqual(["1"]);
    expect(r.ignoradas.map((i) => i.motivo)).toEqual([MSG_RATEIO_LOTE, "Já tem recebimento: o valor não muda."]);
  });
});

describe("Alterar conta: as que o Editar da linha deixa trocar a conta", () => {
  it("toda conta menos a parcelada (o lançamento) e a de boleto emitido; a que já está na conta escolhida fica de fora", () => {
    for (const status of ["A_RECEBER", "ATRASADO", "PREVISTO", "RECEBIDO", "CANCELADO", "PERDA", "RENEGOCIADO"]) expect(motivoNaoTrocarConta(cr({ status }), "cb2"), status).toBeNull();
    expect(motivoNaoTrocarConta(cr({ boletoStatus: "EMITIDO" }), "cb2")).toBe(BOLETO_PRENDE_CONTA); // como no Conta Azul
    expect(motivoNaoTrocarConta(cr({ boletoStatus: "PAGO", status: "RECEBIDO", valorRecebido: 1000 }), "cb2")).toBeNull();
    expect(motivoLoteReceber("conta", cr({ boletoStatus: "EMITIDO" }))).toBe(BOLETO_PRENDE_CONTA); // já antes de escolher
    expect(motivoNaoTrocarConta(cr({ status: "PARCELADO" }), "cb2")).toBe("Conta parcelada: edite as parcelas.");
    expect(motivoNaoTrocarConta(cr(), "cb1")).toBe("Já está nesta conta.");
    expect(motivoLoteReceber("conta", cr(), undefined, "cb1")).toBe("Já está nesta conta.");
    expect(motivoLoteReceber("conta", cr({ contaBancariaId: null }), undefined, "cb1")).toBeNull();
    expect(motivoLoteReceber("conta", cr())).toBeNull(); // antes de escolher, nada é acusado
  });
});

describe("validação do pedido das ações novas", () => {
  it("em aberto não pede motivo (só confirma, como no Conta Azul); valor > 0 com centavos; conta escolhida; a previsão diz o nome dela", () => {
    expect(motivoPedidoInvalido("emAberto", {})).toBeNull();
    expect(motivoPedidoInvalido("emAberto", { motivo: "Cheque devolvido" })).toBeNull();
    expect(motivoPedidoInvalido("valor", {})).toBe("Informe o novo valor, maior que zero.");
    expect(motivoPedidoInvalido("valor", { valor: -1 })).toBe("Informe o novo valor, maior que zero.");
    expect(motivoPedidoInvalido("valor", { valor: 10.005 })).toBe("Valor inválido. Confira o campo.");
    expect(motivoPedidoInvalido("valor", { valor: 1e11 })).toBe("Valor inválido. Confira o campo.");
    expect(motivoPedidoInvalido("valor", { valor: 1850.5 })).toBeNull();
    expect(motivoPedidoInvalido("conta", {})).toBe("Escolha a conta de recebimento.");
    expect(motivoPedidoInvalido("conta", { contaBancariaId: "cb1" })).toBeNull();
    expect(motivoPedidoInvalido("vencimento", { vencimento: { modo: "data", data: "", campo: "previsao" } })).toBe("Informe a nova previsão de recebimento.");
    expect(motivoPedidoInvalido("vencimento", { vencimento: { modo: "data", data: "" } })).toBe("Informe a nova data de vencimento.");
    expect(motivoPedidoInvalido("vencimento", { vencimento: { modo: "dias", dias: 0, campo: "previsao" } })).toContain("Informe quantos dias");
    expect(motivoPedidoInvalido("cobranca", {})).toBeNull();
  });
});
