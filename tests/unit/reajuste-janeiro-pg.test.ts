/**
 * JANEIRO, MÊS DE REAJUSTE: 39 contratos fictícios, com o relógio simulado de 23/12/2026 a fevereiro de 2027, num
 * PostgreSQL real (schema descartável). Prova, nesta ordem:
 *  - quem faz aniversário em janeiro (qualquer índice, e o sem reajuste no cadastro) e o que falta em cada um;
 *  - o percentual do índice em lote; a prévia é o valor que fica gravado, centavo a centavo;
 *  - a carta (PDF e e-mail) e o aceite de quem pede; aplicar só nos marcados; nada aplica sozinho;
 *  - dezembro cobra o valor antigo e janeiro o novo (Faturar o mês e rotina), sem retroativo sozinho;
 *  - Desfazer volta igual (itens, desconto, previsões), enquanto nenhuma cobrança saiu com o valor novo.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/reajuste-janeiro-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { CASOS, criarContratosDeJaneiro } from "./helpers/empresa-reajuste-janeiro";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_reaj_janeiro_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const emails = vi.hoisted(() => ({ lista: [] as any[], ok: true }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  enviarEmail: vi.fn(async (empresaId: string, p: any) => { emails.lista.push({ empresaId, ...p }); return emails.ok ? { ok: true } : { ok: false, erro: "E-mail não configurado ou inativo." }; }),
}));
const T = (s: string) => new Date(`${s}T15:00:00.000Z`);
const ANA = { id: "u", nome: "Ana Souza" };

describe.skipIf(!URL_PG)("reajuste de janeiro: 39 contratos (PostgreSQL real, relógio simulado)", () => {
  let prisma: any, S: typeof import("@/lib/contratos/reajuste-server"), P: typeof import("@/lib/contratos/reajuste-preparo-server"), F: typeof import("@/lib/financeiro-server"), M: typeof import("@/lib/faturamento/medicao-contrato-server");
  const lista = async () => new Map((await S.listarReajustes("e1")).map((l) => [l.contratoId, l]));
  const linha = async (id: string) => (await lista()).get(id)!;
  const aplicar = async (id: string) => {
    const l = await linha(id);
    return S.decidirReajuste("e1", id, { acao: "APLICAR", ano: 2027, valorEsperado: l.valorAtual, valorNovoEsperado: l.valorNovo }, ANA.id);
  };
  const erro = (p: Promise<unknown>) => p.then(() => "passou", (e: Error) => e.message.replace(/\u00a0/g, " "));
  /** O valor de cada parcela de dez/2026 a abr/2027 */
  const parcelas = async (id: string) => Object.fromEntries((await prisma.contaReceber.findMany({
    where: { contratoId: id, OR: [{ refAno: 2026, refMes: 12 }, { refAno: 2027, refMes: { lte: 4 } }] }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }],
  })).map((c: any) => [`${c.refMes}/${c.refAno}`, Number(c.valor)]));
  const contrato = async (id: string) => {
    const c = await prisma.contrato.findUnique({ where: { id }, include: { itens: { orderBy: { ordem: "asc" } } } });
    return { valor: Number(c.valorMensal), desconto: c.desconto == null ? null : Number(c.desconto), itens: c.itens.map((i: any) => [i.descricao, Number(i.quantidade), Number(i.valorUnitario)]) };
  };
  /** A fatura do mês de um contrato, como o Faturar o mês monta e grava */
  const faturar = async (id: string, ano: number, mes: number) => {
    const c = await prisma.contrato.findUniqueOrThrow({ where: { id }, include: { cliente: true } });
    const r = await M.gerarMedicaoDeContratos({ empresaId: "e1", cliente: c.cliente, contratos: [c], ano, mes, porContrato: true } as any);
    if (r.status !== "criada") throw new Error(r.status);
    return { id: r.medicao.id, valor: Number((await prisma.medicao.findUnique({ where: { id: r.medicao.id } })).valorTotal) };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    [S, P, F, M] = await Promise.all([import("@/lib/contratos/reajuste-server"), import("@/lib/contratos/reajuste-preparo-server"), import("@/lib/financeiro-server"), import("@/lib/faturamento/medicao-contrato-server")]);
    vi.useFakeTimers({ toFake: ["Date"], now: T("2026-12-23") });
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Modelo Ltda", cnpj: "12345678000190", email: "e@x.com", cidade: "Campinas" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u", empresaId: "e1", nome: ANA.nome, email: "ana@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: Array.from({ length: 13 }, (_, i) => ({ id: `c${i}`, empresaId: "e1", nome: `Cliente ${i + 1}`, cpfCnpj: `1122233300${String(i).padStart(4, "0")}`, email: i === 12 ? null : `cliente${i}@x.com` })) });
    const ids = await criarContratosDeJaneiro(prisma, { empresaId: "e1", clienteIds: Array.from({ length: 13 }, (_, i) => `c${i}`) });
    for (const id of ids) await F.gerarPrevisaoContratoContasReceber(id, "u");
    // Um valor combinado só para fevereiro (D2, "apenas esta parcela")
    const fev = await prisma.contaReceber.findFirst({ where: { contratoId: "combinado", refAno: 2027, refMes: 2 } });
    const { valorSoNaParcela } = await import("@/lib/contratos/valor-contrato-server");
    await valorSoNaParcela(prisma, { empresaId: "e1", contratoNumero: "CT", parcela: { id: fev.id, valor: 1000 } as any, valor: 700, usuarioId: "u" });
  }, 240_000);
  afterAll(async () => {
    vi.useRealTimers();
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("23/12: a lista traz os 28 aniversários de janeiro, de qualquer índice, sem o contrato Sem reajuste, e o que falta em cada um", async () => {
    expect(CASOS).toHaveLength(39);
    const l = await lista();
    expect([...l.keys()].sort()).toEqual(CASOS.map((c) => c.id).filter((id) => !/^outro|^novo$|^semregra/.test(id)).sort());
    expect([...l.values()].every((x) => x.situacao === "EM_BREVE" && x.aniversario.ano === 2027 && x.aniversario.mes === 1)).toBe(true);
    const falta = (f: unknown) => [...l.values()].filter((x) => x.falta === f).length;
    // 8 IPCA + 4 IGP-M + 3 INPC + o que pede aceite: 16 sem percentual; 1 termina antes; 11 já podem
    expect([falta("PERCENTUAL"), falta("RENOVACAO"), falta(null), [...l.values()].filter((x) => x.aplicavel).length]).toEqual([16, 1, 11, 11]);
    expect(l.get("termina")).toMatchObject({ falta: "RENOVACAO", valeDesde: null, aplicavel: false });
    // Período anterior: a cobrança de janeiro é de dezembro; o valor novo entra na de fevereiro
    expect(l.get("anterior")!.valeDesde).toEqual({ ano: 2027, mes: 2 });
    expect(l.get("jan16")!.valeDesde).toEqual({ ano: 2027, mes: 1 });
    // Antes do aniversário não toca o sino; e outra empresa não vê nada
    expect(await S.contarReajustesPendentes("e1")).toBe(0);
    expect(await S.listarReajustes("e2")).toEqual([]);
  });

  it("percentual do índice em lote: a prévia aparece e nada é aplicado; um que não pode não segura os outros", async () => {
    const ipca = CASOS.filter((c) => c.dados.reajusteIndice === "IPCA" && c.id !== "novo" && !c.id.startsWith("outro")).map((c) => ({ id: c.id, ano: 2027 }));
    const r = await P.informarPercentual("e1", { contratos: [...ipca, { id: "outro1", ano: 2027 }], indice: "IPCA", percentual: 4.46, ligar: false });
    expect(r.feitos).toBe(9);
    expect(r.falhas).toHaveLength(1);
    await P.informarPercentual("e1", { contratos: ["jan09", "jan10", "jan11", "jan12"].map((id) => ({ id, ano: 2027 })), indice: "IGPM", percentual: 6.5, ligar: false });
    await P.informarPercentual("e1", { contratos: ["jan13", "jan14", "jan15"].map((id) => ({ id, ano: 2027 })), indice: "INPC", percentual: 4.18, ligar: false });
    expect(await linha("jan01")).toMatchObject({ indice: "IPCA", percentual: 4.46, valorAtual: 1000, valorNovo: 1044.6, falta: null, aplicavel: true });
    expect((await contrato("jan01")).valor).toBe(1000);
    expect(await prisma.reajusteContrato.count()).toBe(0);
    // Sem reajuste no cadastro: não está em aberto, então não recebe percentual; ligado no contrato, volta à lista
    expect((await P.informarPercentual("e1", { contratos: [{ id: "semregra", ano: 2027 }], indice: "IPCA", percentual: 4.46, ligar: true })).feitos).toBe(0);
    await prisma.contrato.update({ where: { id: "semregra" }, data: { reajusteAtivo: true, reajusteIndice: "IPCA" } });
    expect(await linha("semregra")).toMatchObject({ semRegra: false, falta: "PERCENTUAL" });
    await P.informarPercentual("e1", { contratos: [{ id: "semregra", ano: 2027 }], indice: "IPCA", percentual: 4.46, ligar: true });
    expect(await linha("semregra")).toMatchObject({ percentual: 4.46, aplicavel: true });
    expect(await prisma.contrato.findUnique({ where: { id: "semregra" }, select: { reajusteAtivo: true, reajusteIndice: true, valorMensal: true } })).toMatchObject({ reajusteAtivo: true, reajusteIndice: "IPCA" });
    // Índice de 12 meses negativo: a prévia diminui e o contrato continua como está até aplicar
    await P.informarPercentual("e1", { contratos: [{ id: "jan13", ano: 2027 }], indice: "INPC", percentual: -3.32, ligar: false });
    expect(await linha("jan13")).toMatchObject({ percentual: -3.32, valorAtual: 2644, valorNovo: 2556.22, falta: null, aplicavel: true });
    await P.informarPercentual("e1", { contratos: [{ id: "jan13", ano: 2027 }], indice: "INPC", percentual: 4.18, ligar: false });
    // Outra empresa não alcança
    expect((await P.informarPercentual("e2", { contratos: [{ id: "jan01", ano: 2027 }], indice: "IPCA", percentual: 50, ligar: false })).feitos).toBe(0);
  });

  it("carta: um PDF com uma folha por contrato marcado e um e-mail por cliente; fica registrado", async () => {
    const pdf = await P.gerarCartas("e1", ["jan01", "aceite", "itens"], ANA);
    expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(3);
    expect(pdf.nomeArquivo).toBe("Cartas de reajuste (3).pdf");
    expect((await linha("jan01")).carta).toMatchObject({ email: null });
    // "jan13" é do cliente sem e-mail: não segura os outros
    const r = await P.enviarCartas("e1", ["jan02", "jan13"], ANA);
    expect(r).toMatchObject({ feitos: 1, falhas: [{ erro: "O cliente está sem e-mail no cadastro." }] });
    expect(emails.lista).toHaveLength(1);
    expect(emails.lista[0]).toMatchObject({ empresaId: "e1", tipo: "CARTA_REAJUSTE", para: ["cliente1@x.com"], variaveis: { indice_reajuste: "IPCA", percentual_reajuste: "4,46%", mes_referencia: "jan/2027" } });
    expect(emails.lista[0].anexos).toHaveLength(1);
    expect((await linha("jan02")).carta).toMatchObject({ email: "cliente1@x.com" });
    // O e-mail que não saiu não conta como enviado
    emails.ok = false;
    expect((await P.enviarCartas("e1", ["jan03"], ANA)).falhas[0].erro).toBe("E-mail não configurado ou inativo.");
    emails.ok = true;
    expect((await linha("jan03")).carta).toBeNull();
    expect(await erro(P.gerarCartas("e2", ["jan01"], ANA))).toMatch(/informe o percentual antes/);
  });

  it("aceite: sem ele não aplica; vale só para o valor que mostrava; data futura não entra", async () => {
    expect(await linha("aceite")).toMatchObject({ falta: "ACEITE", aplicavel: false, exigeAceite: true });
    expect(await erro(aplicar("aceite"))).toBe("Este contrato pede o aceite do cliente: registre o aceite antes de aplicar.");
    expect(await erro(P.registrarAceite("e1", "aceite", { ano: 2027, aceite: { nome: "Carlos Lima", em: "2026-12-24" } }, ANA))).toBe("A data do aceite não pode ser depois de hoje. Informe hoje ou um dia anterior.");
    expect(await erro(P.registrarAceite("e1", "jan01", { ano: 2027, aceite: { nome: "Carlos Lima", em: "2026-12-22" } }, ANA))).toBe("Este contrato não pede o aceite do cliente.");
    await P.registrarAceite("e1", "aceite", { ano: 2027, aceite: { nome: "Carlos Lima", em: "2026-12-22" } }, ANA);
    expect(await linha("aceite")).toMatchObject({ falta: null, aplicavel: true, aceite: { em: "2026-12-22", nome: "Carlos Lima" } });
    // Mudou o percentual: o aceite era de outro valor
    await P.informarPercentual("e1", { contratos: [{ id: "aceite", ano: 2027 }], indice: "IPCA", percentual: 5, ligar: false });
    expect(await linha("aceite")).toMatchObject({ falta: "ACEITE", aceite: null, carta: null });
    await P.registrarAceite("e1", "aceite", { ano: 2027, aceite: { nome: "Carlos Lima", em: "2026-12-23" } }, ANA);
  });

  it("aplicar em dezembro, só nos marcados: a prévia é o valor gravado; dezembro fica no antigo e janeiro sai no novo", async () => {
    const antes = await lista();
    const marcados = ["jan01", "jan09", "jan16", "itens", "desconto", "aceite", "semregra", "combinado", "anterior", "trimestral"];
    for (const id of marcados) {
      const previa = antes.get(id)!;
      const r = await aplicar(id);
      expect([id, (r as any).valorNovo]).toEqual([id, previa.valorNovo]);
      expect((await contrato(id)).valor).toBe(previa.valorNovo);
    }
    // Quem não foi marcado continua como estava
    expect((await contrato("jan02")).valor).toBe(1137);
    expect(await prisma.reajusteContrato.count({ where: { situacao: "APLICADO" } })).toBe(marcados.length);
    expect(await parcelas("jan16")).toEqual({ "12/2026": 3055, "1/2027": 3207.75, "2/2027": 3207.75, "3/2027": 3207.75, "4/2027": 3207.75 });
    // A parcela combinada só para fevereiro fica como está
    expect(await parcelas("combinado")).toEqual({ "12/2026": 1000, "1/2027": 1050, "2/2027": 700, "3/2027": 1050, "4/2027": 1050 });
    // Período anterior: a de janeiro ("Ref. 12/2026") é do valor antigo
    expect(await parcelas("anterior")).toEqual({ "12/2026": 1000, "1/2027": 1000, "2/2027": 1050, "3/2027": 1050, "4/2027": 1050 });
    expect(await parcelas("trimestral")).toEqual({ "1/2027": 3150, "4/2027": 3150 });
    // O índice de verdade fica no histórico, com o aceite
    expect(await prisma.reajusteContrato.findFirst({ where: { contratoId: "aceite" } })).toMatchObject({ indice: "IPCA", anoReferencia: 2027, mesReferencia: 1, motivo: "Aceite do cliente em 23/12/2026, por Carlos Lima." });
    expect(await erro(aplicar("termina"))).toMatch(/renove o contrato primeiro/);
  });

  it("dezembro ainda faturado depois de aplicar: o valor antigo, com ou sem previsão; cancelada, a previsão volta igual", async () => {
    const { aFaturarDoMes } = await import("@/lib/faturamento/faturar-mes-server");
    const naTela = async (ano: number, mes: number) => (await aFaturarDoMes("e1", { ano, mes })).clientes.flatMap((c) => c.linhas).find((l) => l.id === "jan16")!.valor;
    expect([await naTela(2026, 12), await naTela(2027, 1)]).toEqual([3055, 3207.75]);
    const dez = await faturar("jan16", 2026, 12);
    expect(dez.valor).toBe(3055);
    await prisma.$transaction((tx: any) => F.desfazerContasDaMedicao({ id: dez.id, numero: "x", empresaId: "e1" }, "u", tx));
    await prisma.medicao.delete({ where: { id: dez.id } });
    expect((await parcelas("jan16"))["12/2026"]).toBe(3055);
    // Sem a previsão no Contas a Receber (contrato antigo): ainda assim dezembro é do valor antigo
    await prisma.contaReceber.deleteMany({ where: { contratoId: "jan16", refAno: 2026, refMes: 12 } });
    expect((await faturar("jan16", 2026, 12)).valor).toBe(3055);
    expect((await parcelas("jan16"))["12/2026"]).toBe(3055);
    // A fatura de dezembro, criada depois de aplicar, não impede desfazer: ela saiu no valor antigo
    expect(await S.reajusteDesfazivel("e1", "jan16")).toMatchObject({ ano: 2027 });
  });

  it("desfazer em dezembro volta igual: itens, desconto e previsões; e dá para aplicar de novo", async () => {
    for (const id of ["itens", "desconto", "combinado", "anterior"]) {
      const caso = CASOS.find((c) => c.id === id)!;
      const original = caso.itens?.map((i) => [...i]) ?? [["Manutenção preventiva", 1, 1000]];
      const novo = await contrato(id);
      expect(novo.itens).not.toEqual(original);
      await S.desfazerReajuste("e1", id, 2027, ANA);
      const volta = await contrato(id);
      expect([id, volta.itens, volta.desconto]).toEqual([id, original, id === "desconto" ? 50 : null]);
      expect((await linha(id)).situacao).toBe("EM_BREVE");
    }
    expect(await parcelas("combinado")).toEqual({ "12/2026": 1000, "1/2027": 1000, "2/2027": 700, "3/2027": 1000, "4/2027": 1000 });
    expect(await parcelas("anterior")).toEqual({ "12/2026": 1000, "1/2027": 1000, "2/2027": 1000, "3/2027": 1000, "4/2027": 1000 });
    await aplicar("itens");
    expect(await S.listarAplicados("e1").then((xs) => xs.filter((x) => x.desfazivel).length)).toBe(7);
    expect(await S.listarAplicados("e2")).toEqual([]);
  });

  it("janeiro: a fatura sai com o valor novo no aplicado e com o antigo no que ninguém decidiu; saiu com o novo, não desfaz", async () => {
    vi.setSystemTime(T("2027-01-01"));
    expect((await faturar("jan01", 2027, 1)).valor).toBe(1044.6);
    expect((await faturar("cobrado", 2027, 1)).valor).toBe(1000);
    expect(await S.reajusteDesfazivel("e1", "jan01")).toBeNull();
    expect(await erro(S.desfazerReajuste("e1", "jan01", 2027, ANA))).toBe("Já saiu cobrança com o valor reajustado: o reajuste não se desfaz mais.");
    // Agora são pendentes e tocam o sino: os 29 menos os 7 aplicados
    expect((await linha("jan02")).situacao).toBe("PENDENTE");
    expect(await S.contarReajustesPendentes("e1")).toBe(22);
  });

  it("janeiro já cobrado no valor antigo: aplicar não cobra a diferença sozinho, avisa; e ainda se desfaz", async () => {
    vi.setSystemTime(T("2027-01-10"));
    expect(await linha("cobrado")).toMatchObject({ situacao: "PENDENTE", jaCobradas: [{ ano: 2027, mes: 1 }], valeDesde: { ano: 2027, mes: 2 }, valorNovo: 1050 });
    const contas = await prisma.contaReceber.count({ where: { contratoId: "cobrado" } });
    const r: any = await aplicar("cobrado");
    expect(r.texto.replace(/\u00a0/g, " ")).toBe("Reajuste de 5% aplicado: R$ 1.000,00 → R$ 1.050,00. Vale a partir da cobrança de fev/2027.");
    expect(await parcelas("cobrado")).toEqual({ "1/2027": 1000, "2/2027": 1050, "3/2027": 1050, "4/2027": 1050, "12/2026": 1000 });
    expect(await prisma.contaReceber.count({ where: { contratoId: "cobrado" } })).toBe(contas);
    expect(await S.reajusteDesfazivel("e1", "cobrado")).toMatchObject({ ano: 2027 });
    await S.desfazerReajuste("e1", "cobrado", 2027, ANA);
    expect((await parcelas("cobrado"))["2/2027"]).toBe(1000);
    await aplicar("cobrado");
  });

  it("fevereiro: o esquecido segue na lista; aplicado, começa em fevereiro, sem voltar a janeiro", async () => {
    vi.setSystemTime(T("2027-02-03"));
    const l = await linha("jan03");
    expect(l).toMatchObject({ situacao: "PENDENTE", aniversario: { ano: 2027, mes: 1 }, valeDesde: { ano: 2027, mes: 2 } });
    await aplicar("jan03");
    const p = await parcelas("jan03");
    expect([p["1/2027"], p["2/2027"]]).toEqual([l.valorAtual, l.valorNovo]);
    expect((await faturar("cobrado", 2027, 2)).valor).toBe(1050);
    expect(await S.reajusteDesfazivel("e1", "cobrado")).toBeNull();
    // Um reajuste por aniversário: aplicar de novo não acha nada em aberto
    expect(await erro(S.decidirReajuste("e1", "jan03", { acao: "APLICAR", ano: 2027, valorEsperado: l.valorNovo }, "u"))).toMatch(/não está mais em aberto/);
  });

  it("dispensar vale para o ano e não muda valor nem previsão", async () => {
    const antes = await parcelas("jan04");
    await S.decidirReajuste("e1", "jan04", { acao: "DISPENSAR", ano: 2027, motivo: "negociado" }, "u");
    expect(await parcelas("jan04")).toEqual(antes);
    expect((await lista()).has("jan04")).toBe(false);
  });
});
