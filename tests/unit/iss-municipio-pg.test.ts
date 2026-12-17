/**
 * ISS por município (anotações 01/12, B) — rotas reais, Prisma real, PostgreSQL real. Prova:
 *  - a tabela é da empresa: lista só a dela; editar/tirar a de outra = 404; a mesma cidade (com ou sem acento) = 409;
 *    validação (UF, alíquota); RBAC: só quem tem Financeiro › Fiscal (NFS-e);
 *  - a retenção herdada (a mesma do "Faturar" e da medição do contrato) usa a cidade do LOCAL DE PRESTAÇÃO: local da OS
 *    → local do orçamento → local único do contrato → cidade do cliente; cidade fora da tabela = o cadastro do serviço;
 *  - a prévia da NFS-e sai com a alíquota/retenção da cidade, uma nota por cidade com regra própria;
 *  - a prévia do contrato usa o local único escolhido (locais em cidades diferentes = a cidade do cliente);
 *  - sem nenhuma cidade na tabela, tudo como sempre foi.
 * 17/12, item 2: o ISS segue o município de INCIDÊNCIA (padrão o do prestador). A regra de uma cidade de local só vale
 * para o ISS quando ela está marcada "ISS devido no local" — Campinas é marcada aqui para provar a ordem do local.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/iss-municipio-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_issmun_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// O código IBGE do tomador não sai para a internet no teste
vi.mock("@/lib/nfse/municipio", async (orig) => ({ ...(await orig<typeof import("@/lib/nfse/municipio")>()), buscarMunicipio: vi.fn(async () => null) }));

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("ISS por município (PostgreSQL real)", () => {
  let prisma: any;
  let retencoesHerdadas: typeof import("@/lib/financeiro/retencoes-server").retencoesHerdadas;

  /** Retenções de R$ 1.000 de um serviço, na linha dada */
  const reter = (linha: Record<string, unknown>, ctx: { clienteId: string; contratoId?: string | null }) =>
    retencoesHerdadas("e1", { valorTotal: 1000, valorLiquido: 1000, linhas: [{ tipo: "SERVICO", valorTotal: 1000, servicoId: "sManu", ...linha }] }, ctx);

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
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 3 } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      // sede em São Paulo (fora da tabela), locais em Campinas, Santos e São Paulo
      { id: "c1", empresaId: "e1", nome: "Rede Exemplo", cpfCnpj: "11.111.111/0001-11", cidade: "São Paulo", estado: "SP" },
      // sede em Campinas (na tabela), sem local
      { id: "c2", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "22.222.222/0001-22", cidade: "CAMPINAS", estado: "sp" },
      { id: "cX", empresaId: "e2", nome: "Outro", cpfCnpj: "55.555.555/0001-55", cidade: "Campinas", estado: "SP" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uCamp", empresaId: "e1", clienteId: "c1", nome: "Loja Campinas", cidade: "Campinas", estado: "SP" },
      { id: "uCamp2", empresaId: "e1", clienteId: "c1", nome: "Depósito Campinas", cidade: "Campinas", estado: "SP" },
      { id: "uSantos", empresaId: "e1", clienteId: "c1", nome: "Loja Santos", cidade: "Santos", estado: "SP" },
      { id: "uSp", empresaId: "e1", clienteId: "c1", nome: "Loja SP", cidade: "São Paulo", estado: "SP" },
    ] });
    // O cadastro do serviço (o padrão): ISS 5% não retido, retém IR 1,5%
    await prisma.servico.create({ data: { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", aliquotaISS: 5, retIr: true, aliquotaIR: 1.5, aliquotaCSLL: 1 } });
    await prisma.ordemServico.createMany({ data: [
      { id: "osCamp", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "uCamp", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "osSp", empresaId: "e1", numero: "OS-2", clienteId: "c1", unidadeId: "uSp", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "osSemLocal", empresaId: "e1", numero: "OS-3", clienteId: "c1", criadoPorId: "uA", descricao: "Corretiva" },
    ] });
    await prisma.contrato.createMany({ data: [
      { id: "ctCamp", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01") },
      { id: "ctMisto", empresaId: "e1", clienteId: "c1", numero: "CT-2", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01") },
    ] });
    await prisma.contratoUnidade.createMany({ data: [
      { contratoId: "ctCamp", unidadeId: "uCamp" }, { contratoId: "ctCamp", unidadeId: "uCamp2" },
      { contratoId: "ctMisto", unidadeId: "uCamp" }, { contratoId: "ctMisto", unidadeId: "uSantos" },
    ] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("sem nenhuma cidade na tabela: a retenção é a do cadastro do serviço, como sempre", async () => {
    expect((await reter({ ordemServicoId: "osCamp" }, { clienteId: "c1" })).campos).toMatchObject({ retIssAliquota: null, retIrAliquota: 1.5 });
  });

  it("a tabela: incluir, validar, não repetir a cidade (com ou sem acento), editar, listar só a da empresa; RBAC", async () => {
    expect((await chamar("fiscal/iss-municipios", "POST", {}, { cidade: "Campinas", uf: "ZZ" })).status).toBe(400);
    expect((await chamar("fiscal/iss-municipios", "POST", {}, { cidade: "Campinas", uf: "SP", aliquotaISS: "101" })).status).toBe(400);
    const c = await chamar("fiscal/iss-municipios", "POST", {}, { cidade: "Campinas", uf: "SP", aliquotaISS: "2", issRetido: true, retIr: false });
    expect(c.status).toBe(201);
    expect((await chamar("fiscal/iss-municipios", "POST", {}, { cidade: "campinas ", uf: "sp" })).status).toBe(409);
    const santos = await chamar("fiscal/iss-municipios", "POST", {}, { cidade: "Santos", uf: "SP", aliquotaISS: "4", issRetido: false, retCsll: true });
    expect(santos.status).toBe(201);
    // renomear Santos para Campinas = repetir
    expect((await chamar("fiscal/iss-municipios/[id]", "PUT", { id: santos.json.id }, { cidade: "Campinas", uf: "SP" })).status).toBe(409);
    expect((await chamar("fiscal/iss-municipios/[id]", "PUT", { id: santos.json.id }, { cidade: "Santos", uf: "SP", aliquotaISS: "4,5", retCsll: true })).status).toBe(200);
    const lista = await chamar("fiscal/iss-municipios", "GET");
    expect(lista.json.map((r: any) => `${r.cidade}:${r.aliquotaISS}:${r.issRetido}:${r.retCsll}`)).toEqual(["Campinas:2:true:false", "Santos:4.5:false:true"]);

    // outra empresa: não vê, não edita, não tira; a mesma cidade entra na dela
    logar("e2");
    expect((await chamar("fiscal/iss-municipios", "GET")).json).toEqual([]);
    expect((await chamar("fiscal/iss-municipios/[id]", "PUT", { id: c.json.id }, { cidade: "Campinas", uf: "SP", aliquotaISS: "9" })).status).toBe(404);
    expect((await chamar("fiscal/iss-municipios/[id]", "DELETE", { id: c.json.id })).status).toBe(404);
    expect((await chamar("fiscal/iss-municipios", "POST", {}, { cidade: "Campinas", uf: "SP", aliquotaISS: "9" })).status).toBe(201);
    expect(Number((await prisma.issMunicipio.findUnique({ where: { id: c.json.id } })).aliquotaISS)).toBe(2);

    // sem Financeiro › Fiscal: 403 (ler e gravar)
    logar("e1", montarPermissoes({ financeiro: ["visualizar", "medicoes"] }), "OPERADOR");
    expect((await chamar("fiscal/iss-municipios", "GET")).status).toBe(403);
    expect((await chamar("fiscal/iss-municipios", "POST", {}, { cidade: "Santos", uf: "SP" })).status).toBe(403);
    expect((await chamar("fiscal/iss-municipios/[id]", "DELETE", { id: c.json.id })).status).toBe(403);
    logar("e1", montarPermissoes({ financeiro: ["visualizar", "fiscal"] }), "OPERADOR");
    expect((await chamar("fiscal/iss-municipios", "GET")).json).toHaveLength(2);
    logar();
  });

  it("retenção herdada pela cidade do local de prestação: OS → orçamento → contrato → cliente; fora da tabela = o serviço", async () => {
    // 17/12, item 2: sem a exceção, Campinas é só o local: o ISS não é devido lá (vale o serviço); as federais de
    // Campinas (nenhuma) continuam valendo pelo local
    expect((await reter({ ordemServicoId: "osCamp" }, { clienteId: "c1" })).campos).toMatchObject({ retIssAliquota: null, retIrAliquota: null });
    await prisma.issMunicipio.updateMany({ where: { empresaId: "e1", chave: "SP|campinas" }, data: { issDevidoNoLocal: true } });
    // Campinas: ISS 2% retido, sem IR
    const campinas = { retIssAliquota: 2, retIrAliquota: null, retCsllAliquota: null };
    const padrao = { retIssAliquota: null, retIrAliquota: 1.5, retCsllAliquota: null };
    expect((await reter({ ordemServicoId: "osCamp" }, { clienteId: "c1" })).campos).toMatchObject(campinas);
    // local da OS em São Paulo (fora da tabela): o serviço, mesmo com o contrato em Campinas
    expect((await reter({ ordemServicoId: "osSp" }, { clienteId: "c1", contratoId: "ctCamp" })).campos).toMatchObject(padrao);
    // OS sem local: o contrato (local único Campinas)
    expect((await reter({ ordemServicoId: "osSemLocal", contratoId: "ctCamp" }, { clienteId: "c1" })).total).toBe(20);
    expect((await reter({ ordemServicoId: "osSemLocal" }, { clienteId: "c1" })).total).toBe(15);
    // contrato com locais em duas cidades: a cidade do cliente (São Paulo, fora da tabela)
    expect((await reter({}, { clienteId: "c1", contratoId: "ctMisto" })).campos).toMatchObject(padrao);
    // nada além do cliente: a cidade dele (c2 em Campinas)
    expect((await reter({}, { clienteId: "c2" })).campos).toMatchObject(campinas);
    // Santos: ISS 4,5% não retido, retém CSLL com a alíquota do serviço (1%)
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-4", clienteId: "c1", unidadeId: "uSantos", criadoPorId: "uA", descricao: "x" } });
    expect((await reter({ ordemServicoId: os.id }, { clienteId: "c1" })).campos).toMatchObject({ retIssAliquota: null, retIrAliquota: null, retCsllAliquota: 1 });
    // o local do orçamento vale quando a linha não tem OS
    const orc = await prisma.orcamento.create({ data: { empresaId: "e1", clienteId: "c1", codigo: "ORC-1", nome: "Orçamento", criadoPorId: "uA", tokenPublico: "tok-orc1", unidadeId: "uCamp" } });
    expect((await reter({ orcamentoId: orc.id }, { clienteId: "c1" })).campos).toMatchObject(campinas);
    // a OS de outra empresa não empresta o local dela
    expect((await retencoesHerdadas("e2", { valorTotal: 1000, valorLiquido: 1000, linhas: [{ tipo: "SERVICO", valorTotal: 1000, servicoId: "sManu", ordemServicoId: "osCamp" }] }, { clienteId: "cX" })).total).toBe(0);
  });

  it("prévia da NFS-e: alíquota e retenção da cidade, uma nota por cidade com regra própria", async () => {
    await prisma.medicao.create({ data: {
      id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-1", tipo: "ADICIONAL", status: "PC_RECEBIDO", valorTotal: 300, valorLiquido: 300, tokenPublico: "tok-m1",
      itens: { create: [
        { id: "i1", tipo: "SERVICO", servicoId: "sManu", ordemServicoId: "osCamp", descricao: "Campinas", quantidade: 1, valorUnitario: 100, valorTotal: 100, ordem: 0 },
        { id: "i2", tipo: "SERVICO", servicoId: "sManu", ordemServicoId: "osSp", descricao: "São Paulo", quantidade: 1, valorUnitario: 200, valorTotal: 200, ordem: 1 },
      ] },
    } });
    const { previaEmissao } = await import("@/lib/nfse/emissao-server");
    const p = await previaEmissao("e1", "m1");
    expect(p.grupos).toHaveLength(2);
    const camp = p.grupos.find((g: any) => g.municipio === "Campinas/SP")!;
    expect(camp).toMatchObject({ aliquota: 2, retido: true, valorServicos: 100 });
    expect(camp.rotulo).toContain("ISS de Campinas/SP");
    expect(p.grupos.find((g: any) => g.municipio === null)).toMatchObject({ aliquota: 5, retido: false, valorServicos: 200 });
  });

  it("prévia do contrato: o local único escolhido; locais em cidades diferentes = a cidade do cliente; RBAC de contratos", async () => {
    const previa = (q: string) => chamar("contratos/previa-cobranca", "GET", {}, undefined, `?servicoId=sManu&valor=1000${q}`);
    const camp = await previa("&clienteId=c1&unidadeIds=uCamp,uCamp2");
    expect(camp.json).toMatchObject({ municipioIss: "Campinas/SP", total: 20, liquido: 980 });
    expect((await previa("&clienteId=c1&unidadeIds=uCamp,uSantos")).json).toMatchObject({ municipioIss: null, total: 15 });
    expect((await previa("")).json).toMatchObject({ municipioIss: null, total: 15 });
    // cliente de outra empresa não vale (a regra não se aplica)
    expect((await previa("&clienteId=cX")).json).toMatchObject({ municipioIss: null, total: 15 });
    // local de outro cliente não entra: só a cidade do cliente
    expect((await previa("&clienteId=c2&unidadeIds=uSantos")).json).toMatchObject({ municipioIss: "Campinas/SP" });
  });

  it("tirar a cidade da tabela volta ao padrão (o cadastro do serviço)", async () => {
    const [campinas] = (await chamar("fiscal/iss-municipios", "GET")).json;
    expect((await chamar("fiscal/iss-municipios/[id]", "DELETE", { id: campinas.id })).status).toBe(200);
    expect((await reter({ ordemServicoId: "osCamp" }, { clienteId: "c1" })).campos).toMatchObject({ retIssAliquota: null, retIrAliquota: 1.5 });
  });
});
