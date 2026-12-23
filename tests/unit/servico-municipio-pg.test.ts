/**
 * Impostos por cidade de prestação NO SERVIÇO (Frente F, item 7) — rotas reais, Prisma real, PostgreSQL real. Prova:
 *  - a regra é do serviço da empresa: serviço de outra empresa = 404; outra empresa não lista, não edita, não tira;
 *    a mesma cidade no serviço = 409; validação; RBAC: só quem tem Financeiro › Fiscal (NFS-e);
 *  - a retenção herdada (a do "Faturar" e da medição do contrato) usa a regra do serviço no município de incidência,
 *    MESMO SEM nenhuma cidade em ISS por município (antes, tabela vazia = nada a ler);
 *  - "ISS devido no local" na regra do serviço leva o ISS para a cidade do local da OS;
 *  - tirar a cidade volta à regra de baixo.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/servico-municipio-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_servmun_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}
const LISTA = "servicos/[id]/municipios";
const ITEM = "servicos/[id]/municipios/[regraId]";

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Impostos por cidade de prestação no serviço (PostgreSQL real)", () => {
  let prisma: any;
  let retencoesHerdadas: typeof import("@/lib/financeiro/retencoes-server").retencoesHerdadas;
  const reter = () => retencoesHerdadas("e1", { valorTotal: 1000, valorLiquido: 1000, linhas: [{ tipo: "SERVICO", valorTotal: 1000, servicoId: "sManu", ordemServicoId: "osCamp" }] }, { clienteId: "c1" });
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ retencoesHerdadas } = await import("@/lib/financeiro/retencoes-server"));

    await prisma.empresa.createMany({ data: [
      // o prestador fica em Santos (município de incidência padrão)
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com", cidade: "Santos", estado: "SP" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 3 } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Rede Exemplo", cpfCnpj: "11.111.111/0001-11", cidade: "São Paulo", estado: "SP" } });
    await prisma.unidade.create({ data: { id: "uCamp", empresaId: "e1", clienteId: "c1", nome: "Loja Campinas", cidade: "Campinas", estado: "SP" } });
    await prisma.servico.createMany({ data: [
      { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5 },
      { id: "sOutra", empresaId: "e2", nome: "Da outra", codigo: "OUT01", codigoLc116: "14.01", aliquotaISS: 5 },
    ] });
    await prisma.ordemServico.create({ data: { id: "osCamp", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "uCamp", criadoPorId: "uA", descricao: "Preventiva" } });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("sem regra nenhuma: o cadastro do serviço, como sempre", async () => {
    expect((await reter()).campos).toMatchObject({ retIssAliquota: null });
  });

  it("incluir, validar, não repetir a cidade, editar; só do serviço da empresa", async () => {
    expect((await chamar(LISTA, "POST", { id: "sManu" }, { cidade: "Santos", uf: "ZZ" })).status).toBe(400);
    expect((await chamar(LISTA, "POST", { id: "sManu" }, { cidade: "Santos", uf: "SP", codigoMunicipal: "14 01" })).status).toBe(400);
    expect((await chamar(LISTA, "POST", { id: "sOutra" }, { cidade: "Santos", uf: "SP" })).status).toBe(404);
    const santos = await chamar(LISTA, "POST", { id: "sManu" }, { cidade: "Santos", uf: "SP", aliquotaISS: "2", issRetido: true, codigoMunicipal: "07.02" });
    expect(santos.status).toBe(201);
    ids.santos = santos.json.id;
    expect((await chamar(LISTA, "POST", { id: "sManu" }, { cidade: "santos", uf: "sp" })).status).toBe(409);
    const lista = await chamar(LISTA, "GET", { id: "sManu" });
    expect(lista.json).toEqual([expect.objectContaining({ cidade: "Santos", uf: "SP", chave: "SP|santos", aliquotaISS: 2, issRetido: true, codigoMunicipal: "07.02", codigoIbge: expect.stringMatching(/^\d{7}$/) })]);
    expect((await chamar(ITEM, "PUT", { id: "sManu", regraId: ids.santos }, { cidade: "Santos", uf: "SP", aliquotaISS: "2,5", issRetido: true })).status).toBe(200);
    expect(Number((await prisma.servicoMunicipio.findUnique({ where: { id: ids.santos } })).aliquotaISS)).toBe(2.5);
    // o id da regra pelo serviço errado = 404
    expect((await chamar(ITEM, "PUT", { id: "sOutra", regraId: ids.santos }, { cidade: "Santos", uf: "SP" })).status).toBe(404);
  });

  it("outra empresa não vê, não edita, não tira; sem Financeiro › Fiscal = 403", async () => {
    logar("e2");
    expect((await chamar(LISTA, "GET", { id: "sManu" })).status).toBe(404);
    expect((await chamar(ITEM, "PUT", { id: "sManu", regraId: ids.santos }, { cidade: "Santos", uf: "SP", aliquotaISS: "9" })).status).toBe(404);
    expect((await chamar(ITEM, "DELETE", { id: "sManu", regraId: ids.santos })).status).toBe(404);
    expect(await prisma.servicoMunicipio.count({ where: { id: ids.santos } })).toBe(1);

    logar("e1", montarPermissoes({ financeiro: ["visualizar", "medicoes"], cadastros: ["visualizar", "editar"] }), "OPERADOR");
    expect((await chamar(LISTA, "GET", { id: "sManu" })).status).toBe(403);
    expect((await chamar(LISTA, "POST", { id: "sManu" }, { cidade: "Campinas", uf: "SP" })).status).toBe(403);
    expect((await chamar(ITEM, "DELETE", { id: "sManu", regraId: ids.santos })).status).toBe(403);
    logar("e1", montarPermissoes({ financeiro: ["visualizar", "fiscal"] }), "OPERADOR");
    expect((await chamar(LISTA, "GET", { id: "sManu" })).json).toHaveLength(1);
    logar();
  });

  it("a retenção herdada usa a regra do serviço no município do prestador, mesmo sem cidade em ISS por município", async () => {
    expect(await prisma.issMunicipio.count()).toBe(0);
    expect((await reter()).campos).toMatchObject({ retIssAliquota: 2.5 });
  });

  it("'ISS devido no local' na regra do serviço leva o ISS para a cidade da OS; tirar volta à regra de baixo", async () => {
    const camp = await chamar(LISTA, "POST", { id: "sManu" }, { cidade: "Campinas", uf: "SP", aliquotaISS: "4", issRetido: true, issDevidoNoLocal: true });
    expect(camp.status).toBe(201);
    expect((await reter()).campos).toMatchObject({ retIssAliquota: 4 });
    expect((await chamar(ITEM, "DELETE", { id: "sManu", regraId: camp.json.id })).status).toBe(200);
    expect((await reter()).campos).toMatchObject({ retIssAliquota: 2.5 });
    expect((await chamar(ITEM, "DELETE", { id: "sManu", regraId: ids.santos })).status).toBe(200);
    expect((await reter()).campos).toMatchObject({ retIssAliquota: null });
  });

  it("apagar o serviço leva as cidades dele", async () => {
    await chamar(LISTA, "POST", { id: "sManu" }, { cidade: "Santos", uf: "SP", aliquotaISS: "2" });
    await prisma.servico.delete({ where: { id: "sManu" } });
    expect(await prisma.servicoMunicipio.count()).toBe(0);
  });
});
