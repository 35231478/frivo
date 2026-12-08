/**
 * Lista nacional de municípios (IBGE) — rotas reais, Prisma real, PostgreSQL real. Prova:
 *  - GET /api/municipios: a lista é GLOBAL (a mesma para as duas empresas), por UF ou inteira, e vem do código (nunca
 *    vazia, mesmo com a tabela vazia); o primeiro uso preenche a tabela; UF inválida = 400; sem sessão = 401;
 *  - rotina /api/cron/municipios: só com o CRON_SECRET; completa a tabela sem repetir nada (idempotente);
 *  - todo endereço grava o código IBGE achado pela cidade + UF (com ou sem acento, outra caixa): cliente (criar e
 *    editar, e os locais criados junto), local (criar, editar inteiro e edição parcial), empresa; cidade fora da lista
 *    grava o endereço do mesmo jeito, sem código; editar só a UF refaz o código com a cidade que já estava;
 *  - regra de ISS: a cidade escolhida vira o nome oficial + o código; cidade fora da lista = 400 explicando;
 *  - nenhuma regra de ISS nasce sozinha: a lista não cria regra nenhuma.
 *
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/municipios-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_municipios_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// Nada sai para a internet no teste
vi.mock("@/lib/nfse/municipio", async (orig) => ({ ...(await orig<typeof import("@/lib/nfse/municipio")>()), buscarMunicipio: vi.fn(async () => null) }));

const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null, res };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("lista nacional de municípios (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    // A tabela "municipios" nasce vazia (como em produção logo depois do SQL): ninguém carrega nada à mão
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com", cidade: "Campinas", estado: "SP" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], { stdio: "pipe" });
  });

  describe("GET /api/municipios", () => {
    it("a lista vem do código, com a tabela ainda vazia; o primeiro uso preenche a tabela", async () => {
      expect(await prisma.municipio.count()).toBe(0);
      logar("e1");
      const sp = await chamar("municipios", "GET", undefined, {}, "?uf=sp");
      expect(sp.status).toBe(200);
      expect(sp.json).toHaveLength(645);
      expect(await prisma.municipio.count()).toBe(5571);
    });
    it("a lista é global: as duas empresas veem a mesma; por UF em ordem alfabética, ou inteira", async () => {
      logar("e1");
      const sp = await chamar("municipios", "GET", undefined, {}, "?uf=SP");
      const nomes = sp.json.map((m: any) => m.nome);
      expect(nomes.slice(0, 3)).toEqual(["Adamantina", "Adolfo", "Aguaí"]);
      expect(sp.json.find((m: any) => m.nome === "Campinas")).toEqual({ codigoIbge: "3509502", nome: "Campinas", uf: "SP" });
      expect(sp.res.headers.get("cache-control")).toBe("private, max-age=86400");
      const todos = await chamar("municipios", "GET");
      expect(todos.json).toHaveLength(5571);
      logar("e2");
      expect((await chamar("municipios", "GET", undefined, {}, "?uf=SP")).json).toEqual(sp.json);
    });
    it("UF inválida = 400; sem sessão = 401", async () => {
      logar("e1");
      expect((await chamar("municipios", "GET", undefined, {}, "?uf=XX")).status).toBe(400);
      sessao.atual = null;
      expect((await chamar("municipios", "GET")).status).toBe(401);
    });
  });

  describe("rotina /api/cron/municipios", () => {
    const cron = async (authorization?: string) => {
      const { GET } = await import("@/app/api/cron/municipios/route");
      const res = await GET(new NextRequest("http://localhost/api/cron/municipios", { headers: authorization ? { authorization } : {} }));
      return { status: res.status, json: await res.json() };
    };
    beforeAll(() => { process.env.CRON_SECRET = "segredo-do-cron-de-teste"; });
    afterAll(() => { delete process.env.CRON_SECRET; });

    it("sem o segredo (ou com outro) = 401, e não escreve nada", async () => {
      await prisma.municipio.deleteMany({ where: { codigoIbge: { in: ["3304557", "3303302", "1100015"] } } });
      expect((await cron()).status).toBe(401);
      expect((await cron("Bearer outro")).status).toBe(401);
      expect(await prisma.municipio.count()).toBe(5568);
    });
    it("com o segredo: completa só o que falta; de novo, não escreve nada", async () => {
      expect(await cron("Bearer segredo-do-cron-de-teste")).toEqual({ status: 200, json: { ok: true, antes: 5568, inseridos: 3, total: 5571 } });
      expect(await cron("Bearer segredo-do-cron-de-teste")).toEqual({ status: 200, json: { ok: true, antes: 5571, inseridos: 0, total: 5571 } });
      expect((await prisma.municipio.findUnique({ where: { codigoIbge: "3304557" } })).nome).toBe("Rio de Janeiro");
    });
  });

  describe("endereços gravam o código IBGE", () => {
    it("cliente: criar (com o local junto) e editar; fora da lista grava sem código", async () => {
      logar("e1");
      const r = await chamar("clientes", "POST", {
        tipoPessoa: "JURIDICA", nome: "Padaria Exemplo", cpfCnpj: "11.444.777/0001-61", cidade: "goiania", estado: "go",
        unidades: [{ nome: "Filial", cidade: "SAO JOSE DOS CAMPOS", estado: "SP" }],
      });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      const c = await prisma.cliente.findUnique({ where: { id: r.json.id }, include: { unidades: true } });
      expect(c.codigoIbge).toBe("5208707");
      expect(c.cidade).toBe("Goiania"); // o nome segue o cadastro de sempre (só a caixa); o código vai junto
      // O local principal (o endereço do cliente) e o local informado junto também ganham o código
      const codigos = Object.fromEntries(c.unidades.map((u: any) => [u.nome, u.codigoIbge]));
      expect(codigos.Filial).toBe("3549904");
      expect(c.unidades.filter((u: any) => u.nome !== "Filial").map((u: any) => u.codigoIbge)).toEqual(c.unidades.length > 1 ? ["5208707"] : []);

      const ed = await chamar("clientes/[id]", "PUT", { tipoPessoa: "JURIDICA", nome: "Padaria Exemplo", cpfCnpj: "11.444.777/0001-61", cidade: "Olhos-d’Água", estado: "MG" }, { id: c.id });
      expect(ed.status, JSON.stringify(ed.json)).toBe(200);
      expect((await prisma.cliente.findUnique({ where: { id: c.id } })).codigoIbge).toBe("3145455");

      const fora = await chamar("clientes/[id]", "PUT", { tipoPessoa: "JURIDICA", nome: "Padaria Exemplo", cpfCnpj: "11.444.777/0001-61", cidade: "Cidade Inventada", estado: "MG" }, { id: c.id });
      expect(fora.status).toBe(200);
      const depois = await prisma.cliente.findUnique({ where: { id: c.id } });
      expect([depois.cidade, depois.codigoIbge]).toEqual(["Cidade Inventada", null]);
    });

    it("local: criar, editar inteiro e edição parcial (só a UF refaz o código com a cidade que já estava)", async () => {
      logar("e1");
      await prisma.cliente.create({ data: { id: "cL", empresaId: "e1", nome: "Rede", cpfCnpj: "22.222.222/0001-22" } });
      const r = await chamar("unidades", "POST", { clienteId: "cL", nome: "Loja", cidade: "Campinas", estado: "SP" });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect((await prisma.unidade.findUnique({ where: { id: r.json.id } })).codigoIbge).toBe("3509502");

      const put = await chamar("unidades/[id]", "PUT", { clienteId: "cL", nome: "Loja", cidade: "São Paulo", estado: "SP" }, { id: r.json.id });
      expect(put.status, JSON.stringify(put.json)).toBe(200);
      expect((await prisma.unidade.findUnique({ where: { id: r.json.id } })).codigoIbge).toBe("3550308");

      // Parcial: muda só o complemento = o código fica; muda só a UF = refaz (São Paulo/GO não existe = vazio)
      expect((await chamar("unidades/[id]", "PATCH", { complemento: "Bloco B" }, { id: r.json.id })).status).toBe(200);
      expect((await prisma.unidade.findUnique({ where: { id: r.json.id } })).codigoIbge).toBe("3550308");
      expect((await chamar("unidades/[id]", "PATCH", { estado: "GO" }, { id: r.json.id })).status).toBe(200);
      expect((await prisma.unidade.findUnique({ where: { id: r.json.id } })).codigoIbge).toBeNull();
    });

    it("empresa: mudar a cidade grava o código; salvar outra coisa não mexe no endereço", async () => {
      logar("e1");
      expect((await chamar("empresa", "PUT", { cidade: "Goiânia", estado: "GO" })).status).toBe(200);
      expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).codigoIbge).toBe("5208707");
      expect((await chamar("empresa", "PUT", { nomeFantasia: "Clima" })).status).toBe(200);
      expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).codigoIbge).toBe("5208707");
      // Só a cidade: a UF gravada completa a busca
      expect((await chamar("empresa", "PUT", { cidade: "sao jose dos campos" })).status).toBe(200);
      expect((await prisma.empresa.findUnique({ where: { id: "e1" } })).codigoIbge).toBeNull(); // está em SP, a UF gravada é GO
      expect((await prisma.empresa.findUnique({ where: { id: "e2" } })).codigoIbge).toBeNull(); // a outra empresa não muda
    });
  });

  describe("regra de ISS escolhe a cidade da lista", () => {
    const regra = (cidade: string, uf: string) => ({ cidade, uf, aliquotaISS: "2,5", issRetido: false, observacao: "", retIr: false, retPis: false, retCofins: false, retCsll: false, retInss: false });

    it("a lista não cria regra nenhuma: a tabela de cada empresa começa vazia", async () => {
      expect(await prisma.issMunicipio.count()).toBe(0);
    });
    it("cidade da lista = grava o nome oficial (acento, caixa) e o código", async () => {
      logar("e1");
      const r = await chamar("fiscal/iss-municipios", "POST", regra("sao jose dos campos", "sp"));
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      const g = await prisma.issMunicipio.findUnique({ where: { id: r.json.id } });
      expect([g.cidade, g.uf, g.codigoIbge, g.chave, g.empresaId]).toEqual(["São José dos Campos", "SP", "3549904", "SP|sao jose dos campos", "e1"]);
      // A outra empresa pode ter a mesma cidade com a regra dela
      logar("e2");
      expect((await chamar("fiscal/iss-municipios", "POST", regra("São José dos Campos", "SP"))).status).toBe(201);
    });
    it("cidade fora da lista da UF = 400 explicando; editar para fora da lista também", async () => {
      logar("e1");
      const r = await chamar("fiscal/iss-municipios", "POST", regra("Lugar Nenhum", "SP"));
      expect(r.status).toBe(400);
      expect(r.json.erro).toBe("Lugar Nenhum/SP não está na lista de municípios do IBGE: escolha a cidade na lista.");
      const ok = await chamar("fiscal/iss-municipios", "POST", regra("Goiânia", "GO"));
      const ed = await chamar("fiscal/iss-municipios/[id]", "PUT", regra("Goiânia Velha", "GO"), { id: ok.json.id });
      expect(ed.status).toBe(400);
      expect((await prisma.issMunicipio.findUnique({ where: { id: ok.json.id } })).cidade).toBe("Goiânia");
    });
    it("qualquer UF tem a lista (vem do código, não de carga): Niterói/RJ ganha o código", async () => {
      logar("e1");
      const r = await chamar("fiscal/iss-municipios", "POST", regra("niteroi", "RJ"));
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      const g = await prisma.issMunicipio.findUnique({ where: { id: r.json.id } });
      expect([g.cidade, g.codigoIbge]).toEqual(["Niterói", "3303302"]);
    });
  });
});
