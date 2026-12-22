/**
 * Varredura do app (22/12), dois técnicos no mesmo equipamento: a Carla marcou "Atenção" (com foto e o que está
 * acontecendo); o Paulo, com a tela ainda mostrando o "OK" de antes, tocou de novo no OK — o que DESMARCA — e o item
 * ficou sem resposta: a Atenção sumiu do relatório. O desmarcar diz o que desmarca (`de`) e só vale se a resposta
 * ainda for aquela. Rota real, Prisma real, PostgreSQL real:
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/desmarcar-resposta-dois-tecnicos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { inicioHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_desmarcar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const como = (id: "uC" | "uP", tecnicoId: "tC" | "tP") => {
  sessao.atual = { user: { id, name: id, email: `${id}@clima.com`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
async function sync(operacoes: unknown[]) {
  const mod = await import("@/app/api/tecnico/sync/route");
  const req = new NextRequest("http://localhost/api/tecnico/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacoes }) });
  const res: Response = await (mod as any).POST(req, { params: Promise.resolve({}) });
  return ((await res.json()) as any).resultados as any[];
}
const resp = (dados: Record<string, unknown>) => ({ id: randomUUID(), tipo: "resposta", atividadeId: "a1", equipamentoId: "eq1", itemId: "iFiltro", em: new Date().toISOString(), dados });
const H = 3_600_000;

describe.skipIf(!URL_PG)("desmarcar com a tela velha não apaga a resposta de outro técnico (PostgreSQL real)", () => {
  let prisma: any;
  const resposta = async () => {
    const x = await prisma.checklistResposta.findFirst({ where: { atividadeId: "a1", equipamentoId: "eq1", itemId: "iFiltro" } });
    return x && { status: x.status, observacao: x.observacao, por: x.respondidoPorId };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/sync/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [
      { id: "uC", empresaId: "e1", nome: "Carla", email: "uC@clima.com", senha: "x", role: "TECNICO" },
      { id: "uP", empresaId: "e1", nome: "Paulo", email: "uP@clima.com", senha: "x", role: "TECNICO" },
      { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@clima.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tC", empresaId: "e1", nome: "Carla", cpf: "1", telefone: "1", email: "uC@clima.com" },
      { id: "tP", empresaId: "e1", nome: "Paulo", cpf: "2", telefone: "2", email: "uP@clima.com" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "tSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.create({ data: { id: "iFiltro", empresaId: "e1", tipoEquipamentoId: "tSplit", texto: "Limpeza dos filtros de ar", ordem: 1 } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "tSplit", marca: "TCL", modelo: "X", nome: "Split sala A04", ativo: true } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Higienização" } });
    await prisma.atividadeOs.create({ data: {
      id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Higienização", tecnicoId: "tC", dataAgendada: new Date(inicioHojeBR().getTime() + 9 * H), status: "EM_ANDAMENTO",
    } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eq1" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o OK velho desmarcado não apaga a Atenção marcada depois; o desmarcar da própria resposta continua valendo", async () => {
    como("uC", "tC");
    expect((await sync([resp({ status: "OK" })]))[0]).toMatchObject({ ok: true });
    // a Carla muda para Atenção, com o que está acontecendo
    expect((await sync([resp({ status: "ATENCAO", observacao: "Filtro rasgado no canto" })]))[0]).toMatchObject({ ok: true });
    // a tela da Carla (a mesma conta, para não depender da equipe) ainda via o OK: tocar de novo desmarca o OK
    expect((await sync([resp({ status: null, de: "OK" })]))[0]).toMatchObject({ ok: true });
    expect(await resposta()).toMatchObject({ status: "ATENCAO", observacao: "Filtro rasgado no canto" });
    // desmarcar a Atenção que está lá: desmarca (a observação fica guardada no item)
    expect((await sync([resp({ status: null, de: "ATENCAO" })]))[0]).toMatchObject({ ok: true });
    expect(await resposta()).toMatchObject({ status: null, observacao: "Filtro rasgado no canto" });
    // o app antigo (sem `de`): desmarca como antes
    await sync([resp({ status: "OK" })]);
    await sync([resp({ status: null })]);
    expect(await resposta()).toMatchObject({ status: null });
  });
});
