/**
 * NF-e de produto (PR2) — série e numeração da NF-e e a permissão "Emitir NF-e", com o Prisma real num PostgreSQL
 * real, pelas rotas de verdade (/api/cadastros/series-nfe). Prova:
 *  - a série 1 (padrão, próximo número 1, homologação) nasce na 1ª leitura, uma vez por empresa;
 *  - PERMISSÃO: gravar série exige Financeiro › Fiscal; ler, basta estar logado;
 *  - o ambiente não vem da tela: o servidor grava HOMOLOGACAO, e mandar "ambiente" é recusado;
 *  - série de 0 a 889 e número de 1 a 999.999.999; série repetida = 409; uma padrão por empresa (marcar outra tira
 *    a anterior; a padrão não sai sozinha nem fica inativa);
 *  - a RESERVA do número é atômica (20 ao mesmo tempo saem 20 números diferentes, em sequência), não serve série de
 *    outra empresa, inativa, de produção nem acima do último número;
 *  - ISOLAMENTO: a empresa B não vê nem edita a série da A.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/nfe-series-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfe_series_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

/** "tudo": administrador; "config": cuida dos cadastros, mas sem o Fiscal */
const logar = (id: string, empresaId: string, quem: "tudo" | "config" = "tudo") => {
  sessao.atual = { user: {
    id, name: id, email: `${id}@x.com`, empresaId, role: quem === "tudo" ? "ADMIN" : "OPERADOR", tecnicoId: null,
    permissoes: quem === "tudo" ? permissoesTotais() : montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], financeiro: ["visualizar"] }),
  } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("NF-e de produto: série e numeração (PostgreSQL real)", () => {
  let prisma: any;
  let colecao: typeof import("@/app/api/cadastros/[entidade]/route");
  let item: typeof import("@/app/api/cadastros/[entidade]/[id]/route");
  let excluirRota: typeof import("@/app/api/cadastros/[entidade]/[id]/excluir/route");
  let numeracao: typeof import("@/lib/nfe/numeracao-nfe-server");
  const ctx = (entidade: string, id?: string) => ({ params: Promise.resolve<Record<string, string>>(id ? { entidade, id } : { entidade }) });
  const req = (url: string, method = "GET", corpo?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const criar = async (corpo: unknown) => {
    const r = await colecao.POST(req("/api/cadastros/series-nfe", "POST", corpo), ctx("series-nfe"));
    return { status: r.status, corpo: await r.json() };
  };
  const editar = async (id: string, corpo: unknown) => {
    const r = await item.PATCH(req(`/api/cadastros/series-nfe/${id}`, "PATCH", corpo), ctx("series-nfe", id));
    return { status: r.status, corpo: await r.json() };
  };
  const listar = async () => (await (await colecao.GET(req("/api/cadastros/series-nfe?ativo=todos"), ctx("series-nfe"))).json()) as any[];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    colecao = await import("@/app/api/cadastros/[entidade]/route");
    item = await import("@/app/api/cadastros/[entidade]/[id]/route");
    excluirRota = await import("@/app/api/cadastros/[entidade]/[id]/excluir/route");
    numeracao = await import("@/lib/nfe/numeracao-nfe-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a série 1 nasce na 1ª leitura (padrão, número 1, homologação), uma vez por empresa; quem só cuida dos cadastros lê", async () => {
    logar("uConfig", "e1", "config");
    const lista = await listar();
    expect(lista.map((s) => [s.nome, s.serie, s.proximoNumero, s.padrao, s.ambiente])).toEqual([["Série 1", 1, 1, true, "HOMOLOGACAO"]]);
    await listar();
    expect(await prisma.nfeSerie.count({ where: { empresaId: "e1" } })).toBe(1);
    expect(await prisma.nfeSerie.count({ where: { empresaId: "e2" } })).toBe(0);
  });

  it("PERMISSÃO: sem Financeiro › Fiscal não cria nem edita série", async () => {
    logar("uConfig", "e1", "config");
    expect((await criar({ serie: 2, proximoNumero: 1 })).status).toBe(403);
    const s1 = (await listar())[0];
    expect((await editar(s1.id, { proximoNumero: 50 })).status).toBe(403);
    expect((await prisma.nfeSerie.findUnique({ where: { id: s1.id } })).proximoNumero).toBe(1);
  });

  it("validação: série de 0 a 889, número de 1 a 999.999.999; ambiente não vem da tela; série repetida = 409", async () => {
    logar("uAdmin", "e1");
    let r = await criar({ serie: 890, proximoNumero: 1 });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.corpo)).toContain("A série vai de 0 a 889");
    r = await criar({ serie: 2, proximoNumero: 0 });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.corpo)).toContain("O próximo número vai de 1 a 999.999.999");
    // o ambiente não é campo: quem tenta mandar PRODUCAO é recusado
    r = await criar({ serie: 2, proximoNumero: 1, ambiente: "PRODUCAO" });
    expect(r.status).toBe(400);
    r = await criar({ serie: 1, proximoNumero: 10 });
    expect(r.status).toBe(409);
    expect(r.corpo.erro).toBe("Já existe a série 1. Edite a que existe ou use outro número.");
    r = await criar({ serie: 0, proximoNumero: "1.234".replace(".", "") });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ serie: 0, proximoNumero: 1234, padrao: false, ambiente: "HOMOLOGACAO" });
  });

  it("excluir: a série sem nota sai de vez; a que já numerou nota e a padrão ficam, com o motivo", async () => {
    logar("uAdmin", "e1");
    const excluir = async (id: string) => {
      const r = await excluirRota.POST(req(`/api/cadastros/series-nfe/${id}/excluir`, "POST", {}), ctx("series-nfe", id));
      return { status: r.status, corpo: await r.json() };
    };
    const semNota = (await criar({ serie: 70, proximoNumero: 1 })).corpo;
    const comNota = (await criar({ serie: 71, proximoNumero: 5 })).corpo;
    await prisma.cliente.create({ data: { id: "c70", empresaId: "e1", nome: "Cliente fictício" } });
    await prisma.notaFiscalProduto.create({ data: {
      empresaId: "e1", clienteId: "c70", origem: "RECEITA", naturezaNome: "Venda", serieId: comNota.id, serie: 71, numero: 4,
      destCpfCnpj: "11222333000181", destNome: "Cliente fictício", destIndicadorIe: 9, destUf: "SP", valorProdutos: 10, valorTotal: 10,
    } });
    expect((await excluir(semNota.id)).status).toBe(200);
    expect(await prisma.nfeSerie.findUnique({ where: { id: semNota.id } })).toBeNull();
    let r = await excluir(comNota.id);
    expect(r.status).toBe(409);
    expect(r.corpo.erro).toContain("1 nota fiscal de produto");
    r = await excluir((await listar()).find((s) => s.padrao).id);
    expect(r.status).toBe(409);
    expect(r.corpo.erro).toContain("antes de excluir");
    await prisma.notaFiscalProduto.deleteMany({ where: { serieId: comNota.id } });
    await prisma.nfeSerie.delete({ where: { id: comNota.id } });
  });

  it("uma padrão por empresa: marcar outra tira a anterior; a padrão não sai sozinha nem fica inativa", async () => {
    logar("uAdmin", "e1");
    const s1 = (await listar()).find((s) => s.serie === 1);
    const r2 = await criar({ serie: 2, proximoNumero: 500, padrao: true });
    expect(r2.status).toBe(201);
    let lista = await listar();
    expect(lista.filter((s) => s.padrao).map((s) => s.serie)).toEqual([2]);
    // a série 2 é a padrão: desmarcar = 422; inativar = recusado
    let r = await editar(r2.corpo.id, { padrao: false });
    expect(r.status).toBe(422);
    expect(r.corpo.erro).toBe("Para trocar a série padrão, marque outra como padrão: esta deixa de ser na hora.");
    r = await editar(r2.corpo.id, { ativo: false });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(r.corpo)).toContain("Esta é a série padrão");
    // volta para a 1 pela edição dela
    expect((await editar(s1.id, { padrao: true })).status).toBe(200);
    lista = await listar();
    expect(lista.filter((s) => s.padrao).map((s) => s.serie)).toEqual([1]);
    // a 2 já não é padrão: inativa; inativa não vira padrão
    expect((await editar(r2.corpo.id, { ativo: false })).status).toBe(200);
    r = await editar(r2.corpo.id, { padrao: true });
    expect(r.status).toBe(422);
    expect(r.corpo.erro).toBe("Ative a série antes de marcá-la como padrão.");
    // trocar o número para um que existe = 409
    r = await editar(r2.corpo.id, { serie: 0 });
    expect(r.status).toBe(409);
    // trocar para um número livre muda o nome junto
    r = await editar(r2.corpo.id, { serie: 5 });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({ serie: 5, nome: "Série 5" });
    r = await editar(r2.corpo.id, { serie: 2 });
    expect(r.corpo.nome).toBe("Série 2");
  });

  it("a busca e as sugestões da lista acham pelo nome e pelo número", async () => {
    logar("uAdmin", "e1");
    const pagina = async (q: string) => (await (await colecao.GET(req(`/api/cadastros/series-nfe?ativo=todos&pagina=1&por=50&q=${encodeURIComponent(q)}`), ctx("series-nfe"))).json());
    expect((await pagina("Série 2")).itens.map((s: any) => s.nome)).toEqual(["Série 2"]);
    expect((await pagina("1234")).itens.map((s: any) => s.nome)).toEqual(["Série 0"]);
    const r = await colecao.GET(req(`/api/cadastros/series-nfe?sugestoes=1&ativo=todos&q=${encodeURIComponent("Série")}`), ctx("series-nfe"));
    expect(r.status).toBe(200);
    expect((await r.json()).sugestoes.map((x: any) => x.rotulo).sort()).toEqual(["Série 0", "Série 1", "Série 2"]);
  });

  it("RESERVA: 20 ao mesmo tempo saem 20 números diferentes, em sequência; o próximo anda junto", async () => {
    const s1 = await prisma.nfeSerie.findFirst({ where: { empresaId: "e1", serie: 1 } });
    await prisma.nfeSerie.update({ where: { id: s1.id }, data: { proximoNumero: 100 } });
    const rs = await Promise.all(Array.from({ length: 20 }, () => numeracao.reservarNumeroNfe("e1", s1.id)));
    expect(rs.every((r) => r.ok)).toBe(true);
    const nums = rs.map((r) => (r.ok ? r.numero : 0)).sort((a, b) => a - b);
    expect(nums).toEqual(Array.from({ length: 20 }, (_, i) => 100 + i));
    expect(rs[0]).toMatchObject({ serie: 1, ambiente: "HOMOLOGACAO" });
    expect((await prisma.nfeSerie.findUnique({ where: { id: s1.id } })).proximoNumero).toBe(120);
    // dentro de uma transação também
    const r = await prisma.$transaction((tx: any) => numeracao.reservarNumeroNfe("e1", s1.id, tx));
    expect(r).toMatchObject({ ok: true, numero: 120 });
  });

  it("RESERVA recusa: série de outra empresa (404), inativa, de produção e o fim da numeração (422)", async () => {
    const s1 = await prisma.nfeSerie.findFirst({ where: { empresaId: "e1", serie: 1 } });
    expect(await numeracao.reservarNumeroNfe("e2", s1.id)).toMatchObject({ ok: false, status: 404 });
    const s2 = await prisma.nfeSerie.findFirst({ where: { empresaId: "e1", serie: 2 } });
    expect(await numeracao.reservarNumeroNfe("e1", s2.id)).toMatchObject({ ok: false, status: 422, erro: "Esta série está inativa. Ative ou escolha outra." });
    // uma série de produção gravada direto no banco (a tela não deixa) não numera
    const prod = await prisma.nfeSerie.create({ data: { empresaId: "e1", ambiente: "PRODUCAO", nome: "Série 1", serie: 1, proximoNumero: 1 } });
    expect(await numeracao.reservarNumeroNfe("e1", prod.id)).toMatchObject({ ok: false, status: 422, erro: "A NF-e de produto ainda está em teste: só a homologação está liberada." });
    expect((await prisma.nfeSerie.findUnique({ where: { id: prod.id } })).proximoNumero).toBe(1);
    await prisma.nfeSerie.delete({ where: { id: prod.id } });
    // o último número (999.999.999) ainda sai; depois dele, não
    const s0 = await prisma.nfeSerie.findFirst({ where: { empresaId: "e1", serie: 0 } });
    await prisma.nfeSerie.update({ where: { id: s0.id }, data: { proximoNumero: 999_999_999 } });
    expect(await numeracao.reservarNumeroNfe("e1", s0.id)).toMatchObject({ ok: true, numero: 999_999_999 });
    expect(await numeracao.reservarNumeroNfe("e1", s0.id)).toMatchObject({ ok: false, status: 422 });
  });

  it("ISOLAMENTO: a empresa B recebe a série 1 dela e não vê nem edita a da A", async () => {
    logar("uB", "e2");
    const lista = await listar();
    expect(lista.map((s) => s.serie)).toEqual([1]);
    const daA = await prisma.nfeSerie.findFirst({ where: { empresaId: "e1", serie: 1 } });
    expect((await editar(daA.id, { proximoNumero: 7 })).status).toBe(404);
    expect((await prisma.nfeSerie.findUnique({ where: { id: daA.id } })).proximoNumero).toBe(121);
  });
});
