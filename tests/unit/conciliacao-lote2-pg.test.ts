/**
 * Conciliação como no Conta Azul, lote 2 (PostgreSQL real, rotas reais):
 *  - com a chave desligada (o padrão), importar não concilia nada; ligada, só os pares sem dúvida;
 *  - a regra com "criar e conciliar sozinha" lança e concilia; respeita o poder de lançar e não duplica o parecido;
 *  - Desfazer num clique devolve cada lançamento a como estava (em aberto, excluído ou ainda baixado);
 *  - a linha repetida com outro identificador do banco vai para os arquivados, e volta pelo Restaurar;
 *  - automações: condições, ordem; nada da outra empresa; Movimentações por dia.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/conciliacao-lote2-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_DEVOLUCAO } from "@/lib/financeiro/conciliacao-devolucao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_lote2_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);
const BASE = "financeiro/conciliacao";
const AGORA = new Date("2026-12-20T15:00:00Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (o: { receber?: boolean; empresa?: string } = {}) => {
  const permissoes: Permissoes = permissoesTotais();
  permissoes.financeiro.contasReceber = o.receber ?? true;
  const empresaId = o.empresa ?? "e1";
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const body = corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo);
  const headers = corpo instanceof FormData ? undefined : { "Content-Type": "application/json" };
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, headers, body }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const ofx = (linhas: [string, string, number, string][]) => `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
${linhas.map(([id, d, v, memo]) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d.replace(/-/g, "")}<TRNAMT>${v.toFixed(2)}<FITID>${id}<MEMO>${memo}`).join("\n")}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
const importar = (contaId: string, linhas: [string, string, number, string][]) => {
  const f = new FormData();
  f.set("contaId", contaId);
  f.set("arquivo", new File([ofx(linhas)], "extrato.ofx"));
  return chamar(`${BASE}/importar`, "POST", f);
};

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Conciliação como no Conta Azul, lote 2 (PostgreSQL real)", () => {
  let prisma: any;
  const situacao = async (idBanco: string) => (await prisma.extratoItem.findFirst({ where: { idBanco } }))?.situacao;
  const receber = (id: string, valor: number, venc: string) => prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "cli1", numero: id, descricao: `Serviço ${id}`, valor, status: "A_RECEBER", dataVencimento: dia(venc) } });
  const pagar = (id: string, valor: number, venc: string) => prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: id, fornecedor: "Peças SA", descricao: `Compra ${id}`, valorTotal: valor, valorPago: 0, saldoRestante: valor, status: "PENDENTE", dataVencimento: dia(venc) } });
  const preferir = (conciliarExata: boolean, conciliarAproximada: boolean) => chamar(`${BASE}/preferencias`, "PUT", { exata: true, aproximada: true, conciliarExata, conciliarAproximada });
  const cond = (valor: string) => [{ campo: "DESCRICAO", operador: "CONTEM", valor }];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (const f of ["2027-05-21_conciliacao_bancaria.sql", "2027-07-06_conciliacao_automatica.sql"]) {
      execFileSync("psql", [url.replace(/\?.*$/, ""), "-q", "-v", "ON_ERROR_STOP=1", "-f", path.join(RAIZ, "prisma/sql", f)], { stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` } });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const [id, cnpj] of [["e1", "12345678000190"], ["e2", "12345678000191"]]) {
      await prisma.empresa.create({ data: { id, nome: id, cnpj, email: `${id}@x.com` } });
      await prisma.usuario.create({ data: { id: id === "e1" ? "u1" : "u2", empresaId: id, nome: "Ana", email: `u${id}@x.com`, senha: "x" } });
    }
    for (const id of ["c1", "c2", "c3", "c4"]) await prisma.contaBancaria.create({ data: { id, empresaId: "e1", nome: id, tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") } });
    await prisma.cliente.create({ data: { id: "cli1", empresaId: "e1", nome: "João", cpfCnpj: "11122233344" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catR", empresaId: "e1", nome: "Rendimentos", tipo: "RECEITA" }, { id: "catD", empresaId: "e1", nome: "Tarifas", tipo: "DESPESA" }, { id: "cat9", empresaId: "e2", nome: "Outra", tipo: "DESPESA" },
    ] });
    logar();
  }, 240_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a chave nasce desligada: importar só sugere", async () => {
    await receber("R1", 100, "2026-12-03");
    const r = await importar("c1", [["A1", "2026-12-03", 100, "PIX R1"]]);
    expect(r).toMatchObject({ status: 201, json: { novos: 1, conciliados: 0, arquivados: 0 } });
    expect(await situacao("A1")).toBe("PENDENTE");
    expect((await chamar(`${BASE}/preferencias`, "GET")).json).toMatchObject({ conciliarExata: false, conciliarAproximada: false });
  });

  it("a tela antiga, que só manda as duas chaves de sugerir, não desliga a automática", async () => {
    expect((await preferir(true, false)).status).toBe(200);
    expect((await chamar(`${BASE}/preferencias`, "PUT", { exata: true, aproximada: true })).status).toBe(200);
    expect((await chamar(`${BASE}/preferencias`, "GET")).json).toMatchObject({ conciliarExata: true, conciliarAproximada: false });
  });

  let importacao = "";
  it("regras: nome, condições e categoria conferidos; a que cria sozinha pede a categoria", async () => {
    const criar = (d: object) => chamar(`${BASE}/automacoes`, "POST", { tipo: "DESPESA", ...d });
    expect((await criar({ condicoes: [] })).json.campos.condicoes).toMatch(/ao menos uma condição/);
    expect((await criar({ condicoes: [...cond("a"), ...cond(" , ")] })).json.campos).toEqual({ "condicoes.1": "Informe o texto." });
    expect((await criar({ condicoes: [{ campo: "VALOR", operador: "CONTEM", valor: "1" }] })).status).toBe(400);
    expect((await criar({ condicoes: Array.from({ length: 11 }, () => cond("a")[0]) })).status).toBe(400);
    expect((await criar({ condicoes: cond("tarifa"), conciliar: true })).json.campos.categoriaId).toMatch(/categoria/);
    expect((await criar({ condicoes: cond("tarifa"), conciliar: true, categoriaId: "cat9" })).status).toBe(400);
    expect((await criar({ nome: "Tarifas", condicoes: cond("tarifa, cesta"), conciliar: true, categoriaId: "catD" })).status).toBe(201);
    expect((await criar({ nome: "Pacote", condicoes: cond("tarifa pacote especial"), categoriaId: "catD" })).status).toBe(201);
    expect((await chamar(`${BASE}/automacoes`, "POST", { tipo: "RECEITA", nome: "Rendimento", condicoes: cond("rend"), conciliar: true, categoriaId: "catR" })).status).toBe(201);
    const { automacoes } = (await chamar(`${BASE}/automacoes`, "GET")).json;
    expect(automacoes.map((a: any) => a.nome)).toEqual(["Pacote", "Tarifas", "Rendimento"]);
    expect(automacoes.find((a: any) => a.nome === "Tarifas")).toMatchObject({ texto: "tarifa", condicoes: cond("tarifa, cesta"), conciliar: true, ordem: 0 });
  });

  it("ligada, importa e concilia: o par exato, o já baixado e o que a regra cria; o ambíguo e o parecido ficam", async () => {
    await receber("R2", 201, "2026-12-05");
    await pagar("P1", 77, "2026-12-05");
    await receber("R3", 55, "2026-12-06"); await receber("R4", 55, "2026-12-06"); // iguais no mesmo dia: dúvida
    await pagar("P2", 12, "2026-12-10"); // parecido (3 dias) com a tarifa de 12: a regra não duplica
    await receber("R5", 88, "2026-12-05");
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId: "R5", valor: 88, data: dia("2026-12-05"), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1" }));
    const r = await importar("c1", [
      ["B1", "2026-12-05", 201, "PIX R2"], ["B2", "2026-12-05", -77, "BOLETO P1"], ["B3", "2026-12-06", 55, "PIX IGUAL"], ["B4", "2026-12-07", -12, "TARIFA MENSAL"],
      ["B5", "2026-12-07", -9.9, "Tarifa Avulsa"], ["B6", "2026-12-07", -31, "TARIFA PACOTE ESPECIAL"], ["B7", "2026-12-05", 88, "PIX R5"], ["B8", "2026-12-08", -45, "MERCADO"],
    ]);
    expect(r).toMatchObject({ status: 201, json: { novos: 8, conciliados: 4 } });
    importacao = r.json.importacaoId;
    expect(await Promise.all(["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8"].map(situacao))).toEqual(["CONCILIADO", "CONCILIADO", "PENDENTE", "PENDENTE", "CONCILIADO", "PENDENTE", "CONCILIADO", "PENDENTE"]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "R2" } })).status).toBe("RECEBIDO");
    const criada = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", valorTotal: 9.9 } });
    expect(criada).toMatchObject({ status: "PAGO_TOTAL", descricao: "Tarifa Avulsa", categoriaId: "catD" });
    const ligs = await prisma.conciliacao.findMany({ where: { extratoItem: { importacaoId: importacao } }, include: { extratoItem: true } });
    expect(ligs.map((l: any) => [l.extratoItem.idBanco, l.automatica, l.criou]).sort()).toEqual([["B1", true, "BAIXA"], ["B2", true, "BAIXA"], ["B5", true, "LANCAMENTO"], ["B7", true, null]]);
    const { automaticasDaUltimaImportacao } = await import("@/lib/financeiro/conciliacao-automatica-server");
    expect(await automaticasDaUltimaImportacao("e1", "c1")).toEqual({ importacaoId: importacao, quantidade: 4 });
    expect(await automaticasDaUltimaImportacao("e2", "c1")).toBeNull();
  });

  it("Movimentações por dia: os dois lados, os selos e o que falta conciliar", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { movimentacoesPorDia } = await import("@/lib/financeiro/movimentacoes-dia-server");
    const ler = async (sp: Record<string, string> = {}, semFolha = false) => {
      const extrato = await extratoDaEmpresa("e1", { mes: "2026-12", ...sp }, AGORA, prisma, { contaTravada: "c1" });
      return movimentacoesPorDia({ empresaId: "e1", contaId: "c1", dias: { de: "2026-12-01", ate: "2026-12-31" }, extrato, sp, comBanco: true, semFolha }, AGORA, prisma);
    };
    const dias = (await ler()).filter((d) => d.dia.startsWith("2026-12"));
    expect(dias.map((d) => [d.dia, d.linhas.length, d.pendentes])).toEqual([["2026-12-03", 1, 1], ["2026-12-05", 3, 0], ["2026-12-06", 1, 1], ["2026-12-07", 3, 2], ["2026-12-08", 1, 1]]);
    const b1 = dias[1].linhas.find((x) => x.banco?.descricao === "PIX R2")!;
    expect(b1).toMatchObject({ conciliacao: "AUTOMATICA", banco: { valor: 201 } });
    expect(b1.linhas[0]).toMatchObject({ valor: 201, conciliacao: "AUTOMATICA" });
    expect(dias[1].saldoFrivo).toBe(212);
    expect((await ler({ conciliacao: "NAO_CONCILIADO" })).filter((d) => d.dia === "2026-12-05")).toEqual([]);
    expect((await ler({ q: "mercado" })).map((d) => d.dia)).toEqual(["2026-12-08"]);
    expect((await ler({ categoria: "catD" })).map((d) => d.dia)).toEqual(["2026-12-07"]);
  });

  it("Desfazer num clique: cada lançamento volta a como estava; outra empresa não desfaz; a segunda vez não acha nada", async () => {
    logar({ empresa: "e2" });
    expect((await chamar(`${BASE}/automaticas/desfazer`, "POST", { importacaoId: importacao })).status).toBe(409);
    logar();
    expect(await chamar(`${BASE}/automaticas/desfazer`, "POST", { importacaoId: importacao })).toEqual({ status: 200, json: { desfeitas: 4, falhas: [] } });
    expect(await Promise.all(["B1", "B2", "B5", "B7"].map(situacao))).toEqual(["PENDENTE", "PENDENTE", "PENDENTE", "PENDENTE"]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "R2" } })).status).toBe("A_RECEBER");
    expect((await prisma.contaPagar.findUnique({ where: { id: "P1" } })).status).toMatch(/^(PENDENTE|VENCIDO)$/);
    expect((await prisma.contaPagar.findFirst({ where: { empresaId: "e1", valorTotal: 9.9 } })).status).toBe("CANCELADO");
    // o que já estava recebido antes de importar continua recebido
    expect((await prisma.contaReceber.findUnique({ where: { id: "R5" } })).status).toBe("RECEBIDO");
    expect((await chamar(`${BASE}/automaticas/desfazer`, "POST", { importacaoId: importacao })).status).toBe(409);
  });

  it("quem só concilia não lança pela automática: a receita fica pendente, a despesa vai", async () => {
    await receber("R7", 333, "2026-12-11");
    logar({ receber: false });
    const r = await importar("c2", [["C1", "2026-12-11", 333, "PIX R7"], ["C2", "2026-12-11", 4, "REND APLIC"], ["C3", "2026-12-11", -6, "CESTA"]]);
    logar();
    expect(r.json).toMatchObject({ novos: 3, conciliados: 1 });
    expect(await Promise.all(["C1", "C2", "C3"].map(situacao))).toEqual(["PENDENTE", "PENDENTE", "CONCILIADO"]);
  });

  it("a linha repetida com outro identificador vai para os arquivados e volta pelo Restaurar; a igual do mesmo arquivo entra", async () => {
    expect((await importar("c3", [["D1", "2026-12-12", -3, "IOF"], ["D2", "2026-12-12", -3, "IOF"], ["D3", "2026-12-13", 7, "PIX"]])).json).toMatchObject({ novos: 3, arquivados: 0 });
    const r = await importar("c3", [["D3", "2026-12-13", 7, "PIX"], ["E1", "2026-12-12", -3, "iof"], ["E2", "2026-12-12", -3, "IOF"], ["E3", "2026-12-12", -3, "IOF"]]);
    expect(r.json).toMatchObject({ novos: 1, repetidos: 1, arquivados: 2 });
    const { arquivadosDaConta } = await import("@/lib/financeiro/conciliacao-server");
    const arq = await arquivadosDaConta("e1", "c3", { de: "2026-12-01", ate: "2026-12-31" }, "");
    expect(arq.linhas.map((l: any) => l.repetida)).toEqual([true, true]);
    expect((await chamar(`${BASE}/itens`, "POST", { acao: "restaurar", ids: [arq.linhas[0].id] })).status).toBe(200);
    expect(await prisma.extratoItem.findUnique({ where: { id: arq.linhas[0].id } })).toMatchObject({ situacao: "PENDENTE", arquivadoMotivo: null });
  });

  it("o PIX devolvido e o pagamento estornado ficam pendentes, com o par sugerido: nada entra sozinho", async () => {
    await receber("RD", 155, "2026-12-17"); await pagar("PD", 91, "2026-12-17"); await receber("RN", 156, "2026-12-17");
    const r = await importar("c4", [
      ["D1", "2026-12-17", 155, "PIX RD"], ["D2", "2026-12-18", -155, "PIX DEVOLVIDO RD"],
      ["D3", "2026-12-17", -91, "PIX PD"], ["D4", "2026-12-18", 91, "ESTORNO PIX PD"], ["D5", "2026-12-17", 156, "PIX RN"],
    ]);
    expect(r.json).toMatchObject({ novos: 5, conciliados: 1 });
    expect(await Promise.all(["D1", "D2", "D3", "D4", "D5"].map(situacao))).toEqual(["PENDENTE", "PENDENTE", "PENDENTE", "PENDENTE", "CONCILIADO"]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "RD" } })).status).toBe("A_RECEBER");
    // O Conciliar em lote segue a mesma regra, venha a linha de onde vier
    await receber("RN2", 157, "2026-12-17");
    expect((await importar("c4", [["D6", "2026-12-17", 157, "PIX OUTRO"]])).json).toMatchObject({ novos: 1 });
    const id = async (idBanco: string) => (await prisma.extratoItem.findFirst({ where: { idBanco, contaBancariaId: "c4" } })).id;
    const [d1, d3, d6] = [await id("D1"), await id("D3"), await id("D6")];
    const lote = await chamar(`${BASE}/lote`, "POST", { pares: [{ itemId: d1, chave: "cr:RD" }, { itemId: d3, chave: "cp:PD" }, ...((await situacao("D6")) === "PENDENTE" ? [{ itemId: d6, chave: "cr:RN2" }] : [])] });
    expect(lote.json.falhas).toEqual([d1, d3].map((itemId) => ({ itemId, erro: MSG_DEVOLUCAO.lote })));
    expect(await Promise.all([d1, d3, d6].map(async (x) => (await prisma.extratoItem.findUnique({ where: { id: x } })).situacao))).toEqual(["PENDENTE", "PENDENTE", "CONCILIADO"]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "RD" } })).status).toBe("A_RECEBER");
  });

  it("a repetida que volta no arquivo seguinte não leva junto a cobrança igual e verdadeira", async () => {
    expect((await importar("c4", [["G1", "2026-12-15", -8, "PEDAGIO"]])).json).toMatchObject({ novos: 1, arquivados: 0 });
    expect((await importar("c4", [["G2", "2026-12-15", -8, "PEDAGIO"]])).json).toMatchObject({ novos: 0, arquivados: 1 });
    expect((await importar("c4", [["G2", "2026-12-15", -8, "PEDAGIO"], ["G3", "2026-12-15", -8, "PEDAGIO"]])).json).toMatchObject({ novos: 1, repetidos: 1, arquivados: 0 });
  });

  it("o banco que recomeça a contagem a cada arquivo: a linha nova entra, a dos dias em comum não repete, e importar de novo não muda nada", async () => {
    await prisma.contaBancaria.create({ data: { id: "c5", empresaId: "e1", nome: "c5", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") } });
    const primeira: [string, string, number, string][] = [["1", "2026-12-03", 180, "PIX OTICA"], ["2", "2026-12-10", -49.9, "SEGURO MENSAL"], ["3", "2026-12-12", 1500, "TED"]];
    // Dos dias 10 a 28: o seguro e o TED são os mesmos, com outro número; o PIX de 260 usa o número do TED
    const segunda: [string, string, number, string][] = [["1", "2026-12-10", -49.9, "SEGURO MENSAL"], ["2", "2026-12-12", 1500, "TED"], ["3", "2026-12-22", 260, "PIX PET SHOP"], ["4", "2026-12-24", -75, "ENERGIA"]];
    expect((await importar("c5", primeira)).json).toMatchObject({ novos: 3, repetidos: 0, arquivados: 0 });
    expect((await importar("c5", segunda)).json).toMatchObject({ novos: 2, repetidos: 0, arquivados: 2 });
    const pendentes = async () => Number((await prisma.extratoItem.aggregate({ where: { contaBancariaId: "c5", situacao: "PENDENTE" }, _sum: { valor: true } }))._sum.valor);
    expect(await pendentes()).toBe(1815.1);
    for (const l of [primeira, segunda]) expect((await importar("c5", l)).json).toMatchObject({ novos: 0, repetidos: l.length, arquivados: 0 });
    expect(await pendentes()).toBe(1815.1);
    // O mesmo número duas vezes no mesmo arquivo, e só a segunda linha no arquivo seguinte
    expect((await importar("c5", [["0", "2026-12-26", 10, "PIX A"], ["0", "2026-12-26", 20, "PIX B"]])).json).toMatchObject({ novos: 2 });
    expect((await importar("c5", [["0", "2026-12-26", 20, "PIX B"], ["0", "2026-12-27", 30, "PIX C"]])).json).toMatchObject({ novos: 1, arquivados: 1 });
    expect(await pendentes()).toBe(1875.1);
  });

  it("Ordenar automações: vale a de cima; a lista incompleta ou de outra empresa volta; a nova entra no fim", async () => {
    const lista = async () => (await chamar(`${BASE}/automacoes`, "GET")).json.automacoes as { id: string; nome: string }[];
    const id = Object.fromEntries((await lista()).map((a) => [a.nome, a.id]));
    expect((await chamar(`${BASE}/automacoes/ordem`, "PUT", { ids: [id.Tarifas] })).status).toBe(409);
    logar({ empresa: "e2" });
    expect((await chamar(`${BASE}/automacoes/ordem`, "PUT", { ids: [id.Tarifas, id.Pacote, id.Rendimento] })).status).toBe(409);
    logar();
    expect((await chamar(`${BASE}/automacoes/ordem`, "PUT", { ids: [id.Tarifas, id.Pacote, id.Rendimento] })).status).toBe(200);
    await chamar(`${BASE}/automacoes`, "POST", { tipo: "DESPESA", nome: "Nova", condicoes: cond("zzz") });
    expect((await lista()).map((a) => a.nome)).toEqual(["Tarifas", "Pacote", "Rendimento", "Nova"]);
    // Antes, a "Pacote" (mais específica, só preenche) segurava a linha; agora a "Tarifas" cria e concilia
    expect((await importar("c4", [["F1", "2026-12-14", -31, "TARIFA PACOTE ESPECIAL"]])).json).toMatchObject({ conciliados: 1 });
  });

  it("o débito com juros: a tela sugere a conta, a regra não lança a despesa de novo, e só o Revisar valores concilia", async () => {
    await prisma.contaBancaria.create({ data: { id: "c9", empresaId: "e1", nome: "c9", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") } });
    await pagar("J1", 500, "2026-12-01"); // Peças SA, venceu e foi paga no banco com R$ 12,40 a mais
    expect((await chamar(`${BASE}/automacoes`, "POST", { tipo: "DESPESA", nome: "Peças", condicoes: cond("pecas"), conciliar: true, categoriaId: "catD" })).status).toBe(201);
    const antes = await prisma.contaPagar.count();
    const r = await importar("c9", [["J9", "2026-12-10", -512.4, "BOLETO PECAS SA"], ["J8", "2026-12-10", -900, "BOLETO PECAS SA"]]);
    expect(r).toMatchObject({ status: 201, json: { novos: 2, conciliados: 1 } }); // a de 900 não parece conta nenhuma: a regra lança
    expect([await situacao("J9"), await situacao("J8")]).toEqual(["PENDENTE", "CONCILIADO"]);
    expect(await prisma.contaPagar.count()).toBe(antes + 1);

    const { conciliacaoDaConta } = await import("@/lib/financeiro/conciliacao-server");
    const tela = await conciliacaoDaConta("e1", "c9", { de: "2026-12-01", ate: "2026-12-31" });
    expect(tela.pares).toMatchObject([{ par: null }]);
    const id = tela.pares[0].linha.id;
    expect(tela.comJuros[id]).toMatchObject({ juros: 12.4, conta: { chave: "cp:J1", valor: 500, nome: "Peças SA", dia: "2026-12-01" } });
    expect((await conciliacaoDaConta("e2", "c9", { de: "2026-12-01", ate: "2026-12-31" })).comJuros).toEqual({});

    // o Conciliar comum recusa (o valor não bate); com os juros revisados, a conta sai paga e a linha, conciliada
    expect((await chamar(`${BASE}/[itemId]/conciliar`, "POST", { chave: "cp:J1" }, { itemId: id })).status).toBe(409);
    const revisoes = [{ chave: "cp:J1", juros: 12.4, multa: null, desconto: null, tarifa: null, parcial: null }];
    expect((await chamar(`${BASE}/[itemId]/conciliar`, "POST", { chaves: ["cp:J1"], revisoes }, { itemId: id })).status).toBe(200);
    expect(await prisma.contaPagar.findUnique({ where: { id: "J1" }, include: { pagamentos: true } })).toMatchObject({ status: "PAGO_TOTAL", pagamentos: [{ dataPagamento: dia("2026-12-10") }] });
    expect(Number((await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: "J1" } })).jurosMulta)).toBe(12.4);
    expect(await situacao("J9")).toBe("CONCILIADO");
  });
});
