/**
 * DADOS FISCAIS: PASSO A PASSO DA CIDADE e STATUS POR TIPO DE NOTA (22/12) — rota real com PostgreSQL real e o
 * emissor (PlugNotas) FALSO no fetch: nada sai da máquina.
 *  - GET /api/fiscal/cidade?codigo=: lê a cidade no emissor (só GET /nfse/cidades/{ibge}, com o token do ambiente da
 *    empresa) e confere com o que a empresa da sessão guardou; nunca devolve login, senha nem token; guarda 6 h;
 *  - sem o emissor ligado: 503 com o motivo; código inválido: 400; sem Financeiro › Fiscal: 403; 404 do emissor = cidade
 *    não atendida;
 *  - blocosFiscais: NFS-e e NF-e da empresa da sessão (as contagens não misturam outra empresa).
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/fiscal-cidade-pg --fileParallelism=false
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fiscal_cidade_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TOKEN = "token-sandbox-falso";
const SENHA_PREF = "Senha-Prefeitura-987";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const logar = (permissoes: Permissoes = FISCAL, empresaId = "e1") => { sessao.atual = { user: { id: `u-${empresaId}`, name: "x", email: "x@x.com", empresaId, role: "OPERADOR", permissoes } }; };

/** Cidades no emissor falso */
const CIDADES: Record<string, unknown> = {
  "5208707": { id: 5208707, nome: "Goiânia", uf: "GO", padrao: "ISSNET", login: true, senha: true, certificado: false, padraoNacional: { producao: true, homologacao: true, certificado: true } },
  "5201108": { id: 5201108, nome: "Anápolis", uf: "GO", padrao: "BETHA", login: true, senha: true, certificado: false, padraoNacional: { producao: false, homologacao: false } },
};
const chamadas: { url: string; metodo: string; token: string | null }[] = [];

