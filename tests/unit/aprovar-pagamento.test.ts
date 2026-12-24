/** Aprovar pagamento, regra pura: o que trava a baixa, quem decide e o que muda na barra de lote */
import { describe, expect, it } from "vitest";
import { MSG_APROVACAO, motivoNaoDecidir, motivoSemAprovacao, seloComAprovacao, situacaoDaUrl } from "@/lib/financeiro/aprovacao-pagamento";
import { baseDaAprovacao, situacaoAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
import { ACOES_DA_LISTA, motivoLotePagar, motivoPedidoInvalido, type ContaPagarLote } from "@/lib/financeiro/acoes-lote";
import { abasContasPagar } from "@/lib/financeiro/abas-contas-pagar";
import { PRESETS, permissoesTotais, permissoesVazias } from "@/lib/permissoes";

const conta = (d: Record<string, unknown> = {}) => ({ status: "PENDENTE", saldoRestante: 100, contaBancariaId: "cb1", ...d }) as unknown as ContaPagarLote;
const gravada = (d: Record<string, unknown> = {}) => ({
  id: "c1", status: "PENDENTE", valorTotal: 100, saldoRestante: 100, fornecedorId: "f1", fornecedor: "Polar", fornecedorCnpj: null, tecnicoId: null, formaPagamento: "PIX", banco: null, codigoBarrasBoleto: null, linhaDigitavel: null,
  pagamentoDestino: null, pagamentos: [], aprovacao: null, aprovacaoBase: null, ...d,
}) as any;

describe("aprovar pagamento: a regra", () => {
  it("com a exigência desligada nada muda; ligada, a baixa só sai da aprovada", () => {
    expect(motivoLotePagar("baixar", conta())).toBeNull();
    expect(motivoLotePagar("baixar", conta({ situacaoAprovacao: null }))).toBeNull();
    expect(motivoLotePagar("baixar", conta({ situacaoAprovacao: "APROVADA" }))).toBeNull();
    expect(motivoLotePagar("baixar", conta({ situacaoAprovacao: "AGUARDANDO" }))).toBe(motivoSemAprovacao("AGUARDANDO"));
    expect(motivoLotePagar("baixar", conta({ situacaoAprovacao: "RECUSADA" }))).toBe(motivoSemAprovacao("RECUSADA"));
  });
  it("quem lançou não decide a própria; sem a exigência não há o que decidir; a já decidida não repete", () => {
    expect(motivoNaoDecidir("aprovar", conta({ situacaoAprovacao: "AGUARDANDO", lancadaPorMim: true }))).toBe(MSG_APROVACAO.propria);
    expect(motivoNaoDecidir("recusar", conta({ situacaoAprovacao: "AGUARDANDO", lancadaPorMim: true }))).toBe(MSG_APROVACAO.propria);
    expect(motivoNaoDecidir("aprovar", conta())).toBe(MSG_APROVACAO.semExigencia);
    expect(motivoNaoDecidir("aprovar", conta({ situacaoAprovacao: "APROVADA" }))).toBe(MSG_APROVACAO.jaAprovada);
    expect(motivoNaoDecidir("recusar", conta({ situacaoAprovacao: "RECUSADA" }))).toBe(MSG_APROVACAO.jaRecusada);
    expect(motivoNaoDecidir("aprovar", conta({ situacaoAprovacao: "RECUSADA" }))).toBeNull();
    expect(motivoNaoDecidir("aprovar", conta({ situacaoAprovacao: "AGUARDANDO" }))).toBeNull();
  });
  it("a recusa pede o motivo", () => {
    expect(motivoPedidoInvalido("recusar", { motivo: " a " })).toBe(MSG_APROVACAO.motivo);
    expect(motivoPedidoInvalido("recusar", { motivo: "Valor errado" })).toBeNull();
    expect(motivoPedidoInvalido("aprovar", {})).toBeNull();
  });
  it("a aprovação vale para o valor, o fornecedor e os dados de pagamento: mudou um, volta a aguardar", () => {
    const base = baseDaAprovacao(gravada());
    const ok = (d: Record<string, unknown>) => situacaoAprovacao(true, gravada({ aprovacao: "APROVADA", aprovacaoBase: base, ...d }));
    expect(ok({})).toBe("APROVADA");
    expect(ok({ valorTotal: 101, saldoRestante: 101 })).toBe("AGUARDANDO");
    expect(ok({ fornecedorId: "f2" })).toBe("AGUARDANDO");
    expect(ok({ pagamentoDestino: { forma: "PIX", chave: "x@y.com" } })).toBe("AGUARDANDO");
    expect(situacaoAprovacao(false, gravada())).toBeNull();
    expect(situacaoAprovacao(true, gravada({ status: "PAGO_TOTAL", saldoRestante: 0 }))).toBeNull();
    expect(situacaoAprovacao(true, gravada({ status: "CANCELADO" }))).toBeNull();
  });
  it("o selo, o endereço e as abas", () => {
    const sv = { chave: "A_VENCER", label: "Em aberto", classe: "x" };
    expect(seloComAprovacao(sv, null)).toBe(sv);
    expect(seloComAprovacao(sv, "AGUARDANDO").label).toBe("Aguardando aprovação");
    expect(seloComAprovacao({ ...sv, chave: "AGENDADO", label: "Agendado" }, "APROVADA").label).toBe("Agendado");
    expect(situacaoDaUrl("AGUARDANDO")).toBe("AGUARDANDO");
    expect(situacaoDaUrl("outra")).toBeNull();
    const nomes = (a?: { aguardando: number; aberta: boolean }) => abasContasPagar(permissoesTotais(), "OPERADOR", a).map((x) => x.label);
    expect(nomes().some((n) => n.startsWith("Aguardando"))).toBe(false);
    expect(nomes({ aguardando: 3, aberta: true })).toContain("Aguardando aprovação (3)");
  });
  it("nasce desligada: nenhum perfil pronto tem a permissão, e a barra de sempre não mudou", () => {
    for (const [nome, p] of Object.entries(PRESETS)) {
      if (/ADMIN/i.test(nome)) continue;
      expect([nome, (p as any).financeiro?.aprovarPagamento ?? false]).toEqual([nome, false]);
    }
    expect((permissoesVazias() as any).financeiro.aprovarPagamento).toBe(false);
    expect(ACOES_DA_LISTA.pagar).not.toContain("aprovar");
  });
});
