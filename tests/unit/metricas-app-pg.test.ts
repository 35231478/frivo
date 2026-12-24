/**
 * SEGUNDA RODADA, ITEM 9: PAINEL INTERNO DE MÉTRICAS DO APP com o Prisma real num PostgreSQL real (schema descartável via
 * `prisma db push`):
 *  - o envio do app (POST /api/tecnico/metricas): grava as medições das atividades da empresa; o mesmo id do aparelho
 *    não entra duas vezes; atividade de outra empresa é ignorada; o usuário é sempre o da sessão; lote inválido, 400;
 *  - "Medir o uso do app" desligado: nada é gravado e a resposta diz `medindo: false`; salvo pela tela (PUT);
 *  - o painel: a base são as atividades concluídas no período; material retirado não conta; o aceite só confirmado;
 *    medição de atividade fora do período não entra; por técnico, o responsável; nada de outra empresa entra.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/metricas-app-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_metricas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-07T14:00:00.000Z");
const diasAtras = (d: number, min = 0) => new Date(AGORA.getTime() - d * 86_400_000 + min * 60_000);
const iso = (d: Date) => d.toISOString();

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (usuarioId: string, empresaId: string) => {
  sessao.atual = { user: { id: usuarioId, name: "Pessoa", email: `${usuarioId}@x.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("Item 9: métricas do app (PostgreSQL real)", () => {
  let prisma: any;
  let painel: typeof import("@/lib/metricas-app/painel-server");
  const enviar = (medicoes: unknown[]) => chamar("tecnico/metricas", "POST", { medicoes });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    painel = await import("@/lib/metricas-app/painel-server");
    await Promise.all(["tecnico/metricas", "configuracoes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uJ", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x" },
      { id: "uG", empresaId: "e1", nome: "Gestora", email: "gestora@x.com", senha: "x" },
      { id: "uZ", empresaId: "e2", nome: "Zeca", email: "zeca@x.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1" },
      { id: "t2", empresaId: "e1", nome: "Bia Reis", cpf: "2", telefone: "2" },
      { id: "tZ", empresaId: "e2", nome: "Zeca", cpf: "3", telefone: "3" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Mercado (fictício)", cpfCnpj: "2" },
    ] });
    const os = (id: string, numero: string, empresaId = "e1", clienteId = "c1", criadoPorId = "uG") => ({ id, empresaId, numero, clienteId, criadoPorId, descricao: "Limpeza", status: "CONCLUIDA" });
    await prisma.ordemServico.createMany({ data: [os("o1", "OS-0001"), os("o2", "OS-0002"), os("o3", "OS-0003"), os("oVelha", "OS-0004"), os("oZ", "OS-0001", "e2", "c2", "uZ")] });
    const at = (id: string, ordemServicoId: string, tecnicoId: string, concluidaEm: Date | null, extra: object = {}, empresaId = "e1") =>
      ({ id, empresaId, ordemServicoId, titulo: "Limpeza", tecnicoId, status: concluidaEm ? "CONCLUIDA" : "EM_ANDAMENTO", dataAgendada: diasAtras(3), concluidaEm, ...extra });
    await prisma.atividadeOs.createMany({ data: [
      at("a1", "o1", "t1", diasAtras(2), { acompanhanteNome: "Sr. Paulo" }),
      at("a2", "o2", "t2", diasAtras(5), { acompanhanteNome: "  " }),  // só espaços: não é acompanhante
      at("a3", "o3", "t2", null),                                       // em andamento: fora da base
      at("aVelha", "oVelha", "t1", diasAtras(40)),                      // fora dos 30 dias
      at("aZ", "oZ", "tZ", diasAtras(1), { acompanhanteNome: "Outro" }, "e2"),
    ] });
    const mat = (id: string, atividadeId: string, ordemServicoId: string, removidoEm: Date | null, empresaId = "e1") =>
      ({ id, empresaId, atividadeId, ordemServicoId, descricao: "Gás R410A", quantidade: 1, clientId: `cli-${id}`, removidoEm });
    await prisma.atividadeMaterial.createMany({ data: [mat("m1", "a1", "o1", null), mat("m2", "a2", "o2", diasAtras(5)), mat("mZ", "aZ", "oZ", null, "e2")] });
    await prisma.osAceite.createMany({ data: [
      { empresaId: "e1", ordemServicoId: "o1", token: "tok-o1", situacao: "CONFIRMADO", metodo: "LOCAL", nome: "Sr. Paulo" },
      { empresaId: "e1", ordemServicoId: "o2", token: "tok-o2", situacao: "PENDENTE" },
      { empresaId: "e2", ordemServicoId: "oZ", token: "tok-oZ", situacao: "CONFIRMADO" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.appMetrica.deleteMany({});
    await prisma.configuracao.deleteMany({});
  });

  it("o app envia: grava com a OS da atividade e o usuário da sessão; reenviar não duplica; outra empresa é ignorada", async () => {
    como("uJ", "e1");
    const lote = [
      { id: "med-toques-01", tipo: "TOQUES", atividadeId: "a1", em: iso(diasAtras(2, -30)), equipamentoId: "eq1", toques: 14 },
      { id: "med-tela-0001", tipo: "TELA", atividadeId: "a1", em: iso(diasAtras(2, -30)), segundos: 1260 },
      { id: "med-outra-001", tipo: "TELA", atividadeId: "aZ", em: iso(diasAtras(1)), segundos: 60 },     // atividade da e2
      { id: "med-fantasma1", tipo: "TELA", atividadeId: "naoexiste", em: iso(diasAtras(1)), segundos: 60 },
    ];
    const r = await enviar(lote);
    expect(r).toEqual({ status: 200, json: { medindo: true, gravadas: 2 } });
    expect((await enviar(lote)).json).toEqual({ medindo: true, gravadas: 0 }); // o mesmo lote de novo
    const linhas = await prisma.appMetrica.findMany({ orderBy: { tipo: "asc" } });
    expect(linhas.map((l: any) => [l.tipo, l.empresaId, l.usuarioId, l.ordemServicoId, l.toques, l.segundos])).toEqual([
      ["TELA", "e1", "uJ", "o1", null, 1260], ["TOQUES", "e1", "uJ", "o1", 14, null],
    ]);
    // o mesmo id do aparelho em outra empresa é outra medição
    como("uZ", "e2");
    expect((await enviar([{ ...lote[2], id: "med-toques-01" }])).json).toEqual({ medindo: true, gravadas: 1 });
  });

  it("lote inválido: 400, nada gravado", async () => {
    como("uJ", "e1");
    expect((await enviar([{ id: "med-ruim-0001", tipo: "FOTOS", atividadeId: "a1", em: iso(AGORA), fotos: 1, corrigidas: 2 }])).status).toBe(400);
    expect((await chamar("tecnico/metricas", "POST", { medicoes: [] })).status).toBe(400);
    expect(await prisma.appMetrica.count()).toBe(0);
  });

  it("\"Medir o uso do app\" desligado pela tela: nada é gravado e o app fica sabendo; a outra empresa segue medindo", async () => {
    como("uG", "e1");
    expect((await chamar("configuracoes", "PUT", { appMedirUso: false })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appMedirUso).toBe(false);
    como("uJ", "e1");
    expect((await enviar([{ id: "med-tela-0002", tipo: "TELA", atividadeId: "a1", em: iso(AGORA), segundos: 30 }])).json).toEqual({ medindo: false, gravadas: 0 });
    como("uZ", "e2");
    expect((await enviar([{ id: "med-tela-0003", tipo: "TELA", atividadeId: "aZ", em: iso(AGORA), segundos: 30 }])).json).toEqual({ medindo: true, gravadas: 1 });
    expect(await prisma.appMetrica.count({ where: { empresaId: "e1" } })).toBe(0);
  });

  it("o painel: base nas atividades concluídas no período; material retirado não conta; aceite só confirmado; por técnico", async () => {
    como("uJ", "e1");
    await enviar([
      { id: "med-p-toq-001", tipo: "TOQUES", atividadeId: "a1", em: iso(diasAtras(2)), equipamentoId: "eq1", toques: 14 },
      { id: "med-p-toq-002", tipo: "TOQUES", atividadeId: "a1", em: iso(diasAtras(2)), equipamentoId: "eq2", toques: 10 },
      { id: "med-p-tela-01", tipo: "TELA", atividadeId: "a1", em: iso(diasAtras(2)), segundos: 1260 },
      { id: "med-p-foto-01", tipo: "FOTOS", atividadeId: "a1", em: iso(diasAtras(2)), fotos: 10, corrigidas: 1 },
      { id: "med-p-conc-01", tipo: "CONCLUSAO", atividadeId: "a1", em: iso(diasAtras(2)), fimServicoEm: iso(diasAtras(2, -6)), concluidoEm: iso(diasAtras(2)) },
      { id: "med-p-andam-1", tipo: "TELA", atividadeId: "a3", em: iso(diasAtras(1)), segundos: 999 },        // em andamento: fora
      { id: "med-p-velha-1", tipo: "TOQUES", atividadeId: "aVelha", em: iso(diasAtras(40)), equipamentoId: "eq9", toques: 500 }, // fora do período
    ]);
    const p = await painel.carregarPainelMetricas("e1", 30, AGORA);
    expect(p.total.toquesPorEquipamento).toEqual({ valor: 12, base: 2 });
    expect(p.total.minutosPorOs).toEqual({ valor: 21, base: 1 });
    expect(p.total.osComMateriais).toEqual({ valor: 0.5, base: 2 });        // o1 sim; o2 só com material retirado
    expect(p.total.acompanhanteEAceite).toEqual({ valor: 0.5, base: 2, acompanhante: 0.5, aceite: 0.5 });
    expect(p.total.fotosSemCorrecao).toEqual({ valor: 0.9, base: 10 });
    expect(p.total.fimAteConclusaoMin).toEqual({ valor: 6, base: 1 });
    expect(p.tecnicos.map((t) => [t.nome, t.os, t.metricas.osComMateriais.valor])).toEqual([["Bia Reis", 1, 0], ["João Silva", 1, 1]]);
    // 7 dias: a1 e a2 (há 2 e 5 dias); 90 dias: a de 40 dias atrás também entra
    expect((await painel.carregarPainelMetricas("e1", 7, AGORA)).total.osComMateriais.base).toBe(2);
    const p90 = await painel.carregarPainelMetricas("e1", 90, AGORA);
    expect(p90.total.osComMateriais.base).toBe(3);
    expect(p90.total.toquesPorEquipamento).toEqual({ valor: 524 / 3, base: 3 });
  });

  it("42ª volta: os últimos N dias são dias inteiros, com hoje; o número não muda entre a manhã e a noite", async () => {
    // Concluída às 10h de 01/12 (Brasília): de 07/12, é o primeiro dos últimos 7 dias
    await prisma.ordemServico.create({ data: { id: "oBorda", empresaId: "e1", numero: "OS-0005", clienteId: "c1", criadoPorId: "uG", descricao: "Limpeza", status: "CONCLUIDA" } });
    await prisma.atividadeOs.create({ data: { id: "aBorda", empresaId: "e1", ordemServicoId: "oBorda", titulo: "Limpeza", tecnicoId: "t1", status: "CONCLUIDA", concluidaEm: new Date("2026-12-01T13:00:00Z") } });
    const base = async (agora: string) => (await painel.carregarPainelMetricas("e1", 7, new Date(agora))).total.osComMateriais.base;
    expect([await base("2026-12-07T12:00:00Z"), await base("2026-12-08T01:00:00Z"), await base("2026-12-08T12:00:00Z")]).toEqual([2 + 1, 2 + 1, 2]);
    await prisma.ordemServico.delete({ where: { id: "oBorda" } });
  });

  it("multiempresa: o painel de uma empresa não vê nada da outra", async () => {
    const p = await painel.carregarPainelMetricas("e2", 30, AGORA);
    expect(p.total.osComMateriais).toEqual({ valor: 1, base: 1 });
    expect(p.total.acompanhanteEAceite.valor).toBe(1);
    expect(p.tecnicos.map((t) => t.nome)).toEqual(["Zeca"]);
  });
});
