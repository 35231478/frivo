/**
 * Configurações › Acesso e módulos: cada opção age, nos dois sentidos, com o Prisma real num PostgreSQL real.
 *  - módulo desligado: os avisos (celular, sino e e-mail) dele saem das preferências, e a rotina da IA não gera OS do PMOC;
 *  - "Minha empresa vende": sem Produto, a inscrição estadual não sai no cabeçalho; sem Serviço, a municipal.
 *   PG_TESTE_URL="postgresql://postgres@localhost/frivo_qa_r1" npx vitest run tests/unit/config-acesso-modulos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { timbreEmpresa } from "@/lib/orcamentos/proposta";
import { tiposEmailDoUsuario } from "@/lib/notificacoes-email/tipos";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_acesso_modulos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const mocks = vi.hoisted(() => ({ desligados: new Set<string>() }));
vi.mock("@/lib/modulos/servidor", async (o) => ({
  ...(await o<typeof import("@/lib/modulos/servidor")>()),
  modulosDesligados: vi.fn(async () => mocks.desligados), temModulo: vi.fn(async (_: string, m: string) => !mocks.desligados.has(m)),
}));

vi.setConfig({ testTimeout: 90_000 });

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
});

describe.skipIf(!URL_PG)("avisos e rotina (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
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