describe.skipIf(!URL_PG)("passo a passo da cidade e status por tipo de nota (banco)", () => {
  let prisma: any;
  const get = async (codigo: string) => {
    const { GET } = await import("@/app/api/fiscal/cidade/route");
    const res = await GET(new NextRequest(`http://localhost/api/fiscal/cidade?codigo=${codigo}`));
    const texto = await res.text();
    return { status: res.status, texto, json: JSON.parse(texto) };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.ENCRYPTION_KEY = "chave-de-teste-0123456789abcdef0123456789";
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda", cnpj: "12345678000190", email: "e1@x.test", inscricaoMunicipal: "12345", inscricaoEstadual: null },
      { id: "e2", nome: "Outra Ltda", cnpj: "98765432000110", email: "e2@x.test", inscricaoEstadual: "1234567" },
    ] });
    // e1: Anápolis (sistema da prefeitura), só o LOGIN guardado (a senha falta); sem certificado
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", codigoMunicipio: "5201108", municipioNome: "Anápolis", municipioUf: "GO", status: "PENDENTE",
      prefeituraCripto: criptografar(JSON.stringify({ login: "clima.total" })) } });
    // e2: tem senha guardada, natureza, regra e produtos — nada disso pode aparecer para e1
    await prisma.empresaFiscal.create({ data: { empresaId: "e2", status: "ATIVO", certificadoId: "cert", certificadoValidoAte: new Date("2030-01-01"),
      prefeituraCripto: criptografar(JSON.stringify({ login: "outra", senha: SENHA_PREF })) } });
    await prisma.naturezaOperacao.create({ data: { empresaId: "e2", nome: "Venda", tipo: "VENDA", cfopDentroEstado: "5102", cfopForaEstado: "6102" } });
    await prisma.produto.createMany({ data: [
      { id: "p1", empresaId: "e1", nome: "Capacitor", ncm: null },
      { id: "p2", empresaId: "e1", nome: "Gás R410", ncm: "38247800" },
      { id: "p3", empresaId: "e1", nome: "Inativo", ncm: null, ativo: false },
      { id: "p4", empresaId: "e2", nome: "Outro", ncm: null },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    chamadas.length = 0;
    process.env.PLUGNOTAS_API_TOKEN = TOKEN;
    delete process.env.PLUGNOTAS_API_TOKEN_PRODUCAO;
    (await import("@/lib/nfse/cidade-server")).limparCacheCidades();
    logar();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      const token = new Headers(init.headers).get("x-api-key");
      chamadas.push({ url: String(url), metodo: String(init.method ?? "GET"), token });
      const m = /\/nfse\/cidades\/(\d{7})$/.exec(String(url));
      if (!m || token !== TOKEN) return new Response(JSON.stringify({ error: { message: "não autorizado" } }), { status: 401 });
      const c = CIDADES[m[1]];
      return c ? new Response(JSON.stringify(c), { status: 200 }) : new Response(JSON.stringify({ error: { message: "Cidade não encontrada" } }), { status: 404 });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("sistema da prefeitura: login feito, senha falta, inscrição feita; só um GET no emissor, com o token do ambiente", async () => {
    const r = await get("5201108");
    expect(r.status).toBe(200);
    expect(r.json.via).toBe("MUNICIPAL");
    expect(r.json.cidade).toEqual({ nome: "Anápolis", uf: "GO" });
    expect(Object.fromEntries(r.json.passos.map((p: any) => [p.id, p.estado]))).toEqual({ atendida: "feito", im: "feito", login: "feito", senha: "falta" });
    expect(r.json.completo).toBe(false);
    expect(chamadas).toEqual([{ url: "https://api.sandbox.plugnotas.com.br/nfse/cidades/5201108", metodo: "GET", token: TOKEN }]);
    // nada de credencial na resposta
    expect(r.texto).not.toContain("clima.total");
    expect(r.texto).not.toContain(TOKEN);
  });

  it("Padrão Nacional: certificado falta, login da prefeitura não é preciso; a segunda consulta vem do cache", async () => {
    const r = await get("5208707");
    expect(r.json.via).toBe("NACIONAL");
    expect(Object.fromEntries(r.json.passos.map((p: any) => [p.id, p.estado]))).toEqual({ atendida: "feito", im: "feito", certificado: "falta", prefeitura: "info" });
    await get("5208707");
    expect(chamadas).toHaveLength(1);
  });

  it("cidade que o emissor não atende (404): via nula e a falta explicada", async () => {
    const r = await get("1100015");
    expect(r.status).toBe(200);
    expect(r.json.via).toBeNull();
    expect(r.json.passos[0]).toMatchObject({ id: "atendida", estado: "falta" });
  });

  it("código inválido: 400 sem chamar o emissor; sem o emissor ligado: 503 com o motivo", async () => {
    expect((await get("123")).status).toBe(400);
    delete process.env.PLUGNOTAS_API_TOKEN;
    const r = await get("5208707");
    expect(r.status).toBe(503);
    expect(r.json.erro).toContain("emissor de NFS-e estiver ligado");
    expect(chamadas).toHaveLength(0);
  });

  it("o emissor recusou (401): erro legível, sem o token", async () => {
    process.env.PLUGNOTAS_API_TOKEN = "outro-token";
    const r = await get("5208707");
    expect(r.status).toBe(422);
    expect(r.json.erro).toContain("Não foi possível consultar a cidade no emissor");
    expect(r.texto).not.toContain("outro-token");
  });

  it("sem Financeiro › Fiscal: 403, sem chamar o emissor", async () => {
    logar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await get("5208707")).status).toBe(403);
    expect(chamadas).toHaveLength(0);
  });

  it("outra empresa vê os PRÓPRIOS dados guardados (a senha da e2 conta só para a e2)", async () => {
    logar(permissoesTotais(), "e2");
    const r = await get("5201108");
    // e2 não tem inscrição municipal; tem login e senha guardados
    expect(Object.fromEntries(r.json.passos.map((p: any) => [p.id, p.estado]))).toMatchObject({ im: "falta", login: "feito", senha: "feito" });
    expect(r.texto).not.toContain(SENHA_PREF);
  });

  it("blocos da empresa da sessão: NFS-e desconfigurada, sem certificado; regras de NF-e sem IE e 1 produto sem NCM (o inativo e o da outra empresa não contam)", async () => {
    const { carregarEmitente } = await import("@/lib/nfse/emitente-server");
    const { blocosFiscais } = await import("@/lib/nfse/status-notas-server");
    const r = await blocosFiscais("e1", await carregarEmitente("e1"));
    const l = Object.fromEntries(r.blocos.flatMap((b) => b.linhas).map((x) => [x.id, x]));
    expect(l["emissao-nfse"].estado).toBe("DESCONFIGURADO");
    expect(l.certificado).toMatchObject({ estado: "DESCONFIGURADO", acao: "Enviar certificado" });
    expect(l["regras-nfe"].detalhe).toBe("Falta: inscrição estadual (em Dados da empresa); natureza de operação; regra fiscal; NCM em 1 produto.");
    const r2 = await blocosFiscais("e2", await carregarEmitente("e2"));
    const l2 = Object.fromEntries(r2.blocos.flatMap((b) => b.linhas).map((x) => [x.id, x]));
    expect(l2["emissao-nfse"].estado).toBe("CONFIGURADO");
    expect(l2.certificado).toMatchObject({ estado: "CONFIGURADO", detalhe: "Válido até 01/01/2030." });
    expect(l2["regras-nfe"].detalhe).toBe("Falta: regra fiscal; NCM em 1 produto.");
    expect(r2.alertas).toEqual([]);
  });

});
