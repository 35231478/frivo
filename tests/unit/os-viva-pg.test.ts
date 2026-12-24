/**
 * A VERSÃO DA OS com PostgreSQL real: muda com o que o técnico faz no celular (a caminho, início, pausa, foto, equipamento) e
 * com o que o escritório muda; não muda sozinha; a rota respeita a empresa e a permissão.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/os-viva-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_os_viva_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const ler = async (id = "o1") => {
  const r = await (await import("@/app/api/ordens/[id]/versao/route")).GET(new NextRequest(`http://localhost/api/ordens/${id}/versao`), { params: Promise.resolve({ id }) });
  return { status: r.status, json: await r.json().catch(() => null) };
};

describe.skipIf(!URL_PG)("OS aberta — versão (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" }] });
    await prisma.cliente.create({ data: { id: "c", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
    for (const n of ["1", "2"]) {
      await prisma.ordemServico.create({ data: { id: `o${n}`, empresaId: "e1", numero: `OS-${n}`, clienteId: "c", criadoPorId: "uA", status: "AGENDADA", descricao: "x" } });
      await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: "e1", ordemServicoId: `o${n}`, titulo: "Visita" } });
    }
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("parada não muda; cada passo do técnico e do escritório muda; outra OS não interfere", async () => {
    como();
    let antes = (await ler()).json.versao as string;
    expect((await ler()).json.versao).toBe(antes);
    await prisma.atividadeOs.update({ where: { id: "a2" }, data: { status: "EM_ANDAMENTO" } });
    expect((await ler()).json.versao).toBe(antes);
    const passos: [string, () => Promise<unknown>][] = [
      ["a caminho", () => prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: "a1", evento: "A_CAMINHO", dia: new Date("2026-12-24"), registradoEm: new Date(), usuarioId: "uA" } })],
      ["início", () => prisma.atividadeOs.update({ where: { id: "a1" }, data: { status: "EM_ANDAMENTO", iniciadaEm: new Date() } })],
      ["pausa", () => prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: "a1", motivo: "ALMOCO", inicio: new Date(), clientId: "p1" } })],
      ["descrição", () => prisma.ordemServico.update({ where: { id: "o1" }, data: { descricao: "y" } })],
      ["histórico", () => prisma.osHistorico.create({ data: { ordemServicoId: "o1", usuarioId: "uA", acao: "TESTE", detalhes: "z" } })],
      ["visita nova", () => prisma.atividadeOs.create({ data: { id: "a3", empresaId: "e1", ordemServicoId: "o1", titulo: "Retorno" } })],
      ["visita excluída", () => prisma.atividadeOs.delete({ where: { id: "a3" } })],
    ];
    for (const [nome, passo] of passos) {
      await passo();
      const agora = (await ler()).json.versao;
      expect(agora, nome).not.toBe(antes);
      antes = agora;
    }
  });

  it("outra empresa não encontra; sem ver ordens, recusa", async () => {
    como(permissoesTotais(), "e2", "uB");
    expect((await ler()).status).toBe(404);
    como(montarPermissoes({}));
    expect((await ler()).status).toBe(403);
  });
});
