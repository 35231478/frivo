/**
 * Portal visto por cinco clientes (24/12), o cliente com parcela atrasada e outra renegociada: em Faturas ele reconhece
 * cada cobrança. A parcela paga em parte diz quanto já foi pago (e o pagamento aparece em Pagamentos), o boleto vencido
 * se diz vencido e a renegociação cita as faturas que reúne, sem o número interno.
 *   PG_TESTE_URL=... npx vitest run tests/unit/portal-faturas-reconhecer-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { descricaoDaRenegociacao, faturasReunidas } from "@/lib/portal/faturas";

const sessao = vi.hoisted(() => ({ portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/portal-server", async (orig) => ({ ...(await orig<typeof import("@/lib/portal-server")>()), requirePortalSession: vi.fn(async () => sessao.portal) }));
vi.setConfig({ testTimeout: 60_000 });

const TUDO = { verFinanceiro: true, verBoletos: true, verValores: true };
const banco = bancoDeTeste("teste_faturas_reconhecer");
const venc = (s: string) => new Date(`${s}T12:00:00Z`);

describe("a renegociação que o cliente reconhece", () => {
  const o = (numero: string, descricao: string, d: string | null) => ({ numero, descricao, dataVencimento: d ? venc(d) : null });
  it("troca só a descrição automática; a escrita pelo escritório fica", () => {
    expect(descricaoDaRenegociacao("Renegociação de CR-1 e CR-2", [{ numero: "CR-1" }, { numero: "CR-2" }])).toBe("Renegociação de 2 faturas");
    expect(descricaoDaRenegociacao("Renegociação de CR-1", [{ numero: "CR-1" }])).toBe("Renegociação de 1 fatura");
    expect(descricaoDaRenegociacao("Acordo de dezembro", [{ numero: "CR-1" }])).toBe("Acordo de dezembro");
    expect(descricaoDaRenegociacao("Manutenção", [])).toBe("Manutenção");
  });
  it("cita cada fatura com o vencimento, sem número interno, e resume a lista longa", () => {
    expect(faturasReunidas([o("CR-1", "Manutenção", "2026-09-10"), o("CR-2", "1/2 - Renegociação de CR-0", null)])).toBe("Manutenção (vencimento 10/09/2026) e Renegociação");
    expect(faturasReunidas(["a", "b", "c", "d", "e", "f"].map((x) => o(x, x, null)))).toBe("a, b, c e mais 3");
    expect(faturasReunidas([])).toBe("");
  });
});

describe.skipIf(!URL_PG)("Faturas do portal (PostgreSQL real)", () => {
  let prisma: any;
  const pagina = async (permissoes: Record<string, boolean> = TUDO, clienteId = "c1") => {
    sessao.portal = { user: { id: "ct1", empresaId: "e1", clienteId, email: null, permissoes } };
    const { default: P } = await import("@/app/(portal)/portal/(protegido)/financeiro/page");
    return renderToStaticMarkup(await P()).replace(/\u00a0/g, " ").replace(/<!-- -->/g, "");
  };
  const linha = (html: string, id: string) => html.split("data-boleto-portal=").find((p) => p.startsWith(`"${id}"`)) ?? "";

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test", pixChave: "pix@exemplo.test" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Academia (fictícia)", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e1", nome: "Outro (fictício)", cpfCnpj: "11222333000262", portalAtivo: true },
    ] });
    const conta = (id: string, numero: string, extra: Record<string, unknown>) =>
      prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero, descricao: "Manutenção", valor: 1000, status: "A_RECEBER", dataVencimento: venc("2026-11-10"), ...extra } });
    await conta("parte", "CR-1", { descricao: "Manutenção de novembro", valor: 2000, valorRecebido: 500, status: "ATRASADO", recebimentos: { create: [
      { empresaId: "e1", valor: 500, jurosMulta: 10, data: venc("2026-11-20") },
      { empresaId: "e1", valor: 333, data: venc("2026-11-21"), estornadoEm: venc("2026-11-22") },
    ] } });
    await conta("bolvenc", "CR-2", { descricao: "Peças", boletoId: "b1", boletoStatus: "VENCIDO", status: "ATRASADO", boletoLinhaDigitavel: "00190000090000000000" });
    await conta("novaSerie", "CR-9", { descricao: "Renegociação de CR-7 e CR-8", status: "PARCELADO", valor: 900 });
    await conta("nova1", "CR-10", { descricao: "Renegociação de CR-7 e CR-8 — 1/2", lancamentoId: "novaSerie", parcelaNumero: 1, parcelaTotal: 2, valor: 450 });
    await conta("velha1", "CR-7", { descricao: "Limpeza de setembro", status: "RENEGOCIADO", renegociadaEmId: "novaSerie", dataVencimento: venc("2026-09-10") });
    await conta("velha2", "CR-8", { descricao: "Limpeza de outubro", parcelaNumero: 4, parcelaTotal: 6, status: "RENEGOCIADO", renegociadaEmId: "novaSerie", dataVencimento: venc("2026-10-10") });
    // Outro cliente, também com pagamento em parte
    await conta("doOutro", "CR-50", { clienteId: "c2", descricao: "Serviço do outro", valorRecebido: 77, recebimentos: { create: [{ empresaId: "e1", valor: 77, data: venc("2026-11-23") }] } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("paga em parte: diz quanto já foi pago e do quê, e o pagamento (sem o estornado) aparece em Pagamentos", async () => {
    const html = await pagina();
    const l = linha(html, "parte");
    expect(l.replace(/<[^>]+>/g, "")).toContain("Pago R$ 500,00 de R$ 2.000,00");
    expect(l).toContain("R$ 1.500,00");
    const pagos = html.slice(html.indexOf("data-pagamentos-portal"));
    expect(pagos).toContain('data-pagamento="parte"');
    expect(pagos).toContain("Pago em parte");
    expect(pagos).toContain("R$ 510,00");
    expect(html).not.toContain("333,00");
    expect(html).not.toContain("Serviço do outro");
  });

  it("sem ver valores: 'Pago em parte', sem nenhum valor", async () => {
    const html = await pagina({ ...TUDO, verValores: false });
    expect(linha(html, "parte")).toContain("Pago em parte");
    expect(html).not.toContain("R$");
  });

  it("o boleto vencido se diz vencido, sem oferecer o código que não vale", async () => {
    const l = linha(await pagina(), "bolvenc");
    expect(l).toContain("Boleto vencido. Chave Pix:");
    expect(l).not.toContain("00190000090000000000");
    expect(linha(await pagina(), "parte")).toContain("Sem boleto. Chave Pix:");
  });

  it("a parcela da renegociação cita as faturas que reúne, sem o número interno; as antigas não aparecem como abertas", async () => {
    const html = await pagina();
    const l = linha(html, "nova1");
    expect(l).toContain("1/2 - Renegociação de 2 faturas");
    expect(l).toContain("Faturas de origem: Limpeza de setembro (vencimento 10/09/2026) e 4/6 - Limpeza de outubro (vencimento 10/10/2026)");
    expect(html).not.toMatch(/CR-\d/);
    for (const id of ["velha1", "velha2", "novaSerie"]) expect(linha(html, id)).toBe("");
  });
});
