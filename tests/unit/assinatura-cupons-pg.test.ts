/**
 * Cupons da assinatura do Frivo em PostgreSQL real (Asaas simulado):
 *
 *  - FUNDADOR: 60 dias de teste NO TOTAL (não 30 + 60), contados do 1º dia do teste; o preço do dia garantido mesmo
 *    que o plano suba antes de assinar; uma vez por CNPJ (o mesmo CNPJ em outro cadastro também não);
 *  - o limite de usos à prova de dois cadastros ao mesmo tempo (vários pedidos juntos: só passa o que cabe);
 *  - o motivo de cada recusa (não encontrado, pausado, vencido, outro plano, primeira contratação);
 *  - % de desconto: o valor que vai ao Asaas já sai com desconto; no fim, o aviso 7 dias antes (uma vez) e a volta ao
 *    preço cheio só nas faturas que vencem a partir do fim;
 *  - o mesmo CNPJ não repete o teste grátis;
 *  - o dono: criar, editar (limite nunca abaixo dos usos), excluir só sem uso, prorrogar o teste, trocar o plano (já
 *    assinada, o valor muda), aplicar cupom, com o histórico e o nome de quem fez; o resumo do painel.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { MSG_CORREIO_SEM_RESPOSTA } from "@/lib/email-provedor";

/** O "R$ " do toLocaleString vem com espaço não separável. */
const nb = (t: string) => t.replace(/R\$ /g, "R$\u00a0");
const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_assinatura_cupons_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));

