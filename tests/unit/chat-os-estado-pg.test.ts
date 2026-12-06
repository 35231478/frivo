/**
 * D2 + A29 + A28 (sessão Chat do app, teste de campo) no PostgreSQL REAL, pelas rotas reais (dados fictícios):
 *  - D2: a atividade em andamento com PAUSA aberta sai como "Pausada" — sem o ponto de "em andamento" e sem ser a OS
 *    padrão da mensagem; o ponto vai para a em andamento de verdade;
 *  - A29: a ordem do seletor (em andamento › pausadas › a fazer), o local (a unidade; sem ela, o cliente) e o tipo (o
 *    tipo de OS; sem ele, o título);
 *  - A28: a mensagem leva o local da OS (o título do trecho);
 *  - "Exibir dados do cliente" desligado: o local (a unidade) também não sai do servidor;
 *  - o escritório (a conversa da pessoa) recebe o mesmo estado.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/chat-os-estado-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { instanteBR, partesBR } from "@/lib/fuso";

// Relógio fixo ao meio-dia de Brasília do dia de hoje (como no hotfix-chat-2-pg): o dia não vira no meio da rodada
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_chatosestado_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => []),
  enviarPush: vi.fn(async () => ({ enviados: 0 })),
}));

const TOTAIS = permissoesTotais();
const comoAdmin = () => { sessao.atual = { user: { id: "uA", name: "uA", email: "uA@exemplo.test", empresaId: "e1", role: "ADMIN", permissoes: TOTAIS, tecnicoId: null } }; };
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "uT", email: "joao@exemplo.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("D2 + A29 + A28: o estado real, a ordem e o local das OS do chat (PostgreSQL real)", () => {
  let prisma: any;
  const hojeBR = partesBR(new Date());
  const agora = instanteBR(hojeBR.ano, hojeBR.mes, hojeBR.dia, 12);
  const horas = (h: number) => new Date(agora.getTime() + h * 3_600_000);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/conversas", "conversas/pessoas/[usuarioId]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "uA@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@exemplo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@exemplo.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Conselho Regional Exemplo de Coordenação", nomeFantasia: "Conselho Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Colégio Exemplo" } });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Higienização" } });
    const os = (id: string, numero: string, unidadeId: string | null = null) => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId, criadoPorId: "uA", descricao: "Manutenção", status: "EM_ANDAMENTO" });
    await prisma.ordemServico.createMany({ data: [os("os1", "OS-4471"), os("os2", "OS-4472", "u1"), os("os3", "OS-4473"), os("os4", "OS-4474")] });
    await prisma.atividadeOs.createMany({ data: [
      // de hoje, a fazer (a primeira do horário)
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Instalação", tecnicoId: "t1", status: "AGENDADA", dataAgendada: horas(-3) },
      // em andamento, iniciada por ÚLTIMO, mas PAUSADA: o caso do campo (dizia "em andamento")
      { id: "a2", empresaId: "e1", ordemServicoId: "os2", titulo: "Limpeza", tipoOsId: "tp1", tecnicoId: "t1", status: "EM_ANDAMENTO", iniciadaEm: horas(-0.2), dataAgendada: horas(-2) },
      // em andamento de verdade (iniciada antes)
      { id: "a3", empresaId: "e1", ordemServicoId: "os3", titulo: "Corretiva", tecnicoId: "t1", status: "EM_ANDAMENTO", iniciadaEm: horas(-1), dataAgendada: horas(-1) },
      // a fazer, depois
      { id: "a4", empresaId: "e1", ordemServicoId: "os4", titulo: "Preventiva", tecnicoId: "t1", status: "AGENDADA", dataAgendada: horas(2) },
    ] });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: "a2", motivo: "Aguardando peça", impedimento: true, inicio: horas(-0.1), clientId: randomUUID() } });
    await prisma.osComentario.create({ data: { empresaId: "e1", ordemServicoId: "os2", usuarioId: "uA", autorNome: "Ana Souza", origem: "ESCRITORIO", texto: "Peça a caminho.", clientId: randomUUID(), paraUsuarioId: "uT" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("D2: a pausada sai 'Pausada', sem o ponto e sem ser a padrão; o ponto vai para a em andamento de verdade", async () => {
    comoTecnico();
    const r = (await chamar("tecnico/conversas")).json;
    const por = (n: string) => r.osDoDia.find((o: any) => o.numero === n);
    expect(por("OS-4472")).toMatchObject({ estadoOs: "PAUSADA", emAndamento: false, atividadeId: "a2" });
    expect(por("OS-4473")).toMatchObject({ estadoOs: "EM_ANDAMENTO", emAndamento: true });
    expect(r.osDoDia.filter((o: any) => o.emAndamento).map((o: any) => o.numero)).toEqual(["OS-4473"]);
    expect(r.osPadrao).toBe("os3");
  });

  it("A29: a ordem em andamento › pausadas › a fazer (no horário); o local e o tipo", async () => {
    comoTecnico();
    const r = (await chamar("tecnico/conversas")).json;
    expect(r.osDoDia.map((o: any) => [o.numero, o.estadoOs])).toEqual([
      ["OS-4473", "EM_ANDAMENTO"], ["OS-4472", "PAUSADA"], ["OS-4471", "A_FAZER"], ["OS-4474", "A_FAZER"],
    ]);
    // Com unidade: a unidade; sem: o cliente. Com tipo de OS: o tipo; sem: o título
    expect(r.osDoDia.find((o: any) => o.numero === "OS-4472")).toMatchObject({ local: "Colégio Exemplo", tipo: "Higienização", cliente: "Conselho Exemplo" });
    expect(r.osDoDia.find((o: any) => o.numero === "OS-4471")).toMatchObject({ local: "Conselho Exemplo", tipo: "Instalação" });
  });

  it("retomar tira a pausa: a OS volta a 'Em andamento' com o ponto (a iniciada por último)", async () => {
    await prisma.atividadePausa.updateMany({ where: { atividadeId: "a2" }, data: { fim: horas(0) } });
    try {
      comoTecnico();
      const r = (await chamar("tecnico/conversas")).json;
      expect(r.osDoDia.filter((o: any) => o.emAndamento).map((o: any) => o.numero)).toEqual(["OS-4472"]);
      expect(r.osDoDia.map((o: any) => o.estadoOs)).toEqual(["EM_ANDAMENTO", "EM_ANDAMENTO", "A_FAZER", "A_FAZER"]);
    } finally {
      await prisma.atividadePausa.updateMany({ where: { atividadeId: "a2" }, data: { fim: null } });
    }
  });

  it("A28: a mensagem leva o local da OS (a unidade) para o título do trecho", async () => {
    comoTecnico();
    const r = (await chamar("tecnico/conversas")).json;
    expect(r.mensagens.find((m: any) => m.texto === "Peça a caminho.").os).toMatchObject({ id: "os2", numero: "OS-4472", local: "Colégio Exemplo" });
  });

  it("sem 'Exibir dados do cliente': nem o cliente nem a unidade saem do servidor (o tipo fica)", async () => {
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", appExibirDadosCliente: false }, update: { appExibirDadosCliente: false } });
    try {
      comoTecnico();
      const r = (await chamar("tecnico/conversas")).json;
      const json = JSON.stringify(r);
      expect(json).not.toContain("Colégio Exemplo");
      expect(json).not.toContain("Conselho Exemplo");
      expect(r.osDoDia.find((o: any) => o.numero === "OS-4472")).toMatchObject({ local: "", cliente: "", tipo: "Higienização" });
      const a = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a2" })).json;
      expect(JSON.stringify(a.execucao.comentarios)).not.toContain("Colégio Exemplo");
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appExibirDadosCliente: true } });
    }
  });

  it("o escritório (a conversa da pessoa) vê o mesmo estado: a OS pausada não tem o ponto", async () => {
    comoAdmin();
    const r = (await chamar("conversas/pessoas/[usuarioId]", "GET", { usuarioId: "uT" })).json;
    expect(r.osDoDia.find((o: any) => o.numero === "OS-4472")).toMatchObject({ estadoOs: "PAUSADA", emAndamento: false });
    expect(r.osDoDia.filter((o: any) => o.emAndamento).map((o: any) => o.numero)).toEqual(["OS-4473"]);
  });
});
