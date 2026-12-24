/**
 * Cancelar NFS-e autorizada (lib/nfse/cancelamento): motivo obrigatório, prazo da prefeitura (dias ou dia do mês
 * seguinte, no relógio de Brasília), regra da cidade (cancela pelo emissor? aceita substituta?), o que dá para fazer
 * com a nota, os efeitos possíveis e o rótulo do pedido na lista.
 */
import { describe, expect, it } from "vitest";
import {
  bloqueioDaConta, fimDoPrazo, lerEfeitos, opcoesDeEfeito, rotuloDoPedido, situacaoDoCancelamento, textoRegraPrazo, validarMotivo, validarRegraPrazo,
  type NotaParaCancelar,
} from "@/lib/nfse/cancelamento";

const AUTORIZADA = new Date("2027-02-02T14:30:00Z"); // 11:30 em Brasília, 02/02
const nota = (o: Partial<NotaParaCancelar> = {}): NotaParaCancelar => ({
  status: "CONCLUIDO", autorizadaEm: AUTORIZADA, cancelamentoStatus: null, medicaoId: "m1", plugnotasId: "pn1", ...o,
});
const CIDADE = { nome: "Senador Canedo", uf: "GO", cancelamento: true, substituicao: false };

describe("motivo", () => {
  it("código da lista e texto de 15 a 255 caracteres (espaços repetidos não contam)", () => {
    expect(validarMotivo("", "valor errado na nota")).toEqual({ ok: false, erro: "Escolha o motivo do cancelamento." });
    expect(validarMotivo("3", "valor errado na nota")).toEqual({ ok: false, erro: "Escolha o motivo do cancelamento." });
    expect(validarMotivo("1", "  curto   demais ")).toEqual({ ok: false, erro: "Descreva o motivo com pelo menos 15 caracteres." });
    expect(validarMotivo("1", "x".repeat(256))).toEqual({ ok: false, erro: "Motivo: até 255 caracteres." });
    expect(validarMotivo("2", "  serviço   não foi feito  ")).toEqual({ ok: true, codigo: "2", motivo: "serviço não foi feito" });
  });
});

describe("prazo da prefeitura", () => {
  it("valida a regra", () => {
    expect(validarRegraPrazo(null, null)).toEqual({ ok: true, regra: { tipo: null, valor: null } });
    expect(validarRegraPrazo("DIAS", "30")).toEqual({ ok: true, regra: { tipo: "DIAS", valor: 30 } });
    expect(validarRegraPrazo("DIAS", 400)).toEqual({ ok: false, erro: "Prazo em dias: de 0 a 365." });
    expect(validarRegraPrazo("MES_SEGUINTE", 0)).toEqual({ ok: false, erro: "Dia do mês seguinte: de 1 a 31." });
    expect(validarRegraPrazo("MES_SEGUINTE", "abc")).toEqual({ ok: false, erro: "Informe o prazo em número inteiro." });
    expect(validarRegraPrazo("SEMANAS", 2)).toEqual({ ok: false, erro: "Escolha como a prefeitura conta o prazo." });
  });

  it("dias depois da emissão: até 23:59:59 de Brasília do último dia", () => {
    expect(fimDoPrazo(AUTORIZADA, { tipo: "DIAS", valor: 0 })!.toISOString()).toBe("2027-02-03T02:59:59.000Z");
    expect(fimDoPrazo(AUTORIZADA, { tipo: "DIAS", valor: 30 })!.toISOString()).toBe("2027-03-05T02:59:59.000Z");
    // autorizada às 22:30 de Brasília (01:30 UTC do dia seguinte): o dia da emissão é o de Brasília
    expect(fimDoPrazo(new Date("2027-02-03T01:30:00Z"), { tipo: "DIAS", valor: 0 })!.toISOString()).toBe("2027-02-03T02:59:59.000Z");
  });

  it("até o dia N do mês seguinte; dia 31 num mês curto = o último dia dele", () => {
    expect(fimDoPrazo(AUTORIZADA, { tipo: "MES_SEGUINTE", valor: 10 })!.toISOString()).toBe("2027-03-11T02:59:59.000Z");
    expect(fimDoPrazo(new Date("2027-01-15T15:00:00Z"), { tipo: "MES_SEGUINTE", valor: 31 })!.toISOString()).toBe("2027-03-01T02:59:59.000Z");
    expect(fimDoPrazo(new Date("2027-12-10T15:00:00Z"), { tipo: "MES_SEGUINTE", valor: 5 })!.toISOString()).toBe("2028-01-06T02:59:59.000Z");
  });

  it("sem regra: sem prazo (a prefeitura decide); o texto diz", () => {
    expect(fimDoPrazo(AUTORIZADA, { tipo: null, valor: null })).toBeNull();
    expect(textoRegraPrazo({ tipo: null, valor: null })).toBe("Não informado: a prefeitura decide ao receber o pedido.");
    expect(textoRegraPrazo({ tipo: "DIAS", valor: 1 })).toBe("Até 1 dia depois da emissão.");
    expect(textoRegraPrazo({ tipo: "MES_SEGUINTE", valor: 10 })).toBe("Até o dia 10 do mês seguinte ao da emissão.");
  });
});