describe.skipIf(!URL_PG)("cupons da assinatura (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/assinatura/servidor");
  let cup: typeof import("@/lib/assinatura/cupons-servidor");
  let fim: typeof import("@/lib/assinatura/fim-do-desconto");

  const empresa = (id: string, cnpj: string) => ({ id, nome: `Empresa ${id} (fictícia)`, cnpj, email: `${id}@ficticio.exemplo` });
  const quando = (s: string) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(s)); };
  const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const assinatura = (empresaId: string) => prisma.assinaturaFrivo.findUnique({ where: { empresaId } });
  const erro = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as Error).message; } };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    delete process.env.ASAAS_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/assinatura/servidor");
    cup = await import("@/lib/assinatura/cupons-servidor");
    fim = await import("@/lib/assinatura/fim-do-desconto");
    await prisma.planoFrivo.createMany({ data: [
      { id: "pE", ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0 },
      { id: "pC", ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30 },
    ] });
    await prisma.empresa.createMany({ data: [
      empresa("eA", "12.345.678/0001-90"), empresa("eA2", "12345678000190x"), empresa("eB", "98.765.432/0001-10"),
      empresa("eC", "11.222.333/0001-44"), empresa("eD", "22.333.444/0001-55"),
      ...Array.from({ length: 6 }, (_, i) => empresa(`eP${i}`, `33.444.555/000${i}-66`)),
    ] });
    await prisma.usuario.create({ data: { id: "uB", empresaId: "eB", nome: "Ana", email: "ana@b.exemplo", senha: "x", role: "ADMIN" } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { vi.useRealTimers(); });

  it("o dono cria o FUNDADOR; código repetido, limite abaixo dos usos e excluir com uso são recusados", async () => {
    const r = await cup.salvarCupom(null, { codigo: "fundador", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12, limiteUsos: 10 });
    expect(r).toMatchObject({ ok: true, cupom: { codigo: "FUNDADOR", usos: 0, primeiraContratacao: true } });
    expect(await cup.salvarCupom(null, { codigo: "FUNDADOR", diasTeste: 10 })).toEqual({ ok: false, erros: { codigo: "Já existe um cupom com este código." } });
    const sem = await cup.salvarCupom(null, { codigo: "SEMUSO", tipoDesconto: "PERCENTUAL", valorDesconto: 10 });
    await cup.excluirCupom((sem as any).cupom.id);
    expect(await prisma.cupomFrivo.count({ where: { codigo: "SEMUSO" } })).toBe(0);
  });

  it("FUNDADOR no teste: 60 dias no total desde o 1º dia (não 30 + 60), o uso conta e entra no histórico", async () => {
    // A empresa começou o teste de 30 dias em 01/01; usa o cupom em 10/01: o teste vai até 01/03 (60 dias desde 01/01)
    quando("2027-01-01T15:00:00Z");
    await srv.comecarTeste("eA", "pC");
    expect(dia((await assinatura("eA")).testeAte)).toBe("2027-01-30");
    quando("2027-01-10T15:00:00Z");
    const previa = await cup.previaDoCupom("eA", " fundador ");
    expect(previa).toMatchObject({ codigo: "FUNDADOR", resumo: "60 dias de teste no total · preço garantido por 12 meses", aviso: null });
    expect(previa.planos.find((p) => p.planoId === "pC")).toMatchObject({ precoCheioCentavos: 69700, valorCentavos: 69700, testeAte: "2027-03-01", desconto: nb("Preço de R$ 697,00 garantido") });
    await srv.aplicarCupom("eA", "Fundador", "EMPRESA", "Ana");
    const a = await assinatura("eA");
    expect([dia(a.testeDesde), dia(a.testeAte)]).toEqual(["2027-01-01", "2027-03-01"]);
    expect((await prisma.cupomFrivo.findUnique({ where: { codigo: "FUNDADOR" } })).usos).toBe(1);
    const uso = await prisma.cupomFrivoUso.findFirst({ where: { empresaId: "eA" } });
    expect(uso).toMatchObject({ cnpj: "12345678000190", precoTravadoCentavos: 69700, origem: "EMPRESA", diasTeste: 60, meses: 12 });
    const hist = await cup.historicoDaEmpresa("eA");
    expect(hist.map((e) => e.tipo)).toEqual(["CUPOM", "TESTE"]);
    expect(hist[0]).toMatchObject({ autorNome: "Ana", descricao: expect.stringContaining("Teste até 01/03/2027") });
    // Um cupom por empresa; o mesmo CNPJ (outro cadastro, outra grafia) não usa de novo
    expect(await erro(srv.aplicarCupom("eA", "FUNDADOR", "EMPRESA", null))).toBe("A empresa já usa o cupom FUNDADOR. Vale um cupom por empresa.");
    expect(await erro(cup.previaDoCupom("eA2", "FUNDADOR"))).toBe("Este CNPJ já usou o cupom FUNDADOR.");
    // O cupom usado não se exclui, e o limite não fica abaixo dos usos
    const id = (await prisma.cupomFrivo.findUnique({ where: { codigo: "FUNDADOR" } })).id;
    expect(await erro(cup.excluirCupom(id))).toBe("O cupom já foi usado: pause em vez de excluir.");
    expect(await cup.salvarCupom(id, { codigo: "FUNDADOR", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12, limiteUsos: 0 })).toMatchObject({ ok: false });
  });

  it("o mesmo CNPJ não repete o teste grátis", async () => {
    quando("2027-01-10T15:00:00Z");
    expect(await erro(srv.comecarTeste("eA2", "pC"))).toBe(cup.MSG_CNPJ_JA_TESTOU);
  });

  it("preço garantido: o plano sobe antes de assinar e a empresa assina pelo preço do dia do cupom", async () => {
    await prisma.planoFrivo.update({ where: { id: "pC" }, data: { valorCentavos: 79700 } });
    quando("2027-02-20T15:00:00Z");
    await srv.assinar("eA", { planoId: "pC", forma: "PIX" }, new Date(), "Ana");
    const a = await assinatura("eA");
    expect([a.valorCentavos, a.valorCheioCentavos]).toEqual([69700, 69700]);
    // 1ª fatura no último dia do teste (01/03); garantido por 12 meses: até 29/02/2028
    expect(dia(a.precoGarantidoAte)).toBe("2028-02-29");
    expect((await prisma.cobrancaFrivo.findFirst({ where: { empresaId: "eA" } })).valorCentavos).toBe(69700);
    await prisma.planoFrivo.update({ where: { id: "pC" }, data: { valorCentavos: 69700 } });
  });

  it("limite de usos: seis cadastros ao mesmo tempo num cupom de 3 — passam exatamente 3", async () => {
    await cup.salvarCupom(null, { codigo: "TRES", tipoDesconto: "PERCENTUAL", valorDesconto: 10, limiteUsos: 3 });
    quando("2027-01-10T15:00:00Z");
    const resultados = await Promise.allSettled(Array.from({ length: 6 }, (_, i) => srv.comecarTeste(`eP${i}`, "pC", new Date(), "tres")));
    const ok = resultados.filter((r) => r.status === "fulfilled").length;
    const recusas = resultados.filter((r): r is PromiseRejectedResult => r.status === "rejected").map((r) => r.reason.message);
    expect(ok).toBe(3);
    expect(recusas).toEqual(Array(3).fill("O cupom TRES atingiu o limite de 3 empresas."));
    expect((await prisma.cupomFrivo.findUnique({ where: { codigo: "TRES" } })).usos).toBe(3);
    expect(await prisma.cupomFrivoUso.count({ where: { cupom: { codigo: "TRES" } } })).toBe(3);
    // O cupom inválido não começa o teste: as recusadas seguem sem assinatura
    expect(await prisma.assinaturaFrivo.count({ where: { empresaId: { startsWith: "eP" } } })).toBe(3);
  });

  it("o motivo de cada recusa", async () => {
    quando("2027-01-10T15:00:00Z");
    await cup.salvarCupom(null, { codigo: "PAUSADO", diasTeste: 40, pausado: true });
    await cup.salvarCupom(null, { codigo: "VELHO", diasTeste: 40, validoAte: "2027-01-09" });
    await cup.salvarCupom(null, { codigo: "SOESSENCIAL", tipoDesconto: "PERCENTUAL", valorDesconto: 10, planoId: "pE" });
    expect(await erro(cup.previaDoCupom("eC", "NAOEXISTE"))).toBe("Cupom não encontrado. Confira o código.");
    expect(await erro(cup.previaDoCupom("eC", "pausado"))).toBe("O cupom PAUSADO está pausado.");
    expect(await erro(cup.previaDoCupom("eC", "velho"))).toBe("O cupom VELHO venceu em 09/01/2027.");
    expect(await erro(srv.comecarTeste("eC", "pC", new Date(), "soessencial"))).toBe("O cupom SOESSENCIAL vale só para o plano Essencial.");
    const previa = await cup.previaDoCupom("eC", "soessencial");
    expect(previa.planos.find((p) => p.planoId === "pC")?.motivo).toBe("O cupom SOESSENCIAL vale só para o plano Essencial.");
    expect(await assinatura("eC")).toBeNull();
  });

  it("% de desconto: o Asaas recebe o valor com desconto; 7 dias antes do fim, o aviso (uma vez) e a volta ao preço cheio", async () => {
    await cup.salvarCupom(null, { codigo: "VINTE", tipoDesconto: "PERCENTUAL", valorDesconto: 20, meses: 2 });
    quando("2027-01-10T15:00:00Z");
    await srv.assinar("eB", { planoId: "pC", forma: "BOLETO", cupom: "vinte" }, new Date(), "Ana");
    let a = await assinatura("eB");
    // Sem teste: a 1ª fatura vence hoje; o desconto vale nas faturas que vencem antes de 10/03
    expect([a.valorCentavos, a.valorCheioCentavos, dia(a.descontoAte)]).toEqual([55760, 69700, "2027-03-10"]);
    const tela = await srv.telaDaAssinatura("eB");
    expect(tela.assinatura?.cupom).toMatchObject({ codigo: "VINTE", descontoAte: "2027-03-09", valorCheioCentavos: 69700 });
    expect(tela.cobrancas[0].valorCentavos).toBe(55760);
    // As faturas da simulação: a de fevereiro (com desconto) e a de março (já gerada, ainda com desconto)
    await prisma.cobrancaFrivo.createMany({ data: [
      { assinaturaId: a.id, empresaId: "eB", asaasCobrancaId: "sim_pay_fev", valorCentavos: 55760, vencimento: new Date("2027-02-10T00:00:00Z"), forma: "BOLETO" },
      { assinaturaId: a.id, empresaId: "eB", asaasCobrancaId: "sim_pay_mar", valorCentavos: 55760, vencimento: new Date("2027-03-10T00:00:00Z"), forma: "BOLETO" },
    ] });
    expect(fim.textoDoFimDoDesconto({ data: "2027-03-10", valorCentavos: 69700 }, new Date("2027-03-02T15:00:00Z"))).toBeNull();
    expect(fim.textoDoFimDoDesconto({ data: "2027-03-10", valorCentavos: 69700 }, new Date("2027-03-03T15:00:00Z")))
      .toBe(nb("O desconto do cupom termina: a fatura de 10/03/2027 vem com o valor cheio, R$ 697,00."));

    const enviados: string[] = [];
    const enviar = vi.fn(async (_e: string, para: string, assunto: string) => { enviados.push(`${para}|${assunto}`); return { ok: true }; });
    quando("2027-03-02T15:00:00Z"); // 8 dias antes: nada ainda
    expect(await fim.avisarFimDoDesconto(new Date(), enviar)).toEqual({ descontosAvisados: 0, descontosEncerrados: 0, falhasDesconto: 0 });
    quando("2027-03-03T15:00:00Z"); // 7 dias antes, com o correio fora do ar: o preço volta ao cheio e o aviso fica para o dia seguinte
    expect(await fim.avisarFimDoDesconto(new Date(), async () => ({ ok: false, erro: MSG_CORREIO_SEM_RESPOSTA }))).toEqual({ descontosAvisados: 0, descontosEncerrados: 1, falhasDesconto: 0 });
    quando("2027-03-04T15:00:00Z");
    expect(await fim.avisarFimDoDesconto(new Date(), enviar)).toEqual({ descontosAvisados: 1, descontosEncerrados: 0, falhasDesconto: 0 });
    expect(await fim.avisarFimDoDesconto(new Date(), enviar)).toEqual({ descontosAvisados: 0, descontosEncerrados: 0, falhasDesconto: 0 });
    expect(enviados).toEqual(["ana@b.exemplo|Frivo: o desconto do cupom VINTE termina em 09/03/2027"]);
    a = await assinatura("eB");
    expect(a.valorCentavos).toBe(69700);
    const valores = await prisma.cobrancaFrivo.findMany({ where: { empresaId: "eB", asaasCobrancaId: { in: ["sim_pay_fev", "sim_pay_mar"] } }, orderBy: { vencimento: "asc" }, select: { valorCentavos: true } });
    // A de fevereiro (última com desconto) não muda; a de março passa ao preço cheio
    expect(valores.map((v: any) => v.valorCentavos)).toEqual([55760, 69700]);
    expect((await cup.historicoDaEmpresa("eB")).map((e) => e.tipo)).toEqual(["DESCONTO_FIM", "ASSINATURA", "CUPOM"]);
    // Fevereiro pago; trocar a forma de pagamento depois do fim não traz o desconto de volta
    await prisma.cobrancaFrivo.updateMany({ where: { asaasCobrancaId: "sim_pay_fev" }, data: { situacao: "PAGA", pagaEm: new Date("2027-02-10T15:00:00Z") } });
    await srv.assinar("eB", { planoId: "pC", forma: "PIX" });
    expect((await assinatura("eB")).valorCentavos).toBe(69700);
  });

  it("o dono: prorrogar o teste, trocar o plano (já assinada, o valor muda), aplicar cupom, com o histórico", async () => {
    quando("2027-01-10T15:00:00Z");
    await srv.acaoDoDono("eD", { acao: "iniciar-teste", planoId: "pC" }, new Date(), "Dono");
    expect(await erro(srv.acaoDoDono("eD", { acao: "prorrogar", dias: 121 }, new Date(), "Dono"))).toBe("Prorrogue de 1 a 120 dias.");
    await srv.acaoDoDono("eD", { acao: "prorrogar", dias: 15 }, new Date(), "Dono");
    expect(dia((await assinatura("eD")).testeAte)).toBe("2027-02-23");
    // O teste acabou (somente leitura): prorrogar conta de ontem, e a empresa volta a usar hoje
    quando("2027-03-01T15:00:00Z");
    await srv.acaoDoDono("eD", { acao: "prorrogar", dias: 10 }, new Date(), "Dono");
    expect(dia((await assinatura("eD")).testeAte)).toBe("2027-03-10");
    await srv.acaoDoDono("eD", { acao: "trocar-plano", planoId: "pE" }, new Date(), "Dono");
    expect(await assinatura("eD")).toMatchObject({ planoId: "pE", valorCentavos: 39700 });
    await srv.acaoDoDono("eD", { acao: "aplicar-cupom", cupom: "fundador" }, new Date(), "Dono");
    expect((await prisma.cupomFrivoUso.findFirst({ where: { empresaId: "eD" } })).origem).toBe("DONO");
    // Já assinada: trocar o plano muda o valor no Asaas (simulado: as faturas em aberto também)
    await srv.assinar("eD", { planoId: "pE", forma: "PIX" });
    await srv.acaoDoDono("eD", { acao: "trocar-plano", planoId: "pC" }, new Date(), "Dono");
    const a = await assinatura("eD");
    expect([a.planoId, a.valorCentavos]).toEqual(["pC", 69700]);
    expect((await prisma.cobrancaFrivo.findFirst({ where: { empresaId: "eD", situacao: "PENDENTE" } })).valorCentavos).toBe(69700);
    expect(await erro(srv.acaoDoDono("eD", { acao: "prorrogar", dias: 5 }, new Date(), "Dono"))).toMatch(/já escolheu a forma de pagamento/);
    const hist = await cup.historicoDaEmpresa("eD");
    expect(hist.map((e) => e.tipo)).toEqual(["TROCA_PLANO", "ASSINATURA", "CUPOM", "TROCA_PLANO", "PRORROGACAO", "PRORROGACAO", "TESTE"]);
    expect(hist.every((e) => e.autorNome === "Dono" || e.tipo === "ASSINATURA")).toBe(true);
    expect(hist.find((e) => e.tipo === "PRORROGACAO")?.descricao).toBe("Teste prorrogado em 10 dias: até 10/03/2027.");
  });

  it("o resumo do painel: em teste, testes que acabam em 7 dias, assinantes, receita por mês e os cupons", async () => {
    quando("2027-03-03T15:00:00Z");
    const p = await srv.painelDoDono();
    expect(p.resumo.receitaPorMes.map((m) => m.mes)).toEqual(["2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
    expect(p.resumo.receitaPorMes.find((m) => m.mes === "2027-02")?.centavos).toBe(55760);
    // eP0..eP2 em teste até 08/02 (já acabou); eA assinou (1ª fatura em 01/03)
    expect(p.resumo.testesAcabando).toBe(0);
    expect(p.linhas.find((l) => l.empresaId === "eA")).toMatchObject({ cupom: "FUNDADOR", assinou: true });
    expect(p.cupons.map((c) => c.codigo)).toEqual(expect.arrayContaining(["FUNDADOR", "TRES", "VINTE"]));
    quando("2027-02-03T15:00:00Z");
    expect((await srv.painelDoDono()).resumo.testesAcabando).toBe(3);
  });
});
