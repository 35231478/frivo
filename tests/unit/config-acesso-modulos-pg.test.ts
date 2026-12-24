/**
 * Configurações › Acesso e módulos: cada opção age, nos dois sentidos, com o Prisma real num PostgreSQL real.
 *  - Limite de gasto da IA: abaixo do gasto, o chat para (429) sem chamar a IA; acima, responde; fora da faixa, não grava;
 *  - módulo desligado: os avisos (celular, sino e e-mail) dele saem das preferências, e a rotina da IA não gera OS do PMOC;
 *  - "Minha empresa vende": sem Produto, a inscrição estadual não sai no cabeçalho; sem Serviço, a municipal.
 *   PG_TESTE_URL="postgresql://postgres@localhost/frivo_qa_r1" npx vitest run tests/unit/config-acesso-modulos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import { timbreEmpresa } from "@/lib/orcamentos/proposta";
import { tiposEmailDoUsuario } from "@/lib/notificacoes-email/tipos";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_acesso_modulos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const mocks = vi.hoisted(() => ({ sessao: null as any, desligados: new Set<string>(), responder: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => mocks.sessao) }));
vi.mock("@/lib/ia/assistente", async (o) => ({ ...(await o<typeof import("@/lib/ia/assistente")>()), responderPergunta: mocks.responder, registrarUso: vi.fn(async () => {}) }));
vi.mock("@/lib/modulos/servidor", async (o) => ({
  ...(await o<typeof import("@/lib/modulos/servidor")>()),
  modulosDesligados: vi.fn(async () => mocks.desligados), temModulo: vi.fn(async (_: string, m: string) => !mocks.desligados.has(m)),
}));

vi.setConfig({ testTimeout: 90_000 });
const logar = (permissoes = permissoesTotais(), role = "ADMIN") => {
  mocks.sessao = { user: { id: "uA", name: "Ana", email: "ana@ficticio.test", empresaId: "e1", role, permissoes, tecnicoId: null } };
};

describe("Minha empresa vende e os avisos por e-mail (sem banco)", () => {
  it("inscrição estadual segue Produto e municipal segue Serviço", () => {
    const e = { nome: "Clima Teste", cnpj: "45723174000110", inscricaoEstadual: "111222333", inscricaoMunicipal: "998877" };
    const texto = (x: object) => JSON.stringify(timbreEmpresa({ ...e, ...x } as any));
    expect(texto({})).toMatch(/IE 111222333.*IM 998877/);
    expect(texto({ vendeProduto: true, vendeServico: true })).toMatch(/IE 111222333.*IM 998877/);
    expect(texto({ vendeProduto: false })).not.toContain("IE 111222333");
    expect(texto({ vendeProduto: false })).toContain("IM 998877");
    expect(texto({ vendeServico: false })).toContain("IE 111222333");
    expect(texto({ vendeServico: false })).not.toContain("IM 998877");
  });

  it("e-mail de módulo desligado não é oferecido", () => {
    const ids = (d: string[]) => tiposEmailDoUsuario(permissoesTotais(), "OPERADOR", new Set(d)).map((t) => t.id);
    expect(ids([])).toContain("ORCAMENTO_RESPOSTA");
    expect(ids(["orcamentos"])).not.toContain("ORCAMENTO_RESPOSTA");
    expect(ids(["orcamentos"])).toContain("RESUMO_FINANCEIRO");
  });

  it("todo lugar que confere o limite por hora confere o do mês (chamada nova à IA não escapa)", () => {
    const arquivos = globSync("{app,lib}/**/*.ts", { cwd: RAIZ }).filter((f) => readFileSync(path.join(RAIZ, f), "utf8").includes("await perguntasNaUltimaHora("));
    expect(arquivos.length).toBeGreaterThan(10);
    expect(arquivos.filter((f) => !readFileSync(path.join(RAIZ, f), "utf8").includes("await bloqueioDoMes("))).toEqual([]);
  });
});

