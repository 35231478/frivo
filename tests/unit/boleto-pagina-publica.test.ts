/**
 * A página do boleto que o cliente abre no celular (/boleto/<token>), renderizada de verdade (sem login): valor,
 * vencimento, Pix com QR e copia e cola, linha digitável, PDF; sem Pix, só o boleto; link que não vale, só o aviso.
 * Os dados vêm de boletoDoLink (conferido contra o PostgreSQL em boletos-regressao-inter-pg.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { boletoComAtraso } from "@/lib/financeiro/boleto-vencido";

const dados = vi.hoisted(() => ({ atual: null as any, encerrado: null as any, portal: null as any, conta: null as any, onde: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => dados.portal) }));
vi.mock("@/lib/financeiro/boleto-link", () => ({ contaDoToken: (t: string) => t.split(".")[0] || null, conferirTokenDoBoleto: (t: string, b: string) => t.endsWith(`.${b}`) }));
vi.mock("@/lib/prisma", () => ({ prisma: { contaReceber: { findFirst: vi.fn(async ({ where }: any) => {
  dados.onde = where;
  return dados.conta && where.id === dados.conta.id && where.clienteId === dados.conta.clienteId && where.empresaId === dados.conta.empresaId ? { boletoId: dados.conta.boletoId } : null;
}) } } }));
vi.mock("@/lib/financeiro/boleto-publico-server", () => ({ boletoDoLink: vi.fn(async () => dados.atual), linkEncerrado: vi.fn(async () => dados.encerrado) }));

async function html(token = "tk") {
  const { default: Pagina } = await import("@/app/(publico)/boleto/[token]/page");
  return renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token }) }));
}
const BOLETO = {
  empresa: "Termofrio", logo: "data:image/png;base64,LOGO", numero: "CR-947", valor: 4050, vencimento: new Date("2026-12-17T00:00:00Z"),
  linhaDigitavel: "07790.00116 01234", pix: "00020101pix", qrPix: "data:image/png;base64,AAA", urlPdf: "/api/publico/boleto/tk",
};

describe("página pública do boleto", () => {
  beforeEach(() => { dados.atual = null; dados.encerrado = { motivo: "INDISPONIVEL", empresa: null, numero: null, pagaEm: null }; });

  it("mostra valor, vencimento, QR e código do Pix, linha digitável e o PDF; estreita para o celular", async () => {
    dados.atual = BOLETO;
    const h = await html();
    expect(h).toContain("max-w-md");
    expect(h).toContain("Termofrio");
    expect(h).toContain('src="data:image/png;base64,LOGO"');
    expect(h).toMatch(/R\$\s?4\.050,00/);
    expect(h).toContain("17/12/2026");
    expect(h).toContain('src="data:image/png;base64,AAA"');
    expect(h).toContain("00020101pix");
    expect(h).toContain("07790.00116 01234");
    expect(h).toContain('href="/api/publico/boleto/tk"');
    expect(h).not.toContain("não vale mais");
  });

  it("Voltar ao portal só para quem está no portal do cliente da cobrança, também no boleto já pago", async () => {
    dados.conta = { id: "cr1", empresaId: "e1", clienteId: "c1", boletoId: "b1" };
    const abre = async (user: object | null, token = "cr1.b1") => { dados.portal = user && { user }; return (await html(token)).includes("data-voltar-portal"); };
    dados.atual = BOLETO;
    expect(await abre({ empresaId: "e1", clienteId: "c1" })).toBe(true);
    expect(await abre(null)).toBe(false);
    expect(await abre({ empresaId: "e1", clienteId: "c2" })).toBe(false);
    expect(await abre({ empresaId: "e2", clienteId: "c1" })).toBe(false);
    expect(await abre({ empresaId: "e1", clienteId: "c1" }, "cr1.outro")).toBe(false);
    dados.atual = null; dados.encerrado = { motivo: "PAGA", empresa: "Termofrio", numero: "CR-947", pagaEm: null };
    expect(await abre({ empresaId: "e1", clienteId: "c1" })).toBe(true);
    dados.portal = null;
  });

  it("sem Pix no boleto: sem QR nem código Pix, o boleto continua", async () => {
    dados.atual = { ...BOLETO, pix: null, qrPix: null };
    const h = await html();
    expect(h).not.toContain("data-qr-pix");
    expect(h).not.toContain("00020101pix");
    expect(h).toContain("07790.00116 01234");
  });

  it("link que não vale (cancelado, pago, trocado, inventado): só o aviso, nada do boleto", async () => {
    const h = await html("inventado");
    expect(h).toContain("Este link não está mais disponível. Se necessário, solicite novamente a quem enviou a cobrança.");
    expect(h).not.toContain("/api/publico/boleto/");
  });

  it("boleto pago, renegociado ou cancelado: diz o que houve, sem o que pagar", async () => {
    const de = async (e: object) => { dados.encerrado = { empresa: "Termofrio", numero: "CR-947", pagaEm: null, ...e }; return html(); };
    const pago = await de({ motivo: "PAGA", pagaEm: new Date("2026-12-17T00:00:00Z") });
    expect(pago).toContain("A cobrança CR-947 de Termofrio já foi paga em 17/12/2026. Não há nada a pagar.");
    expect(await de({ motivo: "PAGA" })).toContain("já foi paga. Não há nada a pagar.");
    expect(await de({ motivo: "RENEGOCIADA" })).toContain("foi renegociada. Este boleto não deve ser pago: valem as cobranças novas.");
    expect(await de({ motivo: "INDISPONIVEL" })).toContain("Este link não está mais disponível. Se necessário, solicite novamente a Termofrio.");
    expect(pago).not.toMatch(/data-valor|data-linha|data-pix|data-pdf/);
  });

  it("vencido: avisa que a multa e os juros entram no pagamento; em dia, não", async () => {
    dados.atual = { ...BOLETO, vencido: true };
    expect(await html()).toContain("Boleto vencido. A multa e os juros previstos nele entram no pagamento, calculados pelo banco.");
    dados.atual = { ...BOLETO, vencido: false };
    expect(await html()).not.toContain("data-boleto-vencido");
  });

  it("em atraso só depois do dia útil que vale para o banco", () => {
    const em = (d: string) => new Date(`${d}T15:00:00Z`);
    // 10/04/2027 é sábado: segunda, 12, ainda paga sem juros
    expect([boletoComAtraso("2027-04-10", undefined, em("2027-04-12")), boletoComAtraso("2027-04-10", undefined, em("2027-04-13"))]).toEqual([false, true]);
    expect([boletoComAtraso("2027-04-08", undefined, em("2027-04-08")), boletoComAtraso("2027-04-08", undefined, em("2027-04-09")), boletoComAtraso(null)]).toEqual([false, true, false]);
    // Feriado da empresa (15/04, quinta) e terça de Carnaval (09/02): vale o dia útil seguinte
    const f = { datas: new Set<string>(), todoAno: new Set(["04-15"]) };
    expect([boletoComAtraso("2027-04-15", f, em("2027-04-16")), boletoComAtraso("2027-04-15", undefined, em("2027-04-16"))]).toEqual([false, true]);
    expect([boletoComAtraso("2027-02-09", f, em("2027-02-10")), boletoComAtraso("2027-02-09", f, em("2027-02-11"))]).toEqual([false, true]);
  });
});
