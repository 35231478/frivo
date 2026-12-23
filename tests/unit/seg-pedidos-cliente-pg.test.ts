/**
 * SEG-18 (varredura de segurança 18/12) — as rotas /api/pedidos-cliente/* só pediam login.
 *
 * Antes: um perfil sem OS, orçamentos nem financeiro (ex.: só RH) e o técnico no app do colaborador liam o pedido
 * do cliente (número, valores, o PDF/foto anexado) e os alvos da gaveta. Agora:
 * - quem não vê OS, orçamentos nem o financeiro recebe 403;
 * - o modo técnico (app do colaborador) recebe o 403 do painel (o app não usa o pedido do cliente);
 * - quem já usava continua: administrador, quem vê OS, quem só vê o financeiro (fatura).
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-pedidos-cliente-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_PAINEL_BLOQUEADO } from "@/lib/tecnico/painel";
import { PNG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg18_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const comoAdmin = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
const comoOperador = (permissoes: Permissoes) => { sessao.atual = { user: { id: "uO", name: "Otávio", email: "uO@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } }; };
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("SEG-18 — quem vê o pedido do cliente (PostgreSQL real)", () => {
  let prisma: any;
  let pedidoId = "";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uO", empresaId: "e1", nome: "Otávio", email: "uO@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Instituto Horizonte", cpfCnpj: "2", exigePcAntesNf: true } });
    await prisma.ordemServico.create({ data: { id: "o1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção", status: "CONCLUIDA" } });
    // A OS tem atividade do técnico: no escopo dele, o pedido "existe" (o que mostra que a trava é a do painel)
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "o1", tecnicoId: "t1", titulo: "Visita", status: "CONCLUIDA" } }).catch(() => null);
    comoAdmin();
    const r = await chamar("pedidos-cliente", "POST", {}, { numero: "4500012345", osIds: ["o1"], anexo: { conteudo: dataUrl("image/png", PNG), nome: "pedido.png" } });
    expect(r.status).toBe(201);
    pedidoId = r.json.pedidoId;
  });

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  const leituras = () => Promise.all([
    chamar("pedidos-cliente/[id]", "GET", { id: pedidoId }),
    chamar("pedidos-cliente/[id]/anexo", "GET", { id: pedidoId }),
    chamar("pedidos-cliente/alvos", "GET", {}, undefined, "?os=o1"),
  ]);

  it("perfil sem OS, orçamentos nem financeiro: 403 no pedido, no anexo e nos alvos", async () => {
    comoOperador(montarPermissoes({ colaboradores: ["visualizar", "editar"], estoque: ["visualizar"] }));
    for (const r of await leituras()) expect([r.status, r.json?.erro]).toEqual([403, "Sem permissão para ver o pedido do cliente. Fale com o administrador."]);
    // E também não informa, edita, confere nem libera
    expect((await chamar("pedidos-cliente/[id]", "PATCH", { id: pedidoId }, { numero: "9" })).status).toBe(403);
    expect((await chamar("pedidos-cliente/[id]/conferir", "POST", { id: pedidoId }, { acao: "confirmar" })).status).toBe(403);
  });

  it("técnico no app do colaborador: o 403 do painel em todas as rotas do pedido", async () => {
    comoTecnico();
    for (const r of await leituras()) expect([r.status, r.json?.erro]).toEqual([403, MSG_PAINEL_BLOQUEADO]);
    for (const r of [
      await chamar("pedidos-cliente", "POST", {}, { numero: "1", osIds: ["o1"] }),
      await chamar("pedidos-cliente/[id]", "PATCH", { id: pedidoId }, { numero: "9" }),
      await chamar("pedidos-cliente/[id]/conferir", "POST", { id: pedidoId }, { acao: "confirmar" }),
      await chamar("pedidos-cliente/liberar", "POST", {}, { osIds: ["o1"], motivo: "urgente" }),
    ]) expect([r.status, r.json?.erro]).toEqual([403, MSG_PAINEL_BLOQUEADO]);
  });

  it("quem já usava continua: administrador, quem vê OS, quem só vê o financeiro", async () => {
    for (const entrar of [
      comoAdmin,
      () => comoOperador(montarPermissoes({ ordens: ["visualizar"] })),
      () => comoOperador(montarPermissoes({ orcamentos: ["visualizar"] })),
      () => comoOperador(montarPermissoes({ financeiro: ["visualizar", "medicoes"] })),
    ]) {
      entrar();
      const [pedido, anexo, alvos] = await leituras();
      expect(pedido.status).toBe(200);
      expect(pedido.json.numero).toBe("4500012345");
      expect(anexo.status).toBe(200);
      expect(alvos.status).toBe(200);
    }
  });
});