describe.skipIf(!URL_PG)("limite da IA, avisos e rotina (PostgreSQL real)", () => {
  let prisma: any;
  const limite = async (valor: unknown) => {
    const { PUT } = await import("@/app/api/configuracoes/limite-ia/route");
    const r = await PUT(new NextRequest("http://localhost/x", { method: "PUT", body: JSON.stringify({ limite: valor }) }));
    return { status: r.status, json: await r.json() };
  };
  const perguntar = async () => {
    const { POST } = await import("@/app/api/ia/chat/route");
    const r = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ pergunta: "Quais OS vencem hoje?" }) }));
    return { status: r.status, json: await r.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.ANTHROPIC_API_KEY = "chave-de-teste";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/ia/chat/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.iaUso.createMany({ data: [
      { empresaId: "e1", usuarioId: "uA", modelo: "m", pergunta: "x", custoUsd: 12 },
      { empresaId: "e2", usuarioId: "uB", modelo: "m", pergunta: "x", custoUsd: 900 },
      { empresaId: "e1", usuarioId: "uA", modelo: "m", pergunta: "antiga", custoUsd: 900, criadoEm: new Date("2020-01-10T12:00:00Z") },
    ] });
    mocks.responder.mockResolvedValue({ resposta: "Nenhuma.", ferramentas: [], uso: { entrada: 1, saida: 1, cacheLeitura: 0, cacheEscrita: 0 }, modelo: "m", custoUsd: 0, pistas: [] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("limite acima do gasto do mês: responde; no gasto ou abaixo: 429, sem chamar a IA; de volta ao padrão, responde", async () => {
    expect(await limite(12.5)).toEqual({ status: 200, json: { limite: 12.5 } });
    expect((await perguntar()).status).toBe(200);
    expect(mocks.responder).toHaveBeenCalledTimes(1);
    expect((await limite(12)).status).toBe(200);
    expect(await perguntar()).toMatchObject({ status: 429, json: { erro: "A empresa chegou ao limite de gasto deste mês (US$ 12,00). Fale com o administrador." } });
    expect(mocks.responder).toHaveBeenCalledTimes(1);
    expect(await limite(null)).toEqual({ status: 200, json: { limite: 50 } });
    expect((await perguntar()).status).toBe(200);
  });

  it("fora da faixa, vazio ou sem Configurações › Gerenciar: nada é gravado", async () => {
    await limite(20);
    for (const ruim of [0, -5, 5001, "10", undefined]) expect((await limite(ruim)).status).toBe(400);
    logar(permissoesVazias(), "OPERADOR");
    expect((await limite(30)).status).toBe(403);
    logar();
    const { limiteMensal } = await import("@/lib/ia/limite-mes");
    expect(await limiteMensal("e1")).toBe(20);
    expect(await limiteMensal("e2")).toBe(50);
  });

  it("aviso de módulo desligado sai das preferências; a despesa continua para o técnico", async () => {
    const { tiposDaEmpresa } = await import("@/lib/push/tipos-server");
    const ids = async (q: object = {}) => (await tiposDaEmpresa({ empresaId: "e1", q: { permissoes: permissoesTotais(), role: "ADMIN", restrito: false, ...q } as any })).map((t) => t.id);
    expect(await ids()).toEqual(expect.arrayContaining(["PAGAMENTO_RECEBIDO", "CONTA_VENCE", "DESPESA"]));
    mocks.desligados = new Set(["financeiro"]);
    const sem = await ids();
    for (const t of ["PAGAMENTO_RECEBIDO", "CONTA_VENCE", "DESPESA"]) expect(sem).not.toContain(t);
    expect(sem).toContain("ORCAMENTO_RESPOSTA");
    expect(await ids({ temTecnico: true })).toContain("DESPESA");
    mocks.desligados = new Set();
  });

  it("rotina da IA (nível 3): com o PMOC desligado, a empresa é pulada; ligado, segue", async () => {
    const { rodarAutonomiaNivel3 } = await import("@/lib/ia/autonomia-rotina-server");
    await prisma.iaAutonomia.create({ data: { empresaId: "e1", tipo: "gerar_os_pmoc", nivel: 3, atualizadoPor: "uA" } });
    mocks.desligados = new Set(["pmoc"]);
    expect((await rodarAutonomiaNivel3()).puladas).toContainEqual({ empresaId: "e1", motivo: "PMOC desligado" });
    mocks.desligados = new Set();
    expect((await rodarAutonomiaNivel3()).puladas).not.toContainEqual({ empresaId: "e1", motivo: "PMOC desligado" });
  });
});
