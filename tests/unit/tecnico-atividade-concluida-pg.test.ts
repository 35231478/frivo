/**
 * G12 (teste de campo de 19/12), no PostgreSQL real (rotas de verdade): o retrato da atividade concluída leva ao app
 * a hora da conclusão e o resumo (o topo "Concluída às 15:47"), só da empresa da sessão; a aberta não leva. O "Reabrir"
 * do app é o da OS, com a mesma permissão ("Ordens de serviço › Reabrir OS"): sem ela, 403; com ela, reabre e o retrato
 * volta sem a conclusão.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/tecnico-atividade-concluida-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_g12_concluida_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const COM_REABRIR: Permissoes = { ...PRESETS.TECNICO, ordens: { ...(PRESETS.TECNICO as Permissoes).ordens, reabrir: true } };
const comoTecnico = (empresaId = "e1", permissoes: Permissoes = PRESETS.TECNICO) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uT" : "uT2", name: "João", email: `joao@${empresaId}.com`, empresaId, role: "TECNICO", permissoes, tecnicoId: empresaId === "e1" ? "t1" : "t2" } };
};
async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await carregar();
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sync = async (operacoes: unknown[]) => (await chamar(() => import("@/app/api/tecnico/sync/route"), "POST", {}, { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const retrato = (id: string) => chamar(() => import("@/app/api/tecnico/atividades/[atividadeId]/route"), "GET", { atividadeId: id });
const reabrir = (osId: string, corpo: unknown) => chamar(() => import("@/app/api/ordens/[id]/reabrir/route"), "POST", { id: osId }, corpo);

describe.skipIf(!URL_PG)("G12: a atividade concluída no retrato do app (PostgreSQL real)", () => {
  let prisma: any;
  const RESUMO = "Higienização química de 2 equipamentos nos locais Bloco 01 e Informatica.\nTodos funcionando normalmente após o serviço.";
  const TERMINO = new Date(Date.now() - 20 * 60_000);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/tecnico/sync/route"), import("@/app/api/tecnico/atividades/[atividadeId]/route"), import("@/app/api/ordens/[id]/reabrir/route")]);
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj: e === "e1" ? "12.345.678/0001-90" : "98.765.432/0001-10", email: `${e}@x.com` } });
      await prisma.configuracao.create({ data: { empresaId: e, appOsSimultaneas: "LIVRE" } });
    }
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@e1.com", senha: "x", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Ana", email: "ana@e1.com", senha: "x", role: "OPERADOR" },
      { id: "uT2", empresaId: "e2", nome: "João", email: "joao@e2.com", senha: "x", role: "TECNICO" },
      { id: "uT3", empresaId: "e1", nome: "Rui", email: "rui@e1.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@e1.com" },
      { id: "t2", empresaId: "e2", nome: "João Souza", cpf: "2", telefone: "2", email: "joao@e2.com" },
      { id: "t3", empresaId: "e1", nome: "Rui Lima", cpf: "3", telefone: "3", email: "rui@e1.com" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.tipoOs.create({ data: { id: "tHig", empresaId: "e1", nome: "Higienização química", exigeEquipamento: false } });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-4479", clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "Higienização", tipoOsId: "tHig" },
      { id: "osB", empresaId: "e1", numero: "OS-4480", clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "Higienização", tipoOsId: "tHig" },
    ] });
    const ativ = (id: string, os: string) => ({ id, empresaId: "e1", ordemServicoId: os, titulo: "Higienização", tipoOsId: "tHig", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) });
    await prisma.atividadeOs.createMany({ data: [ativ("aA", "osA"), ativ("aB", "osB")] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("aberta: o retrato não leva hora de conclusão nem resumo", async () => {
    comoTecnico();
    const r = await retrato("aB");
    expect(r.status).toBe(200);
    expect(r.json.execucao.atividade.status).toBe("EM_ANDAMENTO");
    expect(r.json.execucao.atividade).not.toHaveProperty("concluidaEm");
    expect(r.json.execucao.atividade).not.toHaveProperty("resumo");
  });

  it("concluída pela fila: o retrato leva a hora do término confirmado e o resumo; outra empresa não vê", async () => {
    comoTecnico();
    const [res] = await sync([op("concluir", "aA", { dados: { resumo: RESUMO, terminoEm: TERMINO.toISOString() } })]);
    expect(res).toMatchObject({ ok: true });
    const r = await retrato("aA");
    expect(r.status).toBe(200);
    expect(r.json.execucao.atividade).toMatchObject({ status: "CONCLUIDA", resumo: RESUMO, concluidaEm: TERMINO.toISOString() });
    expect(r.json.execucao.bloqueada).toBe(true);
    comoTecnico("e2");
    const fora = await retrato("aA");
    expect(fora.status).toBe(404);
    expect(JSON.stringify(fora.json)).not.toContain("Higienização química de 2");
  });

  it("Reabrir: sem 'Reabrir OS', 403; fora da OS, 403; outra empresa, 404; com ela, na OS dele, reabre e o retrato volta sem a conclusão", async () => {
    comoTecnico();
    expect((await reabrir("osA", { motivo: "Concluída por engano no app", atividadeId: "aA" })).status).toBe(403);
    comoTecnico("e2", COM_REABRIR);
    expect((await reabrir("osA", { motivo: "Concluída por engano no app", atividadeId: "aA" })).status).toBe(404);
    // outro técnico da mesma empresa, fora da OS: 403 (o aviso de sempre do app)
    sessao.atual = { user: { id: "uT3", name: "Rui", email: "rui@e1.com", empresaId: "e1", role: "TECNICO", permissoes: COM_REABRIR, tecnicoId: "t3" } };
    expect((await reabrir("osA", { motivo: "Concluída por engano no app", atividadeId: "aA" })).status).toBe(403);
    expect((await prisma.atividadeOs.findUnique({ where: { id: "aA" } })).status).toBe("CONCLUIDA");
    comoTecnico("e1", COM_REABRIR);
    const ok = await reabrir("osA", { motivo: "Concluída por engano no app", atividadeId: "aA" });
    expect(ok).toMatchObject({ status: 200 });
    const r = await retrato("aA");
    expect(r.json.execucao.atividade.status).not.toBe("CONCLUIDA");
    expect(r.json.execucao.atividade).not.toHaveProperty("concluidaEm");
    expect(r.json.execucao.bloqueada).toBe(false);
  });
});
