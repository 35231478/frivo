/**
 * Ficha da OS, parte 4: GET /api/ordens/[id]/conversa/nao-lidas no PostgreSQL REAL, pela rota real (dados fictícios).
 * O número do botão "Conversa e histórico" e das abas da gaveta:
 *  - conta as não lidas da conversa com o técnico (canal principal) e da conversa entre as equipes, sem as próprias;
 *  - SÓ CONTA: perguntar duas vezes dá o mesmo número e nada fica marcado como lido; abrir a conversa é que lê;
 *  - a conversa entre as equipes desligada na empresa: zero e `equipesAtiva: false`;
 *  - a permissão no servidor: o "Ver só os próprios" (fora dele, 404), outra empresa (404), o modo técnico (403).
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/os-gaveta-nao-lidas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_gavetanaolidas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const TOTAIS = permissoesTotais();
const user = (id: string, extra: Record<string, unknown> = {}) => ({ user: { id, name: id, email: `${id}@exemplo.test`, empresaId: "e1", role: "ADMIN", permissoes: TOTAIS, tecnicoId: null, ...extra } });
const comoAdmin = () => { sessao.atual = user("uA"); };
const comoVendedor = () => { sessao.atual = user("uV", { role: "OPERADOR", permissoes: { ...TOTAIS, ordens: { ...TOTAIS.ordens, verSoProprios: true } } }); };
const comoTecnico = () => { sessao.atual = user("uT", { role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" }); };

async function chamar(rota: string, id: string) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod.GET(new NextRequest("http://localhost/api/x"), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const naoLidas = (id: string) => chamar("ordens/[id]/conversa/nao-lidas", id);

describe.skipIf(!URL_PG)("parte 4: as não lidas da OS para a gaveta 'Conversa e histórico' (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["ordens/[id]/conversa/nao-lidas", "ordens/[id]/comentarios", "ordens/[id]/conversa-os"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Empresa", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "uA@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "uV", empresaId: "e1", nome: "Vera Lima", email: "uV@exemplo.test", senha: "x", role: "OPERADOR" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "uT@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uX", empresaId: "e2", nome: "Xavier Rocha", email: "uX@exemplo.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "uT@exemplo.test" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Exemplo", cpfCnpj: "1" },
      { id: "c9", empresaId: "e2", nome: "Cliente de Outra", cpfCnpj: "2" },
    ] });
    const os = (id: string, empresaId: string, numero: string, clienteId: string, criadoPorId: string) =>
      ({ id, empresaId, numero, clienteId, criadoPorId, descricao: "Manutenção", status: "EM_ANDAMENTO" });
    await prisma.ordemServico.createMany({ data: [
      os("os1", "e1", "OS-5001", "c1", "uA"), os("os2", "e1", "OS-5002", "c1", "uV"), os("os9", "e2", "OS-9001", "c9", "uX"),
    ] });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Corretiva", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
    const msg = (canal: string, usuarioId: string, autorNome: string, origem: string, texto: string) =>
      ({ empresaId: "e1", ordemServicoId: "os1", usuarioId, autorNome, origem, texto, canal, clientId: randomUUID(), atividadeId: origem === "APP" ? "a1" : null });
    await prisma.osComentario.createMany({ data: [
      // com o técnico: 2 do técnico (não lidas) e 1 da própria Ana (não conta)
      msg("PRINCIPAL", "uT", "João Silva", "APP", "Cheguei."), msg("PRINCIPAL", "uT", "João Silva", "APP", "Falta a peça."),
      msg("PRINCIPAL", "uA", "Ana Souza", "ESCRITORIO", "Vou ver."),
      // entre as equipes: 3 do técnico
      msg("OS", "uT", "João Silva", "APP", "Equipe 1 no local."), msg("OS", "uT", "João Silva", "APP", "Quadro desligado."),
      msg("OS", "uT", "João Silva", "APP", "Liberado."),
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("conta as duas conversas, sem as mensagens de quem pergunta", async () => {
    comoAdmin();
    const r = await naoLidas("os1");
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ tecnico: 2, equipes: 3, equipesAtiva: true });
  });

  it("só conta: perguntar de novo dá o mesmo e nada fica marcado como lido", async () => {
    comoAdmin();
    expect((await naoLidas("os1")).json).toEqual({ tecnico: 2, equipes: 3, equipesAtiva: true });
    expect(await prisma.osComentarioLeitura.count({ where: { usuarioId: "uA" } })).toBe(0);
    expect(await prisma.conversaLeituraCanal.count({ where: { usuarioId: "uA" } })).toBe(0);
    expect(await prisma.osComentario.count({ where: { lidaEm: { not: null } } })).toBe(0);
  });

  it("abrir a conversa (a aba da gaveta) é que lê: o número daquela conversa zera, o da outra fica", async () => {
    comoAdmin();
    expect((await chamar("ordens/[id]/comentarios", "os1")).status).toBe(200);
    expect((await naoLidas("os1")).json).toEqual({ tecnico: 0, equipes: 3, equipesAtiva: true });
    expect((await chamar("ordens/[id]/conversa-os", "os1")).status).toBe(200);
    expect((await naoLidas("os1")).json).toEqual({ tecnico: 0, equipes: 0, equipesAtiva: true });
  });

  it("a conversa entre as equipes desligada na empresa: zero e equipesAtiva false", async () => {
    await prisma.osComentario.create({ data: { empresaId: "e1", ordemServicoId: "os1", usuarioId: "uT", autorNome: "João Silva", origem: "APP", texto: "Mais uma.", canal: "OS", clientId: randomUUID(), atividadeId: "a1" } });
    comoAdmin();
    expect((await naoLidas("os1")).json).toMatchObject({ equipes: 1, equipesAtiva: true });
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", conversaOsAtiva: false }, update: { conversaOsAtiva: false } });
    expect((await naoLidas("os1")).json).toEqual({ tecnico: 0, equipes: 0, equipesAtiva: false });
  });

  it("a permissão no servidor: 'Ver só os próprios' (404 fora), outra empresa (404), modo técnico (403)", async () => {
    comoVendedor();
    expect((await naoLidas("os1")).status).toBe(404);
    const propria = await naoLidas("os2");
    expect(propria.status).toBe(200);
    expect(propria.json).toMatchObject({ tecnico: 0, equipes: 0 });
    comoAdmin();
    expect((await naoLidas("os9")).status).toBe(404);
    expect((await naoLidas("nao-existe")).status).toBe(404);
    comoTecnico();
    expect((await naoLidas("os1")).status).toBe(403);
    sessao.atual = null;
    expect((await naoLidas("os1")).status).toBe(401);
  });
});
