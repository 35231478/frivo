/**
 * Anotação do dono (30/11): a OS periódica nasce num lugar só — o plano de manutenção (PMOC). O contrato deixou de
 * gerar OS (dois lugares gerando = OS duplicada). Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - salvar o contrato (POST e PUT) com a recorrência de OS (a do contrato e a por local) não cria OS nenhuma;
 *  - o PUT não apaga nem recria as linhas antigas da recorrência por local (aditivo: o dado fica, só não gera);
 *  - a rotina diária (rota real do cron, com o segredo) não cria OS de contrato e não devolve mais `osRecorrentes`;
 *  - o "Gerar OS" do relatório responde 410 com o caminho certo, pede a permissão de antes e não cria nada;
 *  - as OS que o contrato já tinha gerado continuam como estavam.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/contrato-sem-os-periodica-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ctsemos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const CRON = "segredo-do-cron-de-teste";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => ({ ok: true })), enviarMedicao: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); } }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const ADMIN = () => ({ user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } });

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, headers: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json", ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 90_000 });
const em = (iso: string) => vi.setSystemTime(new Date(iso));

describe.skipIf(!URL_PG)("o contrato não gera OS periódica: ela vem do plano de manutenção (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const osDe = (empresaId = "e1") => prisma.ordemServico.count({ where: { empresaId } });
  const salvar = async (dados: Record<string, unknown> = {}) => {
    const b = {
      clienteId: "c1", numero: `CT-O${String(++seq).padStart(2, "0")}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
      dataInicio: "2026-09-01", recorrencia: true, frequenciaRecorrencia: "MENSAL", diaRecorrencia: 20, unidadeIds: ["un1"],
      recorrenciasLocais: [{ unidadeId: "un1", ativa: true, frequencia: "MENSAL", tipoOsId: null, tecnicoId: null, dataPrimeiraOs: "2026-12-10" }],
      ...dados,
    };
    const r = await chamar("contratos", "POST", {}, b);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return { id: r.json.id as string, corpo: b };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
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
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e2", nome: "Padaria", cpfCnpj: "22.222.222/0001-22" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco B" } });
    vi.useFakeTimers({ toFake: ["Date"] });
    em("2026-11-15T15:00:00.000Z");
    sessao.atual = ADMIN();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("POST com a recorrência do contrato e a por local: o contrato nasce, nenhuma OS nasce e a recorrência por local não é gravada", async () => {
    const { id } = await salvar();
    expect(await prisma.ordemServico.count({ where: { contratoId: id } })).toBe(0);
    expect(await prisma.contratoRecorrenciaLocal.count({ where: { contratoId: id } })).toBe(0);
  });

  it("PUT de um contrato que JÁ tinha recorrência (dado antigo): não gera OS e não mexe nas linhas antigas nem nas OS já geradas", async () => {
    // O contrato como estava antes desta mudança: recorrência ligada, um local com recorrência e uma OS já gerada
    const ct = await prisma.contrato.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "CT-ANTIGO", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2026-09-01T12:00:00.000Z"),
      recorrencia: true, frequenciaRecorrencia: "MENSAL", diaRecorrencia: 20, unidades: { create: [{ unidadeId: "un1" }] },
      recorrenciasLocais: { create: [{ empresaId: "e1", unidadeId: "un1", ativa: true, frequencia: "MENSAL", dataPrimeiraOs: new Date("2026-10-10T12:00:00.000Z") }] },
    } });
    await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-ANT-1", clienteId: "c1", contratoId: ct.id, criadoPorId: "uA", status: "AGENDADA", origem: "RECORRENTE", periodoRecorrencia: "2026-12", descricao: "Gerada antes" } });
    const linhasAntes = await prisma.contratoRecorrenciaLocal.findMany({ where: { contratoId: ct.id } });

    const r = await chamar("contratos/[id]", "PUT", { id: ct.id }, {
      clienteId: "c1", numero: "CT-ANTIGO", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: "2026-09-01",
      recorrencia: true, frequenciaRecorrencia: "MENSAL", diaRecorrencia: 20, unidadeIds: ["un1"], descricaoServicos: "Editado",
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    // as linhas antigas: as mesmas (mesmo id), e só a OS de antes
    expect(await prisma.contratoRecorrenciaLocal.findMany({ where: { contratoId: ct.id } })).toEqual(linhasAntes);
    const oss = await prisma.ordemServico.findMany({ where: { contratoId: ct.id } });
    expect(oss.map((o: any) => o.numero)).toEqual(["OS-ANT-1"]);
    expect(oss[0].status).toBe("AGENDADA");
  });

  it("a rotina diária não cria OS de contrato (e a resposta não traz mais as OS recorrentes)", async () => {
    const antes = await osDe();
    vi.stubEnv("CRON_SECRET", CRON);
    try {
      const r = await chamar("cron/faturar-contratos", "GET", {}, undefined, { authorization: `Bearer ${CRON}` });
      expect(r.status).toBe(200);
      expect(r.json.ok).toBe(true);
      expect(r.json).not.toHaveProperty("osRecorrentes");
    } finally { vi.unstubAllEnvs(); }
    expect(await osDe()).toBe(antes);
  });

  it("o \"Gerar OS\" do relatório: 410 com o caminho do plano, sem criar nada; sem permissão, 403 como antes", async () => {
    const { id } = await salvar({ recorrenciasLocais: [] });
    const antes = await osDe();
    const r = await chamar("contratos/[id]/gerar-os", "POST", { id }, { mes: 12, ano: 2026 });
    expect(r.status).toBe(410);
    expect(r.json.erro).toMatch(/plano de manutenção/);
    expect(await osDe()).toBe(antes);
    sessao.atual = { user: { ...ADMIN().user, role: "OPERADOR", permissoes: {} } };
    try {
      expect((await chamar("contratos/[id]/gerar-os", "POST", { id }, {})).status).toBe(403);
    } finally { sessao.atual = ADMIN(); }
  });
});
