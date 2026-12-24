/**
 * Excluir atividade, no PostgreSQL real: com foto, resposta, material lançado, despesa ou outro registro ela não é
 * excluída (o material já baixou o estoque e ficaria sem a origem); a janela lê o mesmo motivo antes de confirmar.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/os-excluir-atividade-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_excluir_ativ_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const entrar = (empresaId = "e1") => { sessao.atual = { user: { id: empresaId === "e1" ? "uG" : "uG2", name: "Ana", email: `ana@${empresaId}.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais() } }; };
async function chamar(carregar: () => Promise<any>, metodo: string, atividadeId: string) {
  const mod = await carregar();
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo }), { params: Promise.resolve({ id: "os1", atividadeId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const excluir = (id: string) => chamar(() => import("@/app/api/ordens/[id]/atividades/[atividadeId]/route"), "DELETE", id);
const impacto = (id: string) => chamar(() => import("@/app/api/ordens/[id]/atividades/[atividadeId]/impacto/route"), "GET", id);

describe.skipIf(!URL_PG)("excluir atividade com registro (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const [e, cnpj] of [["e1", "1"], ["e2", "2"]]) await prisma.empresa.create({ data: { id: e, nome: `Clima ${e}`, cnpj, email: `${e}@x.com` } });
    await prisma.usuario.createMany({ data: [
      { id: "uG", empresaId: "e1", nome: "Ana", email: "ana@e1.com", senha: "x", role: "OPERADOR" },
      { id: "uG2", empresaId: "e2", nome: "Ana", email: "ana@e2.com", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "1" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uG", descricao: "Limpeza" } });
    const ids = ["vazia", "material", "estornado", "foto", "concluida"];
    await prisma.atividadeOs.createMany({ data: ids.map((id) => ({ id, empresaId: "e1", ordemServicoId: "os1", titulo: `Atividade ${id}`, status: id === "concluida" ? "CONCLUIDA" : "AGENDADA" })) });
    const material = (atividadeId: string, extra = {}) => ({ empresaId: "e1", ordemServicoId: "os1", atividadeId, descricao: "Capacitor", quantidade: 1, clientId: `m-${atividadeId}`, ...extra });
    await prisma.atividadeMaterial.createMany({ data: [material("material"), material("estornado", { removidoEm: new Date() })] });
    await prisma.osAnexo.createMany({ data: [1, 2].map((n) => ({ ordemServicoId: "os1", atividadeId: "foto", nome: `f${n}.jpg`, tipo: "image/jpeg", tamanho: 1, conteudo: "x" })) });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o material lançado impede: a atividade e o lançamento continuam", async () => {
    entrar();
    expect((await impacto("material")).json).toEqual({ registro: ["1 material usado"], status: "AGENDADA" });
    const r = await excluir("material");
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe("A atividade tem registro e não pode ser excluída: 1 material usado. Cancele a atividade para tirá-la do atendimento.");
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId: "material" } })).toBe(1);
  });

  it("com fotos ou concluída também não exclui, e o motivo é o mesmo na janela e na rota", async () => {
    entrar();
    expect((await impacto("foto")).json.registro).toEqual(["2 fotos ou anexos"]);
    expect((await excluir("foto")).json.registro).toEqual(["2 fotos ou anexos"]);
    expect((await impacto("concluida")).json).toEqual({ registro: ["Atividade concluída"], status: "CONCLUIDA" });
    expect((await excluir("concluida")).status).toBe(409);
  });

  it("sem registro, ou só com material já estornado, exclui e anota no histórico", async () => {
    entrar();
    for (const id of ["vazia", "estornado"]) {
      expect((await impacto(id)).json.registro).toEqual([]);
      expect((await excluir(id)).status).toBe(200);
    }
    expect(await prisma.atividadeOs.count({ where: { id: { in: ["vazia", "estornado"] } } })).toBe(0);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "os1", acao: "Atividade excluída" } })).toBe(2);
  });

  it("outra empresa não vê nem exclui", async () => {
    entrar("e2");
    expect((await impacto("material")).status).toBe(404);
    expect((await excluir("material")).status).toBe(404);
  });
});
