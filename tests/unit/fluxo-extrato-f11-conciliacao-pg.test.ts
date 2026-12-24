/**
 * F11 (docs/fluxo-extrato/proposta.md, Parte 7), PostgreSQL real e rotas reais: o resto da conciliação bancária.
 *  - Buscar lançamento: só o mesmo sentido, na conta da linha, no período e com a pesquisa; linha de outra empresa
 *    não abre;
 *  - Conciliar com mais de um lançamento (a soma igual ao banco); diferença, repetido e nenhum não passam;
 *  - lote: cada par na sua transação, o que falha volta com o motivo e não segura os outros;
 *  - Desfazer conciliação pela linha e pelo extrato (o lado certo da transferência); a ligação fica guardada como
 *    desfeita e o lançamento do Frivo fica;
 *  - extrato: o ícone (conciliada) e o filtro "Situação da conciliação";
 *  - Automações: criar, editar, excluir, nada da outra empresa; a sugestão da automação ganha da última conciliação.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/fluxo-extrato-f11-conciliacao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f11_conc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const DEZ = { de: "2026-12-01", ate: "2026-12-31" };

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const BASE = "financeiro/conciliacao";
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const body = corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo);
  const headers = corpo instanceof FormData ? undefined : { "Content-Type": "application/json" };
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers, body });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
function importar(contaId: string, texto: string) {
  const f = new FormData();
  f.set("contaId", contaId);
  f.set("arquivo", new File([texto], "extrato.ofx"));
  return chamar(`${BASE}/importar`, "POST", {}, f);
}
const ofx = (linhas: [string, string, string, string][]) => `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261201<DTEND>20261209
${linhas.map(([id, d, v, m]) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d}<TRNAMT>${v}<FITID>${id}<MEMO>${m}`).join("\n")}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const EXTRATO = ofx([
  ["B1", "20261207", "-10.00", "TARIFA PACOTE 12/2026"],
  ["B2", "20261204", "300.00", "PIX MARIA"],
  ["B3", "20261205", "500.00", "TED CAIXA"],
  ["B4", "20261204", "300.00", "PIX MARIA DE NOVO"],
  ["B5", "20261208", "-80.00", "POSTO GASOLINA 123"],
  ["B6", "20261209", "-4.00", "TARIFA PACOTE 01/2027"],
]);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("F11: Buscar, lote, desfazer, extrato e automações (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/conciliacao-server");
  const item: Record<string, string> = {};
  let recA2 = "";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const f of ["2027-05-21_conciliacao_bancaria.sql", "2027-05-22_conciliacao_automacoes.sql"]) {
      execFileSync("psql", [url.replace(/\?.*$/, ""), "-q", "-v", "ON_ERROR_STOP=1", "-f", path.join(RAIZ, "prisma/sql", f)], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA} -c client_min_messages=warning` } });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/conciliacao-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
      { id: "c2", empresaId: "e1", nome: "Caixa da loja", tipo: "CAIXINHA", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
      { id: "c9", empresaId: "e2", nome: "Conta da outra", tipo: "CORRENTE" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "cli1", empresaId: "e1", nome: "Maria", cpfCnpj: "11122233344" }] });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Posto Shell" },
      { id: "f9", empresaId: "e2", nome: "Fornecedor da outra" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catT", empresaId: "e1", nome: "Tarifas bancárias", tipo: "DESPESA" },
      { id: "catD", empresaId: "e1", nome: "Combustível", tipo: "DESPESA" },
      { id: "catR", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" },
      { id: "cat9", empresaId: "e2", nome: "Da outra", tipo: "DESPESA" },
    ] });
    await prisma.contaReceber.create({ data: {
      id: "cr2", empresaId: "e1", clienteId: "cli1", numero: "R-2", descricao: "Manutenção", valor: 300, status: "A_RECEBER", dataVencimento: dia("2026-12-01"), contaBancariaId: "c1",
    } });
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    recA2 = (await prisma.$transaction((tx: any) => registrarRecebimento(tx, {
      empresaId: "e1", contaId: "cr2", valor: 300, data: dia("2026-12-04"), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1",
    }))).recebimentoId;
    // Duas tarifas em aberto que, somadas, são a linha B1 do banco
    for (const [id, v, d] of [["cp1", 6.5, "2026-12-07"], ["cp2", 3.5, "2026-12-06"]] as const) {
      await prisma.contaPagar.create({ data: {
        id, empresaId: "e1", numero: id.toUpperCase(), fornecedor: "", descricao: `Tarifa ${id}`, valorTotal: v, valorPago: 0, saldoRestante: v,
        status: "PENDENTE", dataVencimento: dia(d), contaBancariaId: "c1", categoriaId: "catT",
      } });
    }
    await prisma.contaPagar.create({ data: {
      id: "cpX", empresaId: "e1", numero: "CPX", fornecedor: "", descricao: "Aluguel", valorTotal: 900, valorPago: 0, saldoRestante: 900,
      status: "PENDENTE", dataVencimento: dia("2026-12-20"), contaBancariaId: "c1",
    } });
    await prisma.transferenciaConta.create({ data: { id: "t1", empresaId: "e1", contaOrigemId: "c2", contaDestinoId: "c1", valor: 500, data: dia("2026-12-05"), descricao: "Depósito do caixa" } });
    logar();
    expect((await importar("c1", EXTRATO)).status).toBe(201);
    for (const i of await prisma.extratoItem.findMany({ where: { contaBancariaId: "c1" } })) item[i.idBanco] = i.id;
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const buscar = (itemId: string, q: string) => chamar(`${BASE}/[itemId]/buscar`, "GET", { itemId }, undefined, q);
  const conciliarChaves = (itemId: string, chaves: string[]) => chamar(`${BASE}/[itemId]/conciliar`, "POST", { itemId }, { chaves });

  it("Buscar lançamento: só saídas da conta no período, com a pesquisa; período ruim e linha de outra empresa não", async () => {
    const r = await buscar(item.B1, "?de=2026-12-04&ate=2026-12-10");
    expect(r.status).toBe(200);
    expect(r.json.linha).toMatchObject({ id: item.B1, valor: -10 });
    // O mesmo valor primeiro; depois, a data mais perto da data do banco
    expect(r.json.candidatos.map((c: any) => c.chave)).toEqual(["cp:cp1", "cp:cp2"]);
    expect((await buscar(item.B1, "?de=2026-12-04&ate=2026-12-31")).json.candidatos.map((c: any) => c.chave)).toContain("cp:cpX");
    expect((await buscar(item.B1, "?de=2026-12-04&ate=2026-12-10&q=cp1")).json.candidatos.map((c: any) => c.chave)).toEqual(["cp:cp1"]);
    // Entrada: o recebimento e a transferência que chegou, nunca as despesas
    expect((await buscar(item.B2, "?de=2026-12-01&ate=2026-12-08")).json.candidatos.map((c: any) => c.chave).sort()).toEqual([`r:${recA2}`, "t:t1"]);
    expect((await buscar(item.B1, "?de=2026-12-10&ate=2026-12-04")).status).toBe(400);
    expect((await buscar(item.B1, "?de=ontem&ate=2026-12-04")).status).toBe(400);
    logar("e2");
    expect((await buscar(item.B1, "?de=2026-12-04&ate=2026-12-10")).status).toBe(404);
  });

  it("Conciliar com mais de um: a soma precisa fechar; repetido e vazio não passam; fechando, as duas tarifas ficam pagas", async () => {
    expect(await conciliarChaves(item.B1, ["cp:cp1"])).toMatchObject({ status: 409 });
    expect(await conciliarChaves(item.B1, ["cp:cp1", "cp:cpX"])).toMatchObject({ status: 409, json: { erro: "A soma dos lançamentos escolhidos precisa ser igual ao valor do banco." } });
    expect(await conciliarChaves(item.B1, ["cp:cp1", "cp:cp1"])).toMatchObject({ status: 400, json: { erro: "O mesmo lançamento do Frivo foi escolhido duas vezes." } });
    expect((await chamar(`${BASE}/[itemId]/conciliar`, "POST", { itemId: item.B1 }, {})).status).toBe(400);
    // Nada ficou pela metade
    expect(await prisma.contaPagar.findMany({ where: { id: { in: ["cp1", "cp2", "cpX"] } }, select: { status: true } })).toEqual(expect.arrayContaining([{ status: "PENDENTE" }]));
    expect(await prisma.pagamentoContaPagar.count()).toBe(0);
    expect(await prisma.conciliacao.count()).toBe(0);

    expect(await conciliarChaves(item.B1, ["cp:cp1", "cp:cp2"])).toMatchObject({ status: 200 });
    const contas = await prisma.contaPagar.findMany({ where: { id: { in: ["cp1", "cp2"] } }, select: { status: true, contaBancariaId: true } });
    expect(contas).toEqual([{ status: "PAGO_TOTAL", contaBancariaId: "c1" }, { status: "PAGO_TOTAL", contaBancariaId: "c1" }]);
    expect(await prisma.conciliacao.count({ where: { extratoItemId: item.B1, desfeitaEm: null } })).toBe(2);
    expect((await prisma.extratoItem.findUnique({ where: { id: item.B1 } })).situacao).toBe("CONCILIADO");
    expect((await prisma.contaPagar.findUnique({ where: { id: "cpX" } })).status).toBe("PENDENTE");
  });

  it("lote: concilia o que fecha e devolve o que não deu, com o motivo; de outra empresa, nada", async () => {
    logar("e2");
    const fora = await chamar(`${BASE}/lote`, "POST", {}, { pares: [{ itemId: item.B2, chave: `r:${recA2}` }] });
    expect(fora.json).toMatchObject({ feitos: [], falhas: [{ itemId: item.B2 }] });
    logar();
    expect((await chamar(`${BASE}/lote`, "POST", {}, { pares: [] })).status).toBe(400);
    const r = await chamar(`${BASE}/lote`, "POST", {}, { pares: [
      { itemId: item.B2, chave: `r:${recA2}` },
      { itemId: item.B3, chave: "t:t1" },
      { itemId: item.B4, chave: `r:${recA2}` },
    ] });
    expect(r.status).toBe(200);
    expect(r.json.feitos).toEqual([item.B2, item.B3]);
    expect(r.json.falhas).toHaveLength(1);
    expect(r.json.falhas[0].itemId).toBe(item.B4);
    expect((await prisma.extratoItem.findUnique({ where: { id: item.B4 } })).situacao).toBe("PENDENTE");
  });

  it("extrato: o ícone de conciliada e o filtro Situação da conciliação (a transferência só do lado da conta)", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const conc = await srv.movimentosConciliados("e1", [`r-${recA2}`, "te-t1", "ts-t1", "x-1"]);
    expect([...conc.keys()].sort()).toEqual(["te-t1", `r-${recA2}`].sort());
    expect((await srv.movimentosConciliados("e2", [`r-${recA2}`, "te-t1"])).size).toBe(0);

    const todas = await extratoDaEmpresa("e1", { mes: "2026-12" }, AGORA, prisma);
    const marcadas = todas.linhas.filter((l) => l.conciliada).map((l) => l.id).sort();
    expect(marcadas).toEqual(expect.arrayContaining([`r-${recA2}`, "te-t1"]));
    expect(marcadas).not.toContain("ts-t1");
    const so = await extratoDaEmpresa("e1", { mes: "2026-12", conciliacao: "CONCILIADO" }, AGORA, prisma);
    expect(so.visiveis.length).toBeGreaterThan(0);
    expect(so.visiveis.every((l) => l.conciliada)).toBe(true);
    const nao = await extratoDaEmpresa("e1", { mes: "2026-12", conciliacao: "NAO_CONCILIADO" }, AGORA, prisma);
    expect(nao.visiveis.map((l) => l.id)).toContain("ts-t1");
    expect(nao.visiveis.some((l) => l.conciliada)).toBe(false);
  });

  it("Desfazer: pelo extrato (lado da conta) e pela linha; a ligação fica como desfeita, o lançamento do Frivo fica", async () => {
    const desfazerMov = (movimento: string) => chamar(`${BASE}/desfazer`, "POST", {}, { movimento });
    expect(await desfazerMov("ts-t1")).toMatchObject({ status: 409, json: { erro: "Este lançamento não está conciliado." } });
    expect((await desfazerMov("ar-cpX")).status).toBe(400);
    logar("e2");
    expect((await desfazerMov("te-t1")).status).toBe(409);
    expect((await chamar(`${BASE}/[itemId]/desfazer`, "POST", { itemId: item.B2 })).status).toBe(404);
    logar();
    expect((await desfazerMov("te-t1")).status).toBe(200);
    expect((await prisma.extratoItem.findUnique({ where: { id: item.B3 } })).situacao).toBe("PENDENTE");
    expect(await prisma.transferenciaConta.count({ where: { id: "t1" } })).toBe(1);
    const lig = await prisma.conciliacao.findFirst({ where: { extratoItemId: item.B3 } });
    expect(lig).toMatchObject({ desfeitaPorId: "u1" });
    expect(lig.desfeitaEm).toBeInstanceOf(Date);

    expect((await chamar(`${BASE}/[itemId]/desfazer`, "POST", { itemId: item.B2 })).status).toBe(200);
    expect((await chamar(`${BASE}/[itemId]/desfazer`, "POST", { itemId: item.B2 })).status).toBe(409);
    expect(await prisma.contaReceberRecebimento.count({ where: { id: recA2 } })).toBe(1);
    expect((await srv.movimentosConciliados("e1", [`r-${recA2}`, "te-t1"])).size).toBe(0);
    // Volta para as pendentes e concilia de novo
    expect((await conciliarChaves(item.B2, [`r:${recA2}`])).status).toBe(200);
  });

  it("Automações: criar, editar, excluir; categoria e fornecedor de outra empresa não; a outra empresa não vê nem mexe", async () => {
    const criar = (corpo: unknown) => chamar(`${BASE}/automacoes`, "POST", {}, corpo);
    expect(await criar({ tipo: "DESPESA", texto: "  " })).toMatchObject({ status: 400, json: { campos: { texto: "Informe o texto que a descrição do banco deve conter." } } });
    expect((await criar({ tipo: "OUTRO", texto: "POSTO" })).status).toBe(400);
    expect((await criar({ tipo: "DESPESA", texto: "POSTO", categoriaId: "cat9" })).status).toBe(400);
    expect((await criar({ tipo: "DESPESA", texto: "POSTO", contraparteId: "f9" })).status).toBe(400);
    expect((await criar({ tipo: "RECEITA", texto: "PIX", contraparteId: "f1" })).status).toBe(400);
    const r = await criar({ tipo: "DESPESA", texto: "posto", descricao: "Combustível da frota", categoriaId: "catD", contraparteId: "f1" });
    expect(r.status).toBe(201);
    const id = r.json.id;
    expect((await chamar(`${BASE}/automacoes`, "GET")).json.automacoes).toEqual([
      { id, tipo: "DESPESA", nome: null, texto: "posto", condicoes: [], ordem: 0, conciliar: false, descricao: "Combustível da frota", categoriaId: "catD", contraparteId: "f1", centroCustoId: null, ativo: true },
    ]);
    logar("e2");
    expect((await chamar(`${BASE}/automacoes`, "GET")).json.automacoes).toEqual([]);
    expect((await chamar(`${BASE}/automacoes/[id]`, "PUT", { id }, { tipo: "DESPESA", texto: "X" })).status).toBe(404);
    expect((await chamar(`${BASE}/automacoes/[id]`, "DELETE", { id })).status).toBe(404);
    logar();
    expect((await chamar(`${BASE}/automacoes/[id]`, "PUT", { id }, { tipo: "DESPESA", texto: "POSTO GASOLINA", descricao: "Combustível", categoriaId: "catD", contraparteId: "f1" })).status).toBe(200);
    expect(await prisma.conciliacaoAutomacao.findUnique({ where: { id } })).toMatchObject({ texto: "POSTO GASOLINA", empresaId: "e1", criadoPorId: "u1" });
    const outra = await criar({ tipo: "DESPESA", texto: "APAGAR" });
    expect((await chamar(`${BASE}/automacoes/[id]`, "DELETE", { id: outra.json.id })).status).toBe(200);
    expect(await prisma.conciliacaoAutomacao.count()).toBe(1);
  });

  it("Sugestão: a automação preenche; sem automação, a categoria da última conciliação da mesma descrição; nada da outra empresa", async () => {
    const tela = await srv.conciliacaoDaConta("e1", "c1", DEZ);
    expect(tela.sugestoes[item.B5]).toEqual({ origem: "AUTOMACAO", descricao: "Combustível", categoriaId: "catD", contraparteId: "f1", centroCustoId: null });
    // B6 "TARIFA PACOTE 01/2027" = B1 "TARIFA PACOTE 12/2026" sem os números: a categoria das tarifas
    expect(tela.sugestoes[item.B6]).toEqual({ origem: "HISTORICO", descricao: null, categoriaId: "catT", contraparteId: null, centroCustoId: null });
    expect(tela.sugestoes[item.B4]).toBeUndefined();
    // Caçada 27ª volta: o último "TARIFA PACOTE" conciliado foi um estorno (entrada); a tarifa que sai segue com a dela
    const linhaB2 = await prisma.extratoItem.findUnique({ where: { id: item.B2 } });
    await prisma.contaReceber.create({ data: {
      id: "crE", empresaId: "e1", clienteId: "cli1", numero: "R-E", descricao: "Estorno de tarifa", valor: 3, status: "RECEBIDO", dataVencimento: dia("2026-12-09"), categoriaId: "catR",
      recebimentos: { create: { id: "recE", empresaId: "e1", valor: 3, data: dia("2026-12-09"), contaBancariaId: "c1" } },
    } });
    await prisma.extratoItem.create({ data: {
      id: "bE", empresaId: "e1", contaBancariaId: "c1", importacaoId: linhaB2.importacaoId, data: dia("2026-12-09"), valor: 3, descricao: "TARIFA PACOTE", idBanco: "BE", situacao: "CONCILIADO",
      conciliacoes: { create: { empresaId: "e1", recebimentoId: "recE", criadoEm: new Date(Date.now() + 60_000) } },
    } });
    const doisLados = await srv.sugestoesDasLinhas("e1", [{ id: "sai", valor: -4, descricao: "TARIFA PACOTE" }, { id: "entra", valor: 4, descricao: "TARIFA PACOTE" }] as never);
    expect([doisLados.sai?.categoriaId, doisLados.entra?.categoriaId]).toEqual(["catT", "catR"]);
    // A automação inativa não vale
    await prisma.conciliacaoAutomacao.updateMany({ data: { ativo: false } });
    expect((await srv.conciliacaoDaConta("e1", "c1", DEZ)).sugestoes[item.B5]).toBeUndefined();
    // A outra empresa: a linha não é dela
    expect(Object.keys(await srv.sugestoesDasLinhas("e2", tela.pares.map((p) => p.linha)))).toEqual([]);
  });

  it("o que já tinha entrado antes da data do saldo inicial não é par da linha do banco (o histórico da virada)", async () => {
    // Duas cobranças de R$ 300 de Maria: uma recebida em 28/11 (antes do saldo de 30/11: já está nele) e uma em 03/12
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    const rec: Record<string, string> = {};
    for (const [id, d] of [["crAntes", "2026-11-28"], ["crDepois", "2026-12-03"]] as const) {
      await prisma.contaReceber.create({ data: {
        id, empresaId: "e1", clienteId: "cli1", numero: id, descricao: "Mensalidade", valor: 300, status: "A_RECEBER", dataVencimento: dia(d), contaBancariaId: "c1",
      } });
      rec[id] = (await prisma.$transaction((tx: any) => registrarRecebimento(tx, {
        empresaId: "e1", contaId: id, valor: 300, data: dia(d), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1",
      }))).recebimentoId;
    }
    // Buscar com o período largo: a de 28/11 não aparece; a de 03/12, sim
    const chaves = (await buscar(item.B2, "?de=2026-11-01&ate=2026-12-08")).json.candidatos.map((c: any) => c.chave);
    expect(chaves).toContain(`r:${rec.crDepois}`);
    expect(chaves).not.toContain(`r:${rec.crAntes}`);
    // A sugestão da tela (5 dias para trás de 01/12) também não olha para antes do saldo
    const srv = await import("@/lib/financeiro/conciliacao-server");
    const daTela = await srv.candidatosDaConta("e1", "c1", "2026-11-26", "2026-12-08", [30000], undefined, false, "2026-12-01");
    expect(daTela.map((c) => c.chave)).not.toContain(`r:${rec.crAntes}`);
    // A linha do banco de antes do saldo (extrato antigo) ainda acha o lançamento da mesma época
    const antiga = await srv.candidatosDaConta("e1", "c1", "2026-11-26", "2026-12-08", [30000], undefined, false, "2026-11-28");
    expect(antiga.map((c) => c.chave)).toContain(`r:${rec.crAntes}`);
  });
});
