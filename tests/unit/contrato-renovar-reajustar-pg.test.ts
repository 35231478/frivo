/**
 * 386 (auditoria do Conta Azul): Renovar e Reajustar na mesma gaveta, com percentual avulso, num PostgreSQL real.
 *
 *  - longe do aniversário, o percentual digitado entra como reajuste avulso: valor, itens e previsões do mês atual em
 *    diante; o aniversário seguinte continua valendo; o Desfazer volta tudo;
 *  - com o aniversário em aberto, é ele que se decide com o percentual digitado (o ano não pede reajuste outra vez);
 *  - junto da renovação, na mesma chamada; o que já virou cobrança e a parcela com valor combinado não mudam;
 *  - em lote (Atualizar contratos, linha 370): a prévia da janela é o valor que fica gravado, em cada contrato;
 *  - valor mudou no meio, contrato que pede aceite, sem permissão e outra empresa: recusa, sem gravar.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { partesBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_renovar_reajustar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const EDITA = montarPermissoes({ contratos: ["visualizar", "editar"] });
const como = (permissoes: Permissoes = EDITA, empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: empresaId === "e1" ? "Ana Souza" : "Beto", email: "x@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function reajuste(id: string, corpo: unknown) {
  const mod = await import("@/app/api/contratos/[id]/reajuste/route");
  const req = new NextRequest("http://localhost/api/contratos/x/reajuste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod.POST(req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("386 — Renovar e reajustar com percentual avulso (PostgreSQL real)", () => {
  let prisma: any;
  let desfazivel: (empresaId: string, contratoId: string) => Promise<{ id: string; ano: number | null } | null>;
  const agora = partesBR(new Date());

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ reajusteDesfazivel: desfazivel } = await import("@/lib/contratos/reajuste-server"));
    await import("@/app/api/contratos/[id]/reajuste/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "1" }] });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  // O contrato começou há 18 meses: o aniversário mais perto fica a 6 meses de hoje (nem devido há pouco, nem chegando)
  const mesesAtras = (n: number, dia = 1) => new Date(Date.UTC(agora.ano, agora.mes - n, dia));
  const fim = (meses: number) => new Date(Date.UTC(agora.ano, agora.mes + meses, 0));
  const chave = (d: Date) => d.toISOString().slice(0, 10);
  const criar = (id: string, extra: Record<string, unknown> = {}) => prisma.contrato.create({ data: {
    id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", diaFaturamento: 1,
    valorMensal: 1000, dataInicio: mesesAtras(18), dataFim: fim(4), reajusteAtivo: false,
    itens: { create: [{ descricao: "Manutenção", quantidade: 2, valorUnitario: 300, ordem: 0 }, { descricao: "Plantão", quantidade: 1, valorUnitario: 400, ordem: 1 }] }, ...extra,
  } });
  const previsao = (id: string, contratoId: string, mais: number, extra: Record<string, unknown> = {}) => {
    const d = new Date(Date.UTC(agora.ano, agora.mes + mais, 1));
    return prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", contratoId, refAno: d.getUTCFullYear(), refMes: d.getUTCMonth() + 1, dataVencimento: d, numero: id, descricao: "Mensalidade", valor: 1000, status: "PREVISTO", ...extra } });
  };
  const valorDe = async (id: string) => Number((await prisma.contrato.findUnique({ where: { id }, select: { valorMensal: true } })).valorMensal);
  const conta = async (id: string) => Number((await prisma.contaReceber.findUnique({ where: { id }, select: { valor: true } })).valor);
  async function renovar(id: string, corpo: unknown) {
    const mod = await import("@/app/api/contratos/[id]/renovacao/route");
    const req = new NextRequest("http://localhost/api/contratos/x/renovacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const res: Response = await mod.POST(req, { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const PCT = { indice: "PERCENTUAL_FIXO", percentual: 10, valorEsperado: 1000 };

  beforeEach(async () => {
    await prisma.contaReceber.deleteMany({});
    await prisma.reajusteContrato.deleteMany({});
    await prisma.contrato.deleteMany({});
    como();
  });

  it("avulso: valor, itens e previsões do mês em diante; o cobrado não muda; sem aniversário decidido; Desfazer volta tudo", async () => {
    await criar("ct1");
    await previsao("p0", "ct1", 0, { status: "A_RECEBER" });
    await previsao("p1", "ct1", 1); await previsao("p2", "ct1", 2);
    const r = await reajuste("ct1", { acao: "PERCENTUAL", ...PCT });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.texto).toContain("Reajuste de 10% aplicado");
    expect(await valorDe("ct1")).toBe(1100);
    const itens = await prisma.contratoItem.findMany({ where: { contratoId: "ct1" }, orderBy: { ordem: "asc" } });
    expect(itens.map((i: any) => Number(i.valorUnitario))).toEqual([330, 440]);
    expect([await conta("p0"), await conta("p1"), await conta("p2")]).toEqual([1000, 1100, 1100]);
    const h = await prisma.reajusteContrato.findMany({ where: { contratoId: "ct1" } });
    expect(h.map((x: any) => [x.situacao, x.anoReferencia, Number(x.percentual), x.usuarioId])).toEqual([["APLICADO", null, 10, "uA"]]);

    expect(await desfazivel("e1", "ct1")).toEqual({ id: h[0].id, ano: null });
    const d = await reajuste("ct1", { acao: "DESFAZER", ano: null });
    expect(d.status, JSON.stringify(d.json)).toBe(200);
    expect(d.json.texto).toMatch(/^Reajuste desfeito: o contrato volta a R\$\s?1\.000,00\.$/);
    expect(await valorDe("ct1")).toBe(1000);
    expect([await conta("p0"), await conta("p1"), await conta("p2")]).toEqual([1000, 1000, 1000]);
    expect((await prisma.contratoItem.findMany({ where: { contratoId: "ct1" }, orderBy: { ordem: "asc" } })).map((i: any) => Number(i.valorUnitario))).toEqual([300, 400]);
    expect(await desfazivel("e1", "ct1")).toBeNull();
  });

  it("com o aniversário em aberto, o percentual digitado decide aquele ano: não pede outra vez", async () => {
    // Começou há 12 meses: o aniversário é este mês
    await criar("ct2", { dataInicio: mesesAtras(12), reajusteAtivo: true, reajusteIndice: "IPCA", reajustePercentual: null });
    const r = await reajuste("ct2", { acao: "PERCENTUAL", ...PCT, indice: "IPCA", percentual: 4.5 });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await valorDe("ct2")).toBe(1045);
    const h = await prisma.reajusteContrato.findFirst({ where: { contratoId: "ct2" } });
    expect([h.anoReferencia, h.mesReferencia, h.indice]).toEqual([agora.ano, agora.mes + 1, "IPCA"]);
    const { listarReajustes } = await import("@/lib/contratos/reajuste-server");
    expect((await listarReajustes("e1")).filter((l) => l.contratoId === "ct2")).toEqual([]);
  });

  it("índice negativo: o valor, os itens e as previsões diminuem; com a renovação também; Desfazer volta", async () => {
    await criar("ct7");
    await previsao("n0", "ct7", 0, { status: "A_RECEBER" }); await previsao("n1", "ct7", 1);
    const r = await reajuste("ct7", { acao: "PERCENTUAL", indice: "IGPM", percentual: -3.32, valorEsperado: 1000 });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.texto.replace(/\s/g, " ")).toContain("Reajuste de -3,32% aplicado: R$ 1.000,00 → R$ 966,80.");
    expect([await valorDe("ct7"), await conta("n0"), await conta("n1")]).toEqual([966.8, 1000, 966.8]);
    const itens = await prisma.contratoItem.findMany({ where: { contratoId: "ct7" } });
    expect(Math.round(itens.reduce((t: number, i: any) => t + Number(i.quantidade) * Number(i.valorUnitario), 0) * 100)).toBe(96680);
    expect((await reajuste("ct7", { acao: "DESFAZER", ano: null })).status).toBe(200);
    expect([await valorDe("ct7"), await conta("n1")]).toEqual([1000, 1000]);
    const n = await renovar("ct7", { fimNovo: chave(fim(16)), fimEsperado: chave(fim(4)), reajuste: { indice: "IGPM", percentual: -3.32, valorEsperado: 1000 } });
    expect(n.status, JSON.stringify(n.json)).toBe(200);
    expect(await valorDe("ct7")).toBe(966.8);
  });

  it("junto da renovação: a vigência nova, as previsões novas já no valor novo e o texto no histórico", async () => {
    await criar("ct3");
    await previsao("q1", "ct3", 1);
    const novo = chave(fim(16));
    const r = await renovar("ct3", { fimNovo: novo, fimEsperado: chave(fim(4)), reajuste: PCT });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.reajuste.texto).toContain("Reajuste de 10% aplicado");
    const c = await prisma.contrato.findUnique({ where: { id: "ct3" } });
    expect([chave(c.dataFim), Number(c.valorMensal)]).toEqual([novo, 1100]);
    expect(await conta("q1")).toBe(1000); // mês que falta da vigência antiga
    const abertas = await prisma.contaReceber.findMany({ where: { contratoId: "ct3", status: "PREVISTO" }, select: { valor: true, refAno: true, refMes: true } });
    const nova = referencia(4), ehNova = (x: any) => x.refAno * 12 + x.refMes >= nova.ano * 12 + nova.mes;
    expect(new Set(abertas.filter(ehNova).map((x: any) => Number(x.valor)))).toEqual(new Set([1100]));
    expect(new Set(abertas.filter((x: any) => !ehNova(x)).map((x: any) => Number(x.valor)))).toEqual(new Set([1000]));
    const hist = await prisma.contratoHistoricoStatus.findFirst({ where: { contratoId: "ct3" } });
    expect(hist.motivo).toContain("Reajuste de 10% aplicado");
  });

  const referencia = (mais: number) => { const d = new Date(Date.UTC(agora.ano, agora.mes + mais, 1)); return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }; };

  it("sem reajuste previsto, no último mês da vigência: a mensalidade deste mês fica no valor antigo e a vigência nova entra com o novo", async () => {
    // O contrato que nasce da proposta: 12 meses, sem reajuste anual ligado, renovado antes de terminar
    await criar("ct8", { dataInicio: mesesAtras(11), dataFim: fim(1) });
    await previsao("u0", "ct8", 0);
    const rota = await import("@/app/api/contratos/renovacao/route");
    const { planoDeAtualizacao } = await import("@/lib/contratos/atualizar");
    const vigencias = await (await rota.GET(new NextRequest("http://localhost/api/contratos/renovacao?ids=ct8"))).json();
    const { linhas } = planoDeAtualizacao([{ id: "ct8", numero: "", cliente: "" }], { reajustes: [], vigencias, renovarMeses: 12, reajustar: true, informado: { indice: "IPCA", percentual: 10 } });
    expect(linhas[0].informado!.aniversario).toEqual(referencia(1));
    const r = await renovar("ct8", { fimNovo: chave(fim(13)), fimEsperado: chave(fim(1)), reajuste: PCT });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect([await valorDe("ct8"), await conta("u0")]).toEqual([1100, 1000]);
    const novas = await prisma.contaReceber.findMany({ where: { contratoId: "ct8", status: "PREVISTO", id: { not: "u0" } }, select: { valor: true } });
    expect(novas.map((x: any) => Number(x.valor))).toEqual(Array(12).fill(1100));
    const h = await prisma.reajusteContrato.findFirst({ where: { contratoId: "ct8" } });
    expect({ ano: h.anoReferencia, mes: h.mesReferencia }).toEqual(referencia(1));
  });

  it("renovado com reajuste e com o plano terminando na vigência antiga: o aviso do plano aparece; renovado o plano, some, e o valor não muda", async () => {
    const { planosDoContrato } = await import("@/lib/contratos/ficha-server"), { visitasParadas } = await import("@/lib/contratos/locais"), { renovarPmoc } = await import("@/lib/pmoc-renovacao-server");
    const { permissoesTotais } = await import("@/lib/permissoes");
    await prisma.unidade.upsert({ where: { id: "un1" }, update: {}, create: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await criar("ct10", { dataInicio: mesesAtras(11), dataFim: fim(1), unidades: { create: [{ unidadeId: "un1" }] } });
    await previsao("w0", "ct10", 0);
    await prisma.pmoc.create({ data: { id: "pl1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "Plano da sede", status: "PUBLICADO", contratoId: "ct10", dataInicio: mesesAtras(11), dataExpiracao: fim(1) } });
    const aviso = async () => {
      const c = await prisma.contrato.findUnique({ where: { id: "ct10" }, include: { unidades: true } });
      const p = (await planosDoContrato({ permissoes: permissoesTotais(), role: "ADMIN", empresaId: "e1" }, { ...c, recorrencia: false, recorrenciasLocais: [] } as never))!;
      return visitasParadas(p.planos.map((x: any) => ({ unidadeId: x.unidadeId, dataExpiracao: chave(x.dataExpiracao) })), { status: c.status, dataFim: chave(c.dataFim), locais: p.locaisIds }, chave(new Date()));
    };
    expect(await aviso()).toBeNull(); // o plano termina com o contrato
    expect((await renovar("ct10", { fimNovo: chave(fim(13)), fimEsperado: chave(fim(1)), reajuste: PCT })).status).toBe(200);
    const valores = async () => [await valorDe("ct10"), await conta("w0"), await prisma.contaReceber.count({ where: { contratoId: "ct10" } })];
    expect([await aviso(), await valores()]).toEqual([{ locais: 1, desde: chave(fim(1)) }, [1100, 1000, 13]]);
    expect(await renovarPmoc("pl1", { empresaId: "e1", usuarioId: "uA" }, { nome: "Plano da sede", dataInicio: chave(mesesAtras(-1)), dataExpiracao: chave(fim(13)) })).toBeTruthy();
    expect([await aviso(), await valores()]).toEqual([null, [1100, 1000, 13]]);
    await prisma.pmoc.deleteMany({});
  });

  it("do 2º ano em diante, renovado meses antes do fim: o valor novo começa na primeira cobrança da vigência nova", async () => {
    await criar("ct9"); // começou há 18 meses e termina no fim do 4º mês à frente
    for (let i = 0; i < 4; i++) await previsao(`k${i}`, "ct9", i);
    const r = await renovar("ct9", { fimNovo: chave(fim(16)), fimEsperado: chave(fim(4)), reajuste: PCT });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const { textoCompetencia } = await import("@/lib/contratos/reajuste");
    expect(r.json.reajuste.texto).toContain(`Vale a partir da cobrança de ${textoCompetencia(referencia(4))}.`);
    expect(await valorDe("ct9")).toBe(1100);
    for (let i = 0; i < 4; i++) expect(await conta(`k${i}`), `k${i}`).toBe(1000);
    const novas = await prisma.contaReceber.findMany({ where: { contratoId: "ct9", status: "PREVISTO", id: { notIn: ["k0", "k1", "k2", "k3"] } }, select: { valor: true } });
    expect(new Set(novas.map((x: any) => Number(x.valor)))).toEqual(new Set([1100]));
    // Sem a parcela prevista, o mês que falta da vigência antiga ainda sai no valor antigo, na fatura e no que volta
    const { valoresVigentes } = await import("@/lib/contratos/valor-parcela-server");
    const vigente = await valoresVigentes(prisma, [{ id: "ct9", valorMensal: 1100 }]);
    const no = (n: number) => { const c = referencia(n); return vigente("ct9", c.ano, c.mes); };
    expect([no(0), no(3), no(4), no(8)]).toEqual([1000, 1000, 1100, 1100]);
    // Cobrar um mês da vigência antiga depois de renovar não impede desfazer; cobrar a nova, sim
    await prisma.contaReceber.update({ where: { id: "k0" }, data: { status: "A_RECEBER" } });
    expect(await desfazivel("e1", "ct9")).not.toBeNull();
    const nova = await prisma.contaReceber.findFirst({ where: { contratoId: "ct9", refAno: referencia(4).ano, refMes: referencia(4).mes } });
    await prisma.contaReceber.update({ where: { id: nova.id }, data: { status: "A_RECEBER" } });
    expect(await desfazivel("e1", "ct9")).toBeNull();
    await prisma.contaReceber.update({ where: { id: nova.id }, data: { status: "PREVISTO" } });
    expect((await reajuste("ct9", { acao: "DESFAZER", ano: null })).status).toBe(200);
    expect([await valorDe("ct9"), await conta(nova.id), await conta("k3")]).toEqual([1000, 1000, 1000]);
  });

  it("o aniversário que chega até a vigência nova já fica decidido, e a janela diz a mesma cobrança", async () => {
    await criar("ct10", { dataInicio: mesesAtras(20), dataFim: fim(4), reajusteAtivo: true, reajusteIndice: "IPCA" }); // 24 meses no 4º mês à frente
    await previsao("j0", "ct10", 0);
    const rota = await import("@/app/api/contratos/renovacao/route");
    const { planoDeAtualizacao } = await import("@/lib/contratos/atualizar");
    const vigencias = await (await rota.GET(new NextRequest("http://localhost/api/contratos/renovacao?ids=ct10"))).json();
    const { linhas } = planoDeAtualizacao([{ id: "ct10", numero: "", cliente: "" }], { reajustes: [], vigencias, renovarMeses: 12, reajustar: true, informado: { indice: "IPCA", percentual: 10 } });
    // O do ano passado ficou sem decisão: é ele que se decide, e vale também pelo que chega com a vigência nova
    expect([linhas[0].valeDesde, linhas[0].informado!.aniversario]).toEqual([referencia(4), referencia(-8)]);
    expect((await renovar("ct10", { fimNovo: chave(fim(16)), fimEsperado: chave(fim(4)), reajuste: { ...PCT, indice: "IPCA" } })).status).toBe(200);
    const h = await prisma.reajusteContrato.findFirst({ where: { contratoId: "ct10" } });
    expect({ ano: h.anoReferencia, mes: h.mesReferencia }).toEqual(referencia(-8));
    expect(await conta("j0")).toBe(1000);
    const { listarReajustes } = await import("@/lib/contratos/reajuste-server");
    for (const n of [0, 4, 5]) expect(await listarReajustes("e1", new Date(Date.UTC(agora.ano, agora.mes + n, 10, 15))), `mês ${n}`).toEqual([]);
    expect(await listarReajustes("e1", new Date(Date.UTC(agora.ano, agora.mes + 16, 10, 15)))).toHaveLength(1);
  });

  it("com menos de 12 meses de contrato, o percentual digitado vale do primeiro aniversário em diante", async () => {
    await criar("ct9", { dataInicio: mesesAtras(7), dataFim: null });
    await previsao("v4", "ct9", 4); await previsao("v5", "ct9", 5);
    const r = await reajuste("ct9", { acao: "PERCENTUAL", ...PCT });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect([await conta("v4"), await conta("v5")]).toEqual([1000, 1100]);
  });

  it("370, em lote: a prévia de cada contrato é o valor gravado, no contrato e nas previsões; quem não pode fica de fora, com o motivo", async () => {
    await criar("l1");
    await criar("l2", { reajusteAtivo: true, reajusteIndice: "IGPM", dataInicio: mesesAtras(12) }); // o aniversário é este mês
    await criar("l3", { valorMensal: 99.99, dataFim: null, itens: { create: [{ descricao: "Visita", quantidade: 3, valorUnitario: 33.33, ordem: 0 }] } });
    await criar("l4", { reajusteExigeAceite: true });
    await criar("l5", { dataFim: fim(-1) }); // a vigência já terminou
    await previsao("l1c", "l1", 0, { status: "A_RECEBER" }); await previsao("l1p", "l1", 1); await previsao("l2p", "l2", 1); await previsao("l3p", "l3", 1, { valor: 99.99 });
    const ids = ["l1", "l2", "l3", "l4", "l5"];
    const rota = await import("@/app/api/contratos/renovacao/route");
    const { planoDeAtualizacao } = await import("@/lib/contratos/atualizar");
    const ler = async () => (await (await rota.GET(new NextRequest(`http://localhost/api/contratos/renovacao?ids=${ids.join(",")}`))).json()) as any[];
    const vigencias = await ler();
    const informado = { indice: "IPCA", percentual: 4.5 };
    const plano = (renovarMeses: number | null) => planoDeAtualizacao(ids.map((id) => ({ id, numero: "", cliente: "" })), { reajustes: [], vigencias, renovarMeses, reajustar: true, informado });
    const { linhas, fora } = plano(null);
    expect(linhas.map((l) => l.contrato.id)).toEqual(["l1", "l2", "l3"]);
    expect(linhas[1].informado!.aniversario).toEqual({ ano: agora.ano, mes: agora.mes + 1 });
    expect(linhas[1].aviso).toBe("Índice do contrato: IGP-M");
    expect(fora.map((f) => [f.contrato.id, f.motivo])).toEqual([["l4", expect.stringContaining("aceite do cliente")], ["l5", expect.stringContaining("renove junto")]]);

    for (const l of linhas) {
      const x = l.informado!;
      const r = await reajuste(l.contrato.id, { acao: "PERCENTUAL", indice: x.indice, percentual: x.percentual, valorEsperado: x.valorAtual });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await valorDe(l.contrato.id), l.contrato.id).toBe(x.valorNovo);
    }
    expect([await conta("l1c"), await conta("l1p"), await conta("l2p"), await conta("l3p")]).toEqual([1000, 1045, 1045, linhas[2].informado!.valorNovo]);
    // Repetir o mesmo pedido (outra aba, clique dobrado) não reajusta duas vezes
    expect((await reajuste("l1", { acao: "PERCENTUAL", ...informado, valorEsperado: 1000 })).status).toBe(409);
    expect(await valorDe("l1")).toBe(1045);
    expect([await valorDe("l4"), await valorDe("l5")]).toEqual([1000, 1000]);

    // O que terminava antes entra quando renova junto
    const l5 = plano(12).linhas.find((l) => l.contrato.id === "l5")!;
    const r5 = await renovar("l5", { fimNovo: l5.renovacao!.fimNovo, fimEsperado: l5.renovacao!.fim, reajuste: { ...informado, valorEsperado: l5.informado!.valorAtual } });
    expect([r5.status, r5.json.reajuste.erro]).toEqual([200, undefined]);
    expect(await valorDe("l5")).toBe(l5.informado!.valorNovo);
    // Outra empresa não lê a base de ninguém
    como(EDITA, "e2");
    expect(await ler()).toEqual([]);
  });

  it("recusas: o valor mudou, pede aceite, encerrado, percentual inválido, sem permissão e outra empresa; nada gravado", async () => {
    await criar("ct4"); await criar("ct5", { reajusteExigeAceite: true }); await criar("ct6", { status: "ENCERRADO" });
    const p = { acao: "PERCENTUAL", ...PCT };
    const mudou = await reajuste("ct4", { ...p, valorEsperado: 900 });
    expect([mudou.status, mudou.json.erro]).toEqual([409, expect.stringContaining("O valor do contrato mudou")]);
    const aceite = await reajuste("ct5", p);
    expect([aceite.status, aceite.json.erro]).toEqual([409, expect.stringContaining("aceite do cliente")]);
    expect((await reajuste("ct6", p)).status).toBe(409);
    expect((await reajuste("ct4", { ...p, percentual: 0 })).status).toBe(400);
    expect((await reajuste("ct4", { ...p, percentual: 120 })).status).toBe(400);
    expect((await reajuste("ct4", { ...p, percentual: -100 })).status).toBe(400);
    como(montarPermissoes({ contratos: ["visualizar"] }));
    expect((await reajuste("ct4", p)).status).toBe(403);
    como(EDITA, "e2");
    expect((await reajuste("ct4", p)).status).toBe(404);
    expect(await prisma.reajusteContrato.count()).toBe(0);
    expect([await valorDe("ct4"), await valorDe("ct5"), await valorDe("ct6")]).toEqual([1000, 1000, 1000]);
  });
});