describe("o que dá para fazer com a nota", () => {
  const regra = { tipo: "DIAS" as const, valor: 30 };
  const agora = new Date("2027-02-10T12:00:00Z");

  it("autorizada, dentro do prazo, cidade que cancela: pelo emissor", () => {
    const s = situacaoDoCancelamento(nota(), CIDADE, regra, { agora });
    expect(s).toMatchObject({ pode: true, via: "EMISSOR", substituir: false, foraDoPrazo: false, motivo: null, cidade: "Senador Canedo/GO" });
    expect(s.prazoAte!.toISOString()).toBe("2027-03-05T02:59:59.000Z");
  });

  it("cidade que aceita substituta: oferece substituir (só com fatura para emitir a nova)", () => {
    expect(situacaoDoCancelamento(nota(), { ...CIDADE, substituicao: true }, regra, { agora }).substituir).toBe(true);
    expect(situacaoDoCancelamento(nota({ medicaoId: null }), { ...CIDADE, substituicao: true }, regra, { agora }).substituir).toBe(false);
  });

  it("fora do prazo: pela prefeitura, com a data em que terminou", () => {
    const s = situacaoDoCancelamento(nota(), CIDADE, { tipo: "DIAS", valor: 2 }, { agora });
    expect(s).toMatchObject({ pode: true, via: "PREFEITURA", foraDoPrazo: true, substituir: false });
    expect(s.motivo).toBe("O prazo da prefeitura para cancelar terminou em 04/02/2027. Agora o cancelamento é pedido no portal de NFS-e dela (em geral, com análise do fiscal).");
  });

  it("cidade sem cancelamento pelo emissor (municipal ou nacional): pela prefeitura", () => {
    const s = situacaoDoCancelamento(nota(), { ...CIDADE, cancelamento: false }, regra, { agora });
    expect(s).toMatchObject({ via: "PREFEITURA", motivo: "A prefeitura de Senador Canedo/GO não permite cancelar pelo emissor: o cancelamento é feito no portal de NFS-e dela." });
    const nacional = situacaoDoCancelamento(nota(), { ...CIDADE, padraoNacional: { producao: true, cancelamento: false } }, regra, { agora, padraoNacional: true });
    expect(nacional.via).toBe("PREFEITURA");
    // no nacional vale a regra do nacional (a municipal "false" não conta)
    expect(situacaoDoCancelamento(nota(), { ...CIDADE, cancelamento: false, padraoNacional: { cancelamento: true } }, regra, { agora, padraoNacional: true }).via).toBe("EMISSOR");
  });

  it("emissor fora do ar (cidade desconhecida) e sem regra: pelo emissor, a prefeitura decide", () => {
    expect(situacaoDoCancelamento(nota(), null, { tipo: null, valor: null }, { agora })).toMatchObject({ pode: true, via: "EMISSOR", prazoAte: null });
  });

  it("não pode: não autorizada, já cancelada, pedido em andamento, substituição em andamento", () => {
    expect(situacaoDoCancelamento(nota({ status: "PROCESSANDO" }), CIDADE, regra, { agora })).toMatchObject({ pode: false, motivo: "Só a nota autorizada pela prefeitura pode ser cancelada." });
    expect(situacaoDoCancelamento(nota({ status: "CANCELADO" }), CIDADE, regra, { agora }).motivo).toBe("A nota já está cancelada.");
    expect(situacaoDoCancelamento(nota({ cancelamentoStatus: "EM_ANALISE" }), CIDADE, regra, { agora }).motivo).toBe("O cancelamento já foi pedido. Aguarde a prefeitura.");
    expect(situacaoDoCancelamento(nota({ cancelamentoStatus: "SUBSTITUINDO" }), CIDADE, regra, { agora }).pode).toBe(false);
    // recusado: pode pedir de novo
    expect(situacaoDoCancelamento(nota({ cancelamentoStatus: "REJEITADO" }), CIDADE, regra, { agora }).pode).toBe(true);
  });
});

