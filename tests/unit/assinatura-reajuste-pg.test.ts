/**
 * Reajuste de preço em PostgreSQL real (Asaas simulado). Decisão do Edione: no fim do preço garantido nada muda sozinho;
 * o preço só muda quando o dono marca um reajuste, com aviso ao cliente 30 dias antes; o painel mostra quem está perto do
 * fim da garantia.
 *
 *  - FUNDADOR (preço garantido por 12 meses): o plano sobe, a garantia acaba e os crons rodam dias a fio: o valor fica;
 *  - o painel conta e marca a garantia que acaba em 60 dias (e deixa de contar quando há reajuste marcado);
 *  - a data do reajuste: depois da garantia e de hoje + 30; um reajuste por vez;
 *  - o aviso sai uma vez, 30 dias antes; o valor muda no Asaas 7 dias antes, só nas faturas a partir da data, uma vez;
 *  - cancelar (com e-mail se o aviso já saiu), trocar de plano cancela o marcado, empresa que não assinou não reajusta;
 *  - o Asaas recusou: a marca volta e o próximo cron tenta de novo.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { MSG_CORREIO_SEM_RESPOSTA } from "@/lib/email-provedor";

const nb = (t: string) => t.replace(/R\$ /g, "R$\u00a0");
const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_assinatura_reajuste_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

describe.skipIf(!URL_PG)("reajuste de preço da assinatura (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/assinatura/servidor");
  let cup: typeof import("@/lib/assinatura/cupons-servidor");
  let rj: typeof import("@/lib/assinatura/reajuste-servidor");
  let regras: typeof import("@/lib/assinatura/reajuste");
  let fim: typeof import("@/lib/assinatura/fim-do-desconto");

  const empresa = (id: string, cnpj: string) => ({ id, nome: `Empresa ${id} (fictícia)`, cnpj, email: `${id}@ficticio.exemplo` });
  const quando = (s: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(`${s}T15:00:00Z`)); return new Date(`${s}T15:00:00Z`); };
  const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const assinatura = (empresaId: string) => prisma.assinaturaFrivo.findUnique({ where: { empresaId } });
  const erro = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as Error).message; } };
  const enviar = vi.fn(async () => ({ ok: true }));
  const eventos = async (empresaId: string) => (await prisma.assinaturaFrivoEvento.findMany({ where: { empresaId, tipo: "REAJUSTE" }, orderBy: { criadoEm: "asc" } })).map((e: any) => e.descricao);
  const linha = async (empresaId: string, agora: Date) => (await srv.painelDoDono(agora)).linhas.find((l) => l.empresaId === empresaId)!;

  /** Assinada com Pix (teste desde 01/02/2027); a 1ª fatura paga. Com o FUNDADOR, 60 dias de teste: 1ª fatura em 01/04/2027. */
  async function assinada(empresaId: string, cupom?: string) {
    quando("2027-02-01");
    await srv.comecarTeste(empresaId, "pC");
    if (cupom) await srv.aplicarCupom(empresaId, cupom, "EMPRESA", null);
    await srv.assinar(empresaId, { planoId: "pC", forma: "PIX" });
    const a = await assinatura(empresaId);
    await prisma.cobrancaFrivo.updateMany({ where: { assinaturaId: a.id }, data: { situacao: "PAGA", pagaEm: new Date("2027-03-01T15:00:00Z") } });
    await prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { primeiroPagamentoEm: new Date("2027-03-01T15:00:00Z") } });
    return a;
  }
  const fatura = (a: any, id: string, vencimento: string) => prisma.cobrancaFrivo.create({
    data: { assinaturaId: a.id, empresaId: a.empresaId, asaasCobrancaId: id, valorCentavos: a.valorCentavos, vencimento: new Date(vencimento), situacao: "PENDENTE", forma: "PIX" },
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    delete process.env.ASAAS_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/assinatura/servidor");
    cup = await import("@/lib/assinatura/cupons-servidor");
    rj = await import("@/lib/assinatura/reajuste-servidor");
    regras = await import("@/lib/assinatura/reajuste");
    fim = await import("@/lib/assinatura/fim-do-desconto");
    await prisma.planoFrivo.createMany({ data: [
      { id: "pE", ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0 },
      { id: "pC", ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30 },
    ] });
    await prisma.empresa.createMany({ data: [
      empresa("eG", "12.345.678/0001-90"), empresa("eH", "98.765.432/0001-10"), empresa("eT", "11.222.333/0001-44"), empresa("eF", "22.333.444/0001-55"),
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uG", empresaId: "eG", nome: "Gabi", email: "gabi@g.exemplo", senha: "x", role: "ADMIN" },
      { id: "uH", empresaId: "eH", nome: "Hugo", email: "hugo@h.exemplo", senha: "x", role: "ADMIN" },
    ] });
    await cup.salvarCupom(null, { codigo: "FUNDADOR", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12, limiteUsos: 10 });
  }, 180_000);

  afterEach(() => { vi.useRealTimers(); enviar.mockClear(); });

  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("no fim do preço garantido nada muda sozinho, mesmo com o plano mais caro e os crons rodando", async () => {
    await assinada("eG", "FUNDADOR");
    const a = await assinatura("eG");
    expect([a.valorCentavos, dia(a.precoGarantidoAte), a.reajusteEm]).toEqual([69700, "2028-03-31", null]);
    await prisma.planoFrivo.update({ where: { id: "pC" }, data: { valorCentavos: 79700 } });
    await fatura(a, "pay_g_abr", "2028-04-01");
    for (const d of ["2028-03-20", "2028-03-31", "2028-04-01", "2028-04-02", "2028-05-15"]) {
      const agora = quando(d);
      expect(await rj.reajustesDoDia(agora, enviar)).toMatchObject({ reajustesAvisados: 0, reajustesAplicados: 0, falhasReajuste: 0 });
      await fim.avisarFimDoDesconto(agora, enviar);
    }
    expect(enviar).not.toHaveBeenCalled();
    expect((await assinatura("eG")).valorCentavos).toBe(69700);
    expect((await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: "pay_g_abr" } })).valorCentavos).toBe(69700);
    await prisma.cobrancaFrivo.delete({ where: { asaasCobrancaId: "pay_g_abr" } });
  });

  it("o painel conta e marca quem está perto do fim da garantia (60 dias)", async () => {
    const antes = quando("2028-01-31"); // a garantia acaba em 31/03/2028: hoje e mais 60 dias não chegam lá
    expect((await srv.painelDoDono(antes)).resumo.garantiasAcabando).toBe(0);
    const agora = quando("2028-02-10");
    const p = await srv.painelDoDono(agora);
    expect(p.resumo.garantiasAcabando).toBe(1);
    expect(p.linhas.find((l) => l.empresaId === "eG")).toMatchObject({ precoGarantidoAte: "2028-03-31", reajuste: null });
    expect(regras.garantiaAcabando("2028-03-31", "2028-02-01")).toBe(true);
    expect(regras.garantiaAcabando("2028-03-31", "2028-04-01")).toBe(false);
  });

  it("a data do reajuste: depois da garantia e de hoje + 30; valor válido; um por vez", async () => {
    const agora = quando("2028-02-10");
    const acao = (valor: string, data: string) => srv.acaoDoDono("eG", { acao: "reajustar", valor, data }, agora, "Edione", enviar);
    expect(await erro(acao("797,00", "2028-03-15"))).toBe("O preço está garantido até 31/03/2028: escolha uma data depois disso.");
    expect(await erro(acao("", "2028-04-01"))).toBe(nb("Informe o valor novo, a partir de R$ 5,00."));
    expect(await erro(acao("697,00", "2028-04-01"))).toBe(nb("O valor já é R$ 697,00."));
    expect(await erro(acao("797,00", "01/04/2028"))).toBe("Informe a data da 1ª fatura com o valor novo.");
    expect(regras.motivoDaDataDoReajuste("2028-03-01", "2028-02-15", null, null)).toBe("O cliente é avisado 30 dias antes: escolha 16/03/2028 ou depois.");
    expect(regras.dataMinimaDoReajuste("2028-02-10", "2028-03-31", null)).toBe("2028-04-01");
    expect(regras.dataMinimaDoReajuste("2028-01-10", null, null)).toBe("2028-02-09");

    const p = await acao("797,00", "2028-04-01");
    expect(enviar).not.toHaveBeenCalled(); // faltam mais de 30 dias: o aviso sai pelo cron
    expect(p.linhas.find((l) => l.empresaId === "eG")!.reajuste).toEqual({ data: "2028-04-01", valorCentavos: 79700 });
    expect(p.resumo.garantiasAcabando).toBe(0); // com reajuste marcado, sai da conta
    expect(await eventos("eG")).toEqual([nb("Reajuste marcado: R$ 797,00 por mês nas faturas a partir de 01/04/2028 (era R$ 697,00).")]);
    expect(await erro(acao("897,00", "2028-05-01"))).toBe("Já há um reajuste marcado para 01/04/2028. Cancele antes.");
    expect((await srv.estadoDaEmpresa("eG", agora)).reajuste).toEqual({ data: "2028-04-01", valorCentavos: 79700 });
    expect((await srv.telaDaAssinatura("eG", agora)).assinatura!.reajuste).toEqual({ data: "2028-04-01", valorCentavos: 79700 });
    // A faixa só nos 30 dias antes
    expect(regras.textoDoReajuste({ data: "2028-04-01", valorCentavos: 79700 }, "2028-02-10")).toBeNull();
    expect(regras.textoDoReajuste({ data: "2028-04-01", valorCentavos: 79700 }, "2028-03-05")).toBe(nb("Novo valor da assinatura: R$ 797,00 por mês nas faturas a partir de 01/04/2028."));
    expect(regras.textoDoReajuste({ data: "2028-04-01", valorCentavos: 79700 }, "2028-04-01")).toBeNull();
  });

  it("o aviso sai uma vez, 30 dias antes; o valor muda no Asaas 7 dias antes, só nas faturas a partir da data", async () => {
    const a = await assinatura("eG");
    await fatura(a, "pay_g_mar", "2028-03-01");
    await fatura(a, "pay_g_abr", "2028-04-01");
    let agora = quando("2028-03-01"); // 31 dias antes: ainda não
    expect(await rj.reajustesDoDia(agora, enviar)).toMatchObject({ reajustesAvisados: 0 });
    agora = quando("2028-03-02");
    // O correio fora do ar não gasta o aviso: sai na rodada seguinte
    expect(await rj.reajustesDoDia(agora, async () => ({ ok: false, erro: MSG_CORREIO_SEM_RESPOSTA }))).toMatchObject({ reajustesAvisados: 0 });
    expect(await rj.reajustesDoDia(agora, enviar)).toMatchObject({ reajustesAvisados: 1, reajustesAplicados: 0, falhasReajuste: 0 });
    expect(await Promise.all([rj.reajustesDoDia(agora, enviar), rj.reajustesDoDia(agora, enviar)])).toMatchObject([
      { reajustesAvisados: 0, reajustesAplicados: 0, falhasReajuste: 0 }, { reajustesAvisados: 0, reajustesAplicados: 0, falhasReajuste: 0 },
    ]);
    expect(enviar).toHaveBeenCalledTimes(1);
    const [empresaId, para, assunto, html] = (enviar.mock.calls[0] as unknown) as string[];
    expect([empresaId, para, assunto]).toEqual(["eG", "gabi@g.exemplo", "Frivo: novo valor da assinatura a partir de 01/04/2028"]);
    expect(html).toContain(nb("passa de R$ 697,00 para R$ 797,00 por mês"));

    agora = quando("2028-03-24"); // 8 dias antes: o valor ainda não muda
    expect(await rj.reajustesDoDia(agora, enviar)).toMatchObject({ reajustesAplicados: 0 });
    agora = quando("2028-03-25");
    const [r1, r2] = await Promise.all([rj.reajustesDoDia(agora, enviar), rj.reajustesDoDia(agora, enviar)]);
    expect(r1.reajustesAplicados + r2.reajustesAplicados).toBe(1);
    const depois = await assinatura("eG");
    expect([depois.valorCentavos, depois.valorCheioCentavos, dia(depois.reajusteEm), !!depois.reajusteAplicadoEm]).toEqual([79700, 79700, "2028-04-01", true]);
    const valor = async (id: string) => (await prisma.cobrancaFrivo.findUnique({ where: { asaasCobrancaId: id } })).valorCentavos;
    expect([await valor("pay_g_mar"), await valor("pay_g_abr")]).toEqual([69700, 79700]);
    expect((await eventos("eG")).at(-1)).toBe(nb("Reajuste aplicado: R$ 797,00 por mês a partir da fatura de 01/04/2028."));
    // Aplicado, sai da tela e do painel; não dá para cancelar
    expect((await linha("eG", agora)).reajuste).toBeNull();
    expect(await erro(srv.acaoDoDono("eG", { acao: "cancelar-reajuste" }, agora, "Edione", enviar))).toBe("Não há reajuste marcado.");
    // Trocar só a forma de pagamento mantém o valor reajustado
    await srv.assinar("eG", { planoId: "pC", forma: "BOLETO" }, agora);
    expect((await assinatura("eG")).valorCentavos).toBe(79700);
  });

  it("cancelar: avisado, o cliente recebe o cancelamento; trocar de plano cancela o marcado", async () => {
    await assinada("eH");
    let agora = quando("2027-06-01");
    await srv.acaoDoDono("eH", { acao: "reajustar", valor: "750", data: "2027-07-01" }, agora, "Edione", enviar);
    expect(enviar).toHaveBeenCalledTimes(1); // na data mínima o aviso já sai na hora
    expect((enviar.mock.calls[0] as unknown as string[])[2]).toBe("Frivo: novo valor da assinatura a partir de 01/07/2027");
    await srv.acaoDoDono("eH", { acao: "cancelar-reajuste" }, agora, "Edione", enviar);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect((enviar.mock.calls[1] as unknown as string[])[2]).toBe("Frivo: reajuste de 01/07/2027 cancelado");
    expect((await assinatura("eH")).reajusteEm).toBeNull();
    expect(await erro(srv.acaoDoDono("eH", { acao: "cancelar-reajuste" }, agora, "Edione", enviar))).toBe("Não há reajuste marcado.");

    agora = quando("2027-06-02");
    await srv.acaoDoDono("eH", { acao: "reajustar", valor: "750", data: "2027-08-01" }, agora, "Edione", enviar);
    await srv.acaoDoDono("eH", { acao: "trocar-plano", planoId: "pE" }, agora, "Edione", enviar);
    const a = await assinatura("eH");
    expect([a.planoId, a.valorCentavos, a.reajusteEm, a.reajusteCentavos]).toEqual(["pE", 39700, null, null]);
    const troca = await prisma.assinaturaFrivoEvento.findFirst({ where: { empresaId: "eH", tipo: "TROCA_PLANO" }, orderBy: { criadoEm: "desc" } });
    expect(troca.descricao).toContain("O reajuste marcado foi cancelado.");
  });

  it("empresa no teste (sem assinar) e isenta não reajustam", async () => {
    const agora = quando("2027-06-01");
    await srv.comecarTeste("eT", "pC", agora);
    expect(await erro(srv.acaoDoDono("eT", { acao: "reajustar", valor: "750", data: "2027-08-01" }, agora, "Edione", enviar)))
      .toBe("A empresa ainda não assinou: o valor sai do plano na hora de assinar.");
    await srv.acaoDoDono("eF", { acao: "isentar" }, agora, "Edione", enviar);
    expect(await erro(srv.acaoDoDono("eF", { acao: "reajustar", valor: "750", data: "2027-08-01" }, agora, "Edione", enviar)))
      .toBe("A empresa é isenta: não há preço a reajustar.");
  });

  it("o Asaas recusou: a marca volta e o próximo cron tenta de novo", async () => {
    let agora = quando("2027-06-03");
    await srv.acaoDoDono("eH", { acao: "reajustar", valor: "450", data: "2027-07-03" }, agora, "Edione", enviar);
    process.env.ASAAS_API_KEY = "chave-ficticia-do-teste";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ errors: [{ description: "Fora do ar" }] }), { status: 500 })));
    try {
      agora = quando("2027-06-26");
      expect(await rj.reajustesDoDia(agora, enviar)).toMatchObject({ reajustesAplicados: 0, falhasReajuste: 1 });
      expect((await assinatura("eH")).reajusteAplicadoEm).toBeNull();
    } finally {
      delete process.env.ASAAS_API_KEY;
      vi.unstubAllGlobals();
    }
    expect(await rj.reajustesDoDia(agora, enviar)).toMatchObject({ reajustesAplicados: 1, falhasReajuste: 0 });
    expect((await assinatura("eH")).valorCentavos).toBe(45000);
  });
});
