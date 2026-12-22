/**
 * Frente F (item 1): tabela de preço com regra automática, vigência, rascunho e contratos — num PostgreSQL real
 * (schema descartável). Prova, pelas rotas e funções reais:
 *  - regra −20% para os itens sem linha (só ativos); a linha da tabela ganha da regra; "só serviços" não mexe em produto;
 *  - rascunho e fora da vigência = catálogo, com o aviso; publicar volta a valer;
 *  - a tabela do CONTRATO vale no lugar da do cliente (?contratoId), e só se o contrato for do cliente e da empresa;
 *  - a trava de preço e o preço do serviço na OS seguem a mesma tabela (com a regra);
 *  - salvar pela rota genérica grava regra, vigência e rascunho; fim antes do início = 400;
 *  - contratos da tabela: GET/?q/PUT na empresa da sessão; RBAC (ver/editar contratos).
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/tabela-preco-regra-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_tabela_regra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (empresaId = "e1", perms?: Record<string, string[]>) => {
  sessao.atual = { user: {
    id: `u-${empresaId}`, name: "Ana", email: "ana@x.com", empresaId, role: perms ? "OPERADOR" : "ADMIN",
    permissoes: perms ? montarPermissoes(perms as any) : permissoesTotais(), tecnicoId: null,
  } };
};
async function tabelaDe(clienteId: string, contratoId?: string) {
  const mod = await import("@/app/api/clientes/[id]/tabela-preco/route");
  const url = `http://localhost/api/x${contratoId ? `?contratoId=${contratoId}` : ""}`;
  const res: Response = await mod.GET(new NextRequest(url), { params: Promise.resolve({ id: clienteId }) });
  return { status: res.status, json: await res.json() };
}
const ctxC = (id: string) => ({ params: Promise.resolve({ entidade: "tabelas-preco", id }) });
async function contratosVer(id: string, q?: string) {
  const mod = await import("@/app/api/cadastros/[entidade]/[id]/contratos/route");
  const res: Response = await mod.GET(new NextRequest(`http://localhost/api/x${q !== undefined ? `?q=${encodeURIComponent(q)}` : ""}`), ctxC(id));
  return { status: res.status, json: await res.json() };
}
async function contratosGravar(id: string, contratoIds: unknown) {
  const mod = await import("@/app/api/cadastros/[entidade]/[id]/contratos/route");
  const res: Response = await mod.PUT(new NextRequest("http://localhost/api/x", { method: "PUT", body: JSON.stringify({ contratoIds }) }), ctxC(id));
  return { status: res.status, json: await res.json() };
}
async function editarTabela(id: string, corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/cadastros/[entidade]/[id]/route");
  const res: Response = await mod.PATCH(new NextRequest(`http://localhost/api/cadastros/tabelas-preco/${id}`, { method: "PATCH", body: JSON.stringify(corpo), headers: { "content-type": "application/json" } }), ctxC(id));
  return { status: res.status, json: await res.json() };
}
async function criarTabela(corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/cadastros/[entidade]/route");
  const res: Response = await mod.POST(new NextRequest("http://localhost/api/cadastros/tabelas-preco", { method: "POST", body: JSON.stringify(corpo), headers: { "content-type": "application/json" } }), { params: Promise.resolve({ entidade: "tabelas-preco" }) });
  return { status: res.status, json: await res.json() };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Tabela de preço com regra, vigência, rascunho e contrato (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u-e1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "u-e2", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.servico.createMany({ data: [
      { id: "s-limp", empresaId: "e1", nome: "Limpeza de split", valorPadrao: 500 },
      { id: "s-inst", empresaId: "e1", nome: "Instalação", valorPadrao: 900 },
      { id: "s-velho", empresaId: "e1", nome: "Serviço antigo", valorPadrao: 100, ativo: false },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "p-cap", empresaId: "e1", codigo: 1, nome: "Capacitor", valorPadrao: 50 },
    ] });
    await prisma.tabelaPreco.createMany({ data: [
      // Regra −20% em serviços e produtos, com uma linha própria para a limpeza
      { id: "t-regra", empresaId: "e1", nome: "Hospital −20%", regraPercentual: -20, regraAplicaEm: "TODOS" },
      // Só serviços, +10%
      { id: "t-serv", empresaId: "e1", nome: "Só serviços +10%", regraPercentual: 10, regraAplicaEm: "SERVICOS" },
      { id: "t-rasc", empresaId: "e1", nome: "Em preparo", regraPercentual: -30, regraAplicaEm: "TODOS", rascunho: true },
      { id: "t-venc", empresaId: "e1", nome: "Tabela 2025", regraPercentual: -5, vigenciaFim: new Date("2025-12-31T00:00:00Z") },
      { id: "t-e2", empresaId: "e2", nome: "Da outra", regraPercentual: -50 },
    ] });
    await prisma.tabelaPrecoItem.createMany({ data: [
      { tabelaId: "t-regra", servicoId: "s-limp", tipoPreco: "VALOR_FIXO", valorFixo: 420, valorFinal: 420 },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c-hosp", empresaId: "e1", nome: "Hospital", cpfCnpj: "11.111.111/0001-11", tabelaPrecoId: "t-regra" },
      { id: "c-serv", empresaId: "e1", nome: "Shopping", cpfCnpj: "22.222.222/0001-22", tabelaPrecoId: "t-serv" },
      { id: "c-rasc", empresaId: "e1", nome: "Escola", cpfCnpj: "33.333.333/0001-33", tabelaPrecoId: "t-rasc" },
      { id: "c-venc", empresaId: "e1", nome: "Padaria", cpfCnpj: "44.444.444/0001-44", tabelaPrecoId: "t-venc" },
      { id: "c-e2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "55.555.555/0001-55" },
    ] });
    const ct = (id: string, empresaId: string, clienteId: string, numero: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId, clienteId, numero, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"), ...extra });
    await prisma.contrato.createMany({ data: [
      ct("ct-hosp", "e1", "c-hosp", "CT-001", { tabelaPrecoId: "t-serv" }),
      ct("ct-hosp2", "e1", "c-hosp", "CT-002"),
      ct("ct-shop", "e1", "c-serv", "CT-003", { tabelaPrecoId: "t-regra" }),
      ct("ct-e2", "e2", "c-e2", "CT-900"),
    ] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("regra −20%: a linha da tabela ganha; os outros itens ATIVOS saem pela regra; inativo fica de fora", async () => {
    const r = await tabelaDe("c-hosp");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ id: "t-regra", origem: "CLIENTE", regra: { percentual: -20, aplicaEm: "TODOS" }, vinculadaInativa: null });
    expect(r.json.itens["s-limp"]).toMatchObject({ valorFinal: 420, tipoPreco: "VALOR_FIXO" });
    expect(r.json.itens["s-inst"]).toMatchObject({ valorFinal: 720, tipoPreco: "REGRA", descontoPercent: 20 });
    expect(r.json.itens["p-cap"]).toMatchObject({ valorFinal: 40, tipoPreco: "REGRA" });
    expect(r.json.itens["s-velho"]).toBeUndefined();
  });

  it("regra só de serviços: produto fica com o catálogo (fora da tabela)", async () => {
    const r = await tabelaDe("c-serv");
    expect(r.json.itens["s-inst"].valorFinal).toBe(990);
    expect(r.json.itens["p-cap"]).toBeUndefined();
  });

  it("rascunho e vigência encerrada: catálogo, com o aviso certo; publicar volta a valer", async () => {
    const rasc = await tabelaDe("c-rasc");
    expect(rasc.json).toMatchObject({ itens: null, vinculadaInativa: { id: "t-rasc", motivo: "RASCUNHO" } });
    expect(rasc.json.vinculadaInativa.aviso).toBe("A tabela “Em preparo” está em rascunho: valem os preços padrão do catálogo.");
    const venc = await tabelaDe("c-venc");
    expect(venc.json.vinculadaInativa).toMatchObject({ motivo: "VIGENCIA_ENCERRADA", aviso: "A tabela “Tabela 2025” valeu até 31/12/2025: valem os preços padrão do catálogo." });

    const pub = await editarTabela("t-rasc", { rascunho: false });
    expect(pub.status).toBe(200);
    const depois = await tabelaDe("c-rasc");
    expect(depois.json).toMatchObject({ id: "t-rasc", vinculadaInativa: null });
    expect(depois.json.itens["s-inst"].valorFinal).toBe(630);
    await prisma.tabelaPreco.update({ where: { id: "t-rasc" }, data: { rascunho: true } });
  });

  it("contrato com tabela: vale a do contrato; contrato sem tabela: a do cliente; contrato de outro cliente ou empresa: ignorado", async () => {
    const doContrato = await tabelaDe("c-hosp", "ct-hosp");
    expect(doContrato.json).toMatchObject({ id: "t-serv", origem: "CONTRATO", tabelaDoClienteId: "t-regra" });
    expect(doContrato.json.itens["s-limp"].valorFinal).toBe(550);
    expect((await tabelaDe("c-hosp", "ct-hosp2")).json).toMatchObject({ id: "t-regra", origem: "CLIENTE" });
    expect((await tabelaDe("c-hosp", "ct-shop")).json).toMatchObject({ id: "t-regra", origem: "CLIENTE" });
    expect((await tabelaDe("c-hosp", "ct-e2")).json).toMatchObject({ id: "t-regra", origem: "CLIENTE" });
  });

  it("trava de preço e preço do serviço na OS seguem a mesma tabela (com a regra e o contrato)", async () => {
    const { precosDaTabelaDoCliente } = await import("@/lib/precos/trava-tabela-server");
    const doCliente = await precosDaTabelaDoCliente("e1", "c-hosp");
    expect(doCliente.get("servico:s-inst")).toBe(720);
    expect(doCliente.get("produto:p-cap")).toBe(40);
    const doContrato = await precosDaTabelaDoCliente("e1", "c-hosp", undefined, "ct-hosp");
    expect(doContrato.get("servico:s-inst")).toBe(990);
    expect(doContrato.has("produto:p-cap")).toBe(false);

    const { precoDoServicoParaCliente } = await import("@/lib/os/materiais-server");
    expect(await precoDoServicoParaCliente("e1", "c-hosp", "s-inst")).toMatchObject({ valorUnitario: 720, origemPreco: "contrato" });
    expect(await precoDoServicoParaCliente("e1", "c-hosp", "s-inst", "ct-hosp")).toMatchObject({ valorUnitario: 990 });
    expect(await precoDoServicoParaCliente("e1", "c-rasc", "s-inst")).toMatchObject({ valorUnitario: 900, origemPreco: "padrao" });

    const { precosDeVendaParaCliente } = await import("@/lib/orcamentos/materiais-server");
    expect((await precosDeVendaParaCliente("e1", "c-hosp", ["p-cap"])).get("p-cap")).toBe(40);
    expect((await precosDeVendaParaCliente("e1", "c-serv", ["p-cap"])).get("p-cap")).toBe(50);
  });

  it("salvar pela rota genérica: regra, vigência e rascunho gravados; fim antes do início = 400; sem percentual limpa o 'vale para'", async () => {
    const nova = await criarTabela({ nome: "Nova com regra", regraPercentual: "-12,5", regraAplicaEm: "PRODUTOS", vigenciaInicio: "2027-01-01", vigenciaFim: "2027-06-30", rascunho: true, itens: [] });
    expect(nova.status).toBe(201);
    const gravada = await prisma.tabelaPreco.findUnique({ where: { id: nova.json.id } });
    expect([Number(gravada.regraPercentual), gravada.regraAplicaEm, gravada.rascunho]).toEqual([-12.5, "PRODUTOS", true]);
    expect(gravada.vigenciaInicio.toISOString().slice(0, 10)).toBe("2027-01-01");
    expect(gravada.vigenciaFim.toISOString().slice(0, 10)).toBe("2027-06-30");

    const ruim = await editarTabela(nova.json.id, { vigenciaFim: "2026-12-31" });
    expect(ruim.status).toBe(400);
    expect(ruim.json.erro).toMatch(/fim da vigência/);

    expect((await editarTabela(nova.json.id, { regraPercentual: null })).status).toBe(200);
    const sem = await prisma.tabelaPreco.findUnique({ where: { id: nova.json.id } });
    expect([sem.regraPercentual, sem.regraAplicaEm]).toEqual([null, null]);

    expect((await criarTabela({ nome: "Desconto demais", regraPercentual: -120, itens: [] })).status).toBe(400);
  });

  it("contratos da tabela: GET/?q/PUT na empresa da sessão; tirar volta à tabela do cliente; inativa não recebe", async () => {
    expect((await contratosVer("t-serv")).json.contratos.map((c: any) => c.id)).toEqual(["ct-hosp"]);
    const busca = await contratosVer("t-serv", "Shopping");
    expect(busca.json.contratos.map((c: any) => [c.id, c.tabelaAtual?.id])).toEqual([["ct-shop", "t-regra"]]);
    expect((await contratosVer("t-serv", "")).json.contratos.map((c: any) => c.id)).not.toContain("ct-e2");

    const put = await contratosGravar("t-serv", ["ct-hosp2", "ct-shop"]);
    expect(put.json).toEqual({ ok: true, adicionados: 2, removidos: 1 });
    const ts = await prisma.contrato.findMany({ where: { empresaId: "e1" }, orderBy: { numero: "asc" }, select: { id: true, tabelaPrecoId: true } });
    expect(ts).toEqual([{ id: "ct-hosp", tabelaPrecoId: null }, { id: "ct-hosp2", tabelaPrecoId: "t-serv" }, { id: "ct-shop", tabelaPrecoId: "t-serv" }]);

    expect((await contratosGravar("t-serv", ["ct-e2"])).status).toBe(400);
    expect((await prisma.contrato.findUnique({ where: { id: "ct-e2" } })).tabelaPrecoId).toBeNull();
    expect((await contratosGravar("t-e2", [])).status).toBe(404);
    await prisma.tabelaPreco.update({ where: { id: "t-venc" }, data: { ativo: false } });
    expect((await contratosGravar("t-venc", ["ct-hosp"])).json.erro).toMatch(/inativa/);
    expect((await contratosGravar("t-serv", "x")).status).toBe(400);
  });

  it("RBAC: ver contratos da tabela pede Contratos › Visualizar; gravar pede editar tabela E Contratos › Editar", async () => {
    logar("e1", { configuracoes: ["visualizar", "gerenciar"] });
    try { expect((await contratosVer("t-serv")).status).toBe(403); } finally { logar(); }
    logar("e1", { configuracoes: ["visualizar", "gerenciar"], contratos: ["visualizar"] });
    try {
      expect((await contratosVer("t-serv")).status).toBe(200);
      expect((await contratosGravar("t-serv", [])).status).toBe(403);
    } finally { logar(); }
    logar("e1", { contratos: ["visualizar", "editar"] });
    try { expect((await contratosGravar("t-serv", [])).status).toBe(403); } finally { logar(); }
  });
  it("lista: filtro Situação (vigentes, agendadas, rascunhos, vencidas) pela rota genérica, só da empresa; valor fora da lista não filtra", async () => {
    await prisma.tabelaPreco.createMany({ data: [
      { id: "f-ag", empresaId: "e1", nome: "Filtro agendada", vigenciaInicio: new Date("2099-01-01T00:00:00Z") },
      { id: "f-ra", empresaId: "e1", nome: "Filtro rascunho", rascunho: true },
      { id: "f-ve", empresaId: "e1", nome: "Filtro vencida", vigenciaFim: new Date("2020-01-01T00:00:00Z") },
      { id: "f-vi", empresaId: "e1", nome: "Filtro vigente", vigenciaInicio: new Date("2020-01-01T00:00:00Z"), vigenciaFim: new Date("2099-12-31T00:00:00Z") },
      { id: "f-e2", empresaId: "e2", nome: "Filtro outra empresa", rascunho: true },
    ] });
    const mod = await import("@/app/api/cadastros/[entidade]/route");
    const ids = async (situacao: string) => {
      const res: Response = await mod.GET(new NextRequest(`http://localhost/api/cadastros/tabelas-preco?ativo=todos&pagina=1&por=100&q=Filtro&situacao=${situacao}`), { params: Promise.resolve({ entidade: "tabelas-preco" }) });
      expect(res.status).toBe(200);
      return ((await res.json()).itens as { id: string }[]).map((t) => t.id).sort();
    };
    expect(await ids("vigentes")).toEqual(["f-vi"]);
    expect(await ids("agendadas")).toEqual(["f-ag"]);
    expect(await ids("rascunhos")).toEqual(["f-ra"]);
    expect(await ids("vencidas")).toEqual(["f-ve"]);
    expect(await ids("qualquer")).toEqual(["f-ag", "f-ra", "f-ve", "f-vi"]);
  });
});
