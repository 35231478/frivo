/**
 * Movimentação manual, locais e unidades (padrão Conta Azul) num PostgreSQL real, pelas rotas de verdade. Os saldos
 * esperados são contas feitas à mão, na ordem em que os testes rodam.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/estoque-movimentacao-manual-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { chaveDiaBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mov_manual_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {}, notificarEstoqueNegativo: vi.fn(async () => null) }));
const entrar = (empresaId = "e1", permissoes: unknown = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@clima.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const lancar = (corpo: unknown) => chamar("estoque/movimentacoes", "POST", {}, corpo);
const cadastro = (entidade: string, metodo: string, corpo?: unknown, id?: string) =>
  chamar(id ? "cadastros/[entidade]/[id]" : "cadastros/[entidade]", metodo, { entidade, ...(id && { id }) }, corpo);
const DIA = 86_400_000;
const dia = (atras: number) => chaveDiaBR(new Date(Date.now() - atras * DIA));

describe.skipIf(!URL_PG)("movimentação manual (PostgreSQL real)", () => {
  let prisma: any, principal = "", filial = "";
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);
  const noLocal = async (produtoId: string) => {
    const r = await chamar("estoque/[produtoId]/locais", "GET", { produtoId });
    return Object.fromEntries(r.json.locais.map((l: any) => [l.localId === principal ? "principal" : l.localId === filial ? "filial" : l.localId, l.quantidade]));
  };
  const ultima = async (produtoId: string) => (await prisma.movimentacaoEstoque.findFirst({ where: { produtoId }, orderBy: { criadoEm: "desc" } }));
  const cadeia = async (produtoId: string) => (await prisma.movimentacaoEstoque.findMany({ where: { produtoId }, orderBy: [{ data: "asc" }, { criadoEm: "asc" }] })).map((m: any) => Number(m.saldoApos));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const [e, u] of [["e1", "uA"], ["e2", "uB"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: `1234567800019${e[1]}`, email: `${e}@x.test` } });
      await prisma.usuario.create({ data: { id: u, empresaId: e, nome: "Ana", email: `${u}@x.test`, senha: "x" } });
      await prisma.configuracao.create({ data: { empresaId: e } });
    }
    await prisma.produto.createMany({ data: [
      { id: "gas", empresaId: "e1", codigo: 1, nome: "Gás R410A", unidade: "kg", valorPadrao: 90, controlaEstoque: true },
      { id: "fita", empresaId: "e1", codigo: 2, nome: "Fita", unidade: "rolo", valorPadrao: 10, controlaEstoque: true },
      { id: "servico", empresaId: "e1", codigo: 3, nome: "Sem controle", unidade: "un", valorPadrao: 10, controlaEstoque: false },
      { id: "outra", empresaId: "e2", codigo: 1, nome: "Da outra empresa", unidade: "un", valorPadrao: 10, controlaEstoque: true },
    ] });
    entrar();
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("locais: o Almoxarifado nasce sozinho, principal e padrão; a Filial entra pelo cadastro e o nome não se repete", async () => {
    const lista = (await cadastro("locais-estoque", "GET")).json;
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ nome: "Almoxarifado", padrao: true });
    principal = lista[0].id;
    const nova = await cadastro("locais-estoque", "POST", { nome: "Filial", descricao: "Galpão 2" });
    expect(nova.status).toBe(201);
    filial = nova.json.id;
    expect((await cadastro("locais-estoque", "POST", { nome: " filial " })).status).toBe(409);
    expect((await prisma.localEstoque.count({ where: { empresaId: "e2" } }))).toBe(0);
  });

  it("entrada com dois produtos de uma vez, com data de 5 dias atrás e custo", async () => {
    const r = await lancar({ tipo: "ENTRADA", data: dia(5), hora: "10:00", localId: principal, observacao: "Nota avulsa", itens: [{ produtoId: "gas", quantidade: 10, custo: 50 }, { produtoId: "fita", quantidade: 4 }] });
    expect(r).toMatchObject({ status: 201, json: { produtos: 2, avisos: [] } });
    expect([await saldo("gas"), await saldo("fita")]).toEqual([10, 4]);
    expect(await noLocal("gas")).toEqual({ principal: 10, filial: 0 });
    expect(chaveDiaBR((await ultima("gas")).data)).toBe(dia(5));
  });

  it("tudo ou nada: um produto que não pode entrar derruba a movimentação inteira", async () => {
    const r = await lancar({ tipo: "ENTRADA", localId: principal, itens: [{ produtoId: "gas", quantidade: 1 }, { produtoId: "servico", quantidade: 1 }] });
    expect(r.status).toBe(400);
    expect(r.json.erro).toContain("não controla estoque");
    expect(await saldo("gas")).toBe(10);
  });

  it("a data vai até 90 dias atrás e não passa de hoje", async () => {
    for (const data of [dia(92), dia(-2)]) expect((await lancar({ tipo: "ENTRADA", data, hora: "10:00", itens: [{ produtoId: "gas", quantidade: 1 }] })).status).toBe(400);
    expect(await saldo("gas")).toBe(10);
  });

  it("a mesma movimentação de novo: pergunta com quem lançou e a hora; confirmada, entra; em outro local não é repetição", async () => {
    const p = await prisma.produto.create({ data: { empresaId: "e1", codigo: 90, nome: "Tubo", unidade: "m", valorPadrao: 1, controlaEstoque: true } });
    const entrada = { tipo: "ENTRADA", localId: principal, itens: [{ produtoId: p.id, quantidade: 6 }] };
    expect((await lancar(entrada)).status).toBe(201);
    const r = await lancar(entrada);
    expect(r).toMatchObject({ status: 409, json: { repetida: true } });
    expect(r.json.erro).toMatch(/^Tubo: Entrada de 6 m já registrada por Ana às \d\d:\d\d\.$/);
    expect(await saldo(p.id)).toBe(6);
    expect((await lancar({ ...entrada, confirmarRepetida: true })).status).toBe(201);
    expect((await lancar({ ...entrada, localId: filial })).status).toBe(201);
    expect(await noLocal(p.id)).toEqual({ principal: 12, filial: 6 });
    const troca = { tipo: "TRANSFERENCIA", localId: principal, paraLocalId: filial, itens: [{ produtoId: p.id, quantidade: 2 }] };
    expect((await lancar(troca)).status).toBe(201);
    expect(await lancar(troca)).toMatchObject({ status: 409, json: { repetida: true } });
    expect((await lancar({ ...troca, confirmarRepetida: true })).status).toBe(201);
    expect(await noLocal(p.id)).toEqual({ principal: 8, filial: 10 });
  });

  it("transferência: muda o local, não muda o saldo da empresa; sem saldo no local, recusa", async () => {
    expect((await lancar({ tipo: "TRANSFERENCIA", localId: principal, paraLocalId: filial, itens: [{ produtoId: "gas", quantidade: 4 }] })).status).toBe(201);
    expect(await saldo("gas")).toBe(10);
    expect(await noLocal("gas")).toEqual({ principal: 6, filial: 4 });
    const r = await lancar({ tipo: "TRANSFERENCIA", localId: filial, paraLocalId: principal, itens: [{ produtoId: "gas", quantidade: 5 }] });
    expect(r.status).toBe(400);
    expect(r.json.erro).toContain("Filial tem 4 kg");
  });

  it("saída do local escolhido exige o motivo; o ajuste de saldo acerta só aquele local", async () => {
    expect((await lancar({ tipo: "SAIDA", localId: filial, itens: [{ produtoId: "gas", quantidade: 1 }] })).status).toBe(400);
    expect((await lancar({ tipo: "SAIDA", localId: filial, observacao: "Vazou", itens: [{ produtoId: "gas", quantidade: 1 }] })).status).toBe(201);
    expect(await noLocal("gas")).toEqual({ principal: 6, filial: 3 });
    expect((await lancar({ tipo: "AJUSTE", localId: principal, observacao: "Conferido", itens: [{ produtoId: "fita", quantidade: 3 }] })).status).toBe(201);
    expect([await saldo("gas"), await saldo("fita")]).toEqual([9, 3]);
  });

  it("depois do ajuste de saldo, nada entra com data anterior a ele", async () => {
    const r = await lancar({ tipo: "ENTRADA", data: dia(3), hora: "10:00", itens: [{ produtoId: "fita", quantidade: 2 }] });
    expect(r.status).toBe(400);
    expect(r.json.erro).toContain("o saldo foi conferido em");
  });

  it("editar: muda quantidade, local e data, e o saldo de cada linha do histórico é refeito", async () => {
    await lancar({ tipo: "ENTRADA", data: dia(2), hora: "08:00", localId: principal, itens: [{ produtoId: "gas", quantidade: 2, custo: 60 }] });
    const m = await ultima("gas");
    expect(await saldo("gas")).toBe(11);
    const r = await chamar("estoque/movimentacoes/[id]", "PUT", { id: `mov_${m.id}` }, { tipo: "ENTRADA", data: dia(4), hora: "09:00", localId: filial, quantidade: 5, custo: 60 });
    expect(r.json?.erro ?? r.status).toBe(200);
    expect(await saldo("gas")).toBe(14);
    expect(await noLocal("gas")).toEqual({ principal: 6, filial: 8 });
    // 10 (5 dias) → 15 (4 dias) → 14 (a saída de hoje)
    expect(await cadeia("gas")).toEqual([10, 15, 14]);
  });

  it("excluir: desfaz o saldo, refaz o histórico e registra na trilha", async () => {
    const m = await prisma.movimentacaoEstoque.findFirst({ where: { produtoId: "gas", quantidade: 5 } });
    expect((await chamar("estoque/movimentacoes/[id]", "DELETE", { id: `mov_${m.id}` })).status).toBe(200);
    expect(await saldo("gas")).toBe(9);
    expect(await cadeia("gas")).toEqual([10, 9]);
    expect((await prisma.empresaEvento.findMany({ where: { empresaId: "e1" } })).map((e: any) => JSON.stringify(e)).join(" ")).toMatch(/Editou a movimentação de estoque.*Excluiu a movimentação de estoque/);
  });

  it("excluir a transferência devolve ao local de saída; se o destino já gastou, recusa", async () => {
    const t = await prisma.estoqueTransferenciaLocal.findFirst({ where: { produtoId: "gas" } });
    const r = await chamar("estoque/movimentacoes/[id]", "DELETE", { id: `loc_${t.id}` });
    expect(r.status).toBe(400);
    expect(r.json.erro).toContain("Filial ficaria com saldo negativo");
    await lancar({ tipo: "ENTRADA", localId: filial, itens: [{ produtoId: "gas", quantidade: 1 }] });
    expect((await chamar("estoque/movimentacoes/[id]", "DELETE", { id: `loc_${t.id}` })).status).toBe(200);
    expect(await noLocal("gas")).toEqual({ principal: 10, filial: 0 });
  });

  it("de um veículo para outro é uma transferência só: uma linha na lista e no histórico; editar e excluir levam as duas pontas", async () => {
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", controlarEstoqueVeiculo: true }, update: { controlarEstoqueVeiculo: true } });
    await prisma.veiculo.createMany({ data: [{ id: "va", empresaId: "e1", placa: "TST1A01", modelo: "Fiorino" }, { id: "vb", empresaId: "e1", placa: "TST2B02", modelo: "Strada" }] });
    const p = await prisma.produto.create({ data: { empresaId: "e1", codigo: 91, nome: "Gás de teste", unidade: "kg", valorPadrao: 1, controlaEstoque: true } });
    const { saldosPorLocal } = await import("@/lib/estoque/locais-server");
    const { transferenciasDoEstoque } = await import("@/lib/estoque/transferencias-server");
    const { listarManuais } = await import("@/lib/estoque/movimentacoes-lista-server");
    const { estoqueDoVeiculo } = await import("@/lib/estoque/veiculos-server");
    const locais = async () => Object.fromEntries((await saldosPorLocal("e1", [p.id])).get(p.id)!.map((l: any) => [l.localId === principal ? "dep" : l.localId, l.quantidade ?? l.registrado]).filter(([, q]: any) => q));
    const lista = async (local?: string) => (await listarManuais("e1", { produto: p.id, aba: "transferencias", periodo: "tudo", ...(local && { local }) })).linhas.map((l) => `${l.local} > ${l.paraLocal}: ${l.quantidade}`);
    await lancar({ tipo: "ENTRADA", localId: principal, itens: [{ produtoId: p.id, quantidade: 10 }] });
    await lancar({ tipo: "TRANSFERENCIA", localId: principal, paraLocalId: "va", itens: [{ produtoId: p.id, quantidade: 5 }] });
    expect((await lancar({ tipo: "TRANSFERENCIA", localId: "va", paraLocalId: "vb", itens: [{ produtoId: p.id, quantidade: 2.125 }] })).status).toBe(201);
    expect(await locais()).toEqual({ dep: 5, va: 2.875, vb: 2.125 });
    const entre = "TST1A01 · Fiorino > TST2B02 · Strada: 2.125", doDeposito = "Almoxarifado > TST1A01 · Fiorino: 5";
    expect(await lista()).toEqual([entre, doDeposito]);
    // Pelo local: os dois veículos veem a transferência; o Almoxarifado, que não participou dela, não
    expect([await lista("va"), await lista("vb"), await lista(principal)]).toEqual([[entre, doDeposito], [entre], [doDeposito]]);
    expect((await transferenciasDoEstoque("e1", { produtoId: p.id })).map((t) => t.locais)).toEqual(["TST1A01 · Fiorino → TST2B02 · Strada", "Almoxarifado → TST1A01 · Fiorino"]);
    expect((await estoqueDoVeiculo("e1", "va"))!.transferencias.map((t) => t.trajeto)).toEqual(["TST1A01 · Fiorino → TST2B02 · Strada", "Almoxarifado → TST1A01 · Fiorino"]);

    const ponta = await prisma.estoqueTransferencia.findFirst({ where: { produtoId: p.id, veiculoId: "va", quantidade: { lt: 0 } } });
    const r = await chamar("estoque/movimentacoes/[id]", "PUT", { id: `vei_${ponta.id}` }, { tipo: "TRANSFERENCIA", localId: "va", paraLocalId: "vb", quantidade: 3 });
    expect(r.json?.erro ?? r.status).toBe(200);
    expect(await locais()).toEqual({ dep: 5, va: 2, vb: 3 });
    const outra = await prisma.estoqueTransferencia.findFirst({ where: { produtoId: p.id, veiculoId: "vb" } });
    expect((await chamar("estoque/movimentacoes/[id]", "DELETE", { id: `vei_${outra.id}` })).status).toBe(200);
    expect(await locais()).toEqual({ dep: 5, va: 5 });
    expect(await prisma.estoqueTransferencia.count({ where: { produtoId: p.id } })).toBe(1);
  });

  it("o que veio de compra, venda ou OS não se edita nem se exclui por aqui", async () => {
    await prisma.movimentacaoEstoque.create({ data: { id: "daCompra", empresaId: "e1", produtoId: "gas", tipo: "ENTRADA", origem: "COMPRA", refId: "pc1", quantidade: 1, saldoApos: 11 } });
    expect((await chamar("estoque/movimentacoes/[id]", "DELETE", { id: "mov_daCompra" })).status).toBe(404);
    await prisma.movimentacaoEstoque.delete({ where: { id: "daCompra" } });
  });

  it("outra empresa e quem só vê: não acham nem lançam", async () => {
    const m = await ultima("gas");
    entrar("e2");
    expect((await chamar("estoque/movimentacoes/[id]", "DELETE", { id: `mov_${m.id}` })).status).toBe(404);
    expect((await lancar({ tipo: "ENTRADA", itens: [{ produtoId: "gas", quantidade: 1 }] })).status).toBe(400);
    expect((await lancar({ tipo: "ENTRADA", localId: filial, itens: [{ produtoId: "outra", quantidade: 1 }] })).status).toBe(400);
    entrar("e1", montarPermissoes({ estoque: ["visualizar"] }));
    expect((await lancar({ tipo: "ENTRADA", itens: [{ produtoId: "gas", quantidade: 1 }] })).status).toBe(403);
    expect((await chamar("estoque/movimentacoes/[id]", "DELETE", { id: `mov_${m.id}` })).status).toBe(403);
    entrar();
    expect(await saldo("gas")).toBe(10);
  });

  it("local: o padrão e o que tem saldo não se inativam; o novo padrão tira o antigo", async () => {
    await lancar({ tipo: "ENTRADA", localId: filial, itens: [{ produtoId: "fita", quantidade: 1 }] });
    expect((await cadastro("locais-estoque", "PUT", { ativo: false }, filial)).status).toBe(409);
    expect((await cadastro("locais-estoque", "PUT", { padrao: true }, filial)).status).toBe(200);
    expect((await prisma.localEstoque.findMany({ where: { empresaId: "e1", padrao: true } })).map((l: any) => l.id)).toEqual([filial]);
    // Sem local na chamada, vale o padrão
    await lancar({ tipo: "ENTRADA", itens: [{ produtoId: "fita", quantidade: 2 }] });
    expect(await noLocal("fita")).toEqual({ principal: 3, filial: 3 });
  });

  it("unidades: a lista padrão nasce sozinha; sigla repetida e sigla em uso não passam; o produto aceita a nova", async () => {
    const lista = (await cadastro("unidades-medida", "GET")).json;
    expect(lista.map((u: any) => u.sigla)).toEqual(expect.arrayContaining(["un", "kg", "m"]));
    expect((await cadastro("unidades-medida", "POST", { nome: "Quilo", sigla: "KG" })).status).toBe(409);
    expect((await cadastro("unidades-medida", "POST", { nome: "Fardo", sigla: "fd" })).status).toBe(201);
    const kg = lista.find((u: any) => u.sigla === "kg");
    expect((await cadastro("unidades-medida", "PUT", { sigla: "kgs" }, kg.id)).status).toBe(409);
    expect((await cadastro("produtos", "PUT", { unidade: "fd" }, "fita")).status).toBe(200);
    expect((await cadastro("produtos", "PUT", { unidade: "xyz" }, "fita")).status).toBe(400);
  });
});