describe("efeitos e rótulos", () => {
  const conta = { numero: "CR-0001", status: "PENDENTE", valorRecebido: 0, boletoStatus: null as string | null };

  it("a conta a receber só cancela aberta, sem recebimento e sem boleto ativo", () => {
    expect(bloqueioDaConta(conta)).toBeNull();
    expect(bloqueioDaConta({ ...conta, boletoStatus: "CANCELADO" })).toBeNull();
    expect(bloqueioDaConta({ ...conta, boletoStatus: "EMITIDO" })).toBe("A conta tem boleto ativo: cancele o boleto na conta a receber antes.");
    expect(bloqueioDaConta({ ...conta, valorRecebido: 10 })).toMatch(/já foi recebida/);
    expect(bloqueioDaConta({ ...conta, status: "CANCELADO" })).toBe("A conta a receber já está cancelada.");
    expect(bloqueioDaConta(null)).toBe("A nota não tem conta a receber.");
  });

  it("as opções: tirar o nº da fatura e cancelar a conta (desabilitadas com o porquê)", () => {
    const o = opcoesDeEfeito({ medicao: { numero: "2027-0012", rotulo: "Fatura 2027-0012" }, contaReceber: { ...conta, boletoStatus: "EMITIDO" } });
    expect(o.map((x) => [x.id, x.rotulo, x.disponivel])).toEqual([
      ["FATURA", "Tirar o número da nota da fatura 2027-0012", true],
      ["CONTA_RECEBER", "Cancelar a conta a receber CR-0001", false],
    ]);
    expect(opcoesDeEfeito({ medicao: null, contaReceber: null })[0]).toMatchObject({ disponivel: false, motivo: "A nota não tem fatura." });
  });

  it("cancelar também a venda: só aparece quando a fatura é de uma venda, e apagada com o porquê", () => {
    const ctx = { medicao: { numero: "0012", rotulo: "Fatura 0012" }, contaReceber: conta };
    expect(opcoesDeEfeito(ctx).map((x) => x.id)).toEqual(["FATURA", "CONTA_RECEBER"]);
    expect(opcoesDeEfeito({ ...ctx, venda: { codigo: "ORC-1", bloqueio: null } })[2]).toMatchObject({ id: "VENDA", rotulo: "Cancelar também a venda ORC-1", disponivel: true });
    expect(opcoesDeEfeito({ ...ctx, venda: { codigo: "ORC-1", bloqueio: "Já recebida." } })[2]).toMatchObject({ disponivel: false, motivo: "Já recebida." });
  });

  it("lê só os efeitos conhecidos, sem repetir", () => {
    expect(lerEfeitos(["FATURA", "FATURA", "BOLETO", 3])).toEqual(["FATURA"]);
    expect(lerEfeitos("FATURA")).toEqual([]);
    expect(lerEfeitos(["FATURA", "VENDA", "CONTA_RECEBER"])).toEqual(["VENDA"]); // a venda já leva a fatura e a conta
  });

  it("o pedido aparece abaixo da situação da nota autorizada", () => {
    expect(rotuloDoPedido("CONCLUIDO", "PENDENTE")).toBe("Cancelamento pedido");
    expect(rotuloDoPedido("CONCLUIDO", "EM_ANALISE")).toBe("Cancelamento em análise");
    expect(rotuloDoPedido("CONCLUIDO", "REJEITADO")).toBe("Cancelamento recusado");
    expect(rotuloDoPedido("CONCLUIDO", "SUBSTITUINDO")).toBe("Substituição em andamento");
    expect(rotuloDoPedido("CANCELADO", "CONCLUIDO")).toBeNull();
    expect(rotuloDoPedido("CONCLUIDO", null)).toBeNull();
  });
});
