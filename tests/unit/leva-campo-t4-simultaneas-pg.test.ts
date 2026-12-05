/**
 * Leva campo 05/12 — T4, item 18, no PostgreSQL real (rota de sincronização de verdade): o servidor confere de novo a
 * regra de OS simultâneas ao receber "A caminho", "Cheguei" e "Retomar" da fila do aparelho; a chegada longe do
 * endereço fica no histórico da OS; e as horas de OS simultâneas não contam em dobro.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/leva-campo-t4-simultaneas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { instanteBR, partesBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_simultaneas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const H = 3_600_000;

describe.skipIf(!URL_PG)("OS simultâneas no servidor (PostgreSQL real)", () => {
  let prisma: any;
  const modo = (m: string) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appOsSimultaneas: m } });
  const status = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { status: true } })).status;

  beforeAll(async () => {
    const { ano, mes, dia } = partesBR();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(instanteBR(ano, mes, dia, 12));
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import(/* @vite-ignore */ "@/app/api/tecnico/sync/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2", appOsSimultaneas: "UMA" }] });
    await prisma.usuario.create({ data: { id: "uT", empresaId: "e1", nome: "João", email: "joao@clima.com", senha: "x", role: "TECNICO" } });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" },
      { id: "t2", empresaId: "e1", nome: "Rosa", cpf: "2", telefone: "2", email: "rosa@clima.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Mercado Bom Preço", cpfCnpj: "1" },
      { id: "c2", empresaId: "e1", nome: "Farmácia Vida", cpfCnpj: "2" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "unLoja", empresaId: "e1", clienteId: "c1", nome: "Loja Centro", logradouro: "Rua das Flores", numero: "10", cidade: "Santos", estado: "SP", latitude: -23.95, longitude: -46.33 },
      { id: "unShop", empresaId: "e1", clienteId: "c1", nome: "Shopping Norte", logradouro: "Av. Brasil", numero: "500", cidade: "Santos", estado: "SP" },
      // outro cliente, MESMO endereço (galeria): é o mesmo local
      { id: "unFarm", empresaId: "e1", clienteId: "c2", nome: "Farmácia da galeria", logradouro: "RUA DAS FLÔRES", numero: "10", cidade: "Santos", estado: "SP" },
    ] });
    await prisma.ordemServico.createMany({ data: [["osA", "OS-0001", "c1", "unLoja"], ["osB", "OS-0002", "c1", "unShop"], ["osC", "OS-0003", "c2", "unFarm"], ["osD", "OS-0004", "c1", "unShop"]]
      .map(([id, numero, clienteId, unidadeId]) => ({ id, empresaId: "e1", numero, clienteId, unidadeId, criadoPorId: "uT", descricao: "Ar pingando" })) });
    const agora = Date.now();
    await prisma.atividadeOs.createMany({ data: [
      { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Visita A", tecnicoId: "t1", dataAgendada: new Date(agora - 2 * H), status: "EM_ANDAMENTO", iniciadaEm: new Date(agora - 2 * H) },
      { id: "aB", empresaId: "e1", ordemServicoId: "osB", titulo: "Visita B", tecnicoId: "t1", dataAgendada: new Date(agora + H), status: "AGENDADA" },
      { id: "aC", empresaId: "e1", ordemServicoId: "osC", titulo: "Visita C", tecnicoId: "t1", dataAgendada: new Date(agora + H), status: "AGENDADA" },
      // a da Rosa (outro técnico) em outro local não conta para o João
      { id: "aD", empresaId: "e1", ordemServicoId: "osD", titulo: "Visita D", tecnicoId: "t2", dataAgendada: new Date(agora - H), status: "EM_ANDAMENTO", iniciadaEm: new Date(agora - H) },
    ] });
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a coluna nasce com o padrão pedido (mais de uma no mesmo local)", async () => {
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appOsSimultaneas).toBe("MESMO_LOCAL");
  });

  it("'A caminho' para OUTRO local com a OS-0001 em andamento: recusado com a mensagem clara; nada gravado", async () => {
    comoTecnico();
    const [r] = await sync([op("avisoCliente", "aB", { dados: { evento: "A_CAMINHO" } })]);
    expect(r).toMatchObject({ ok: false, status: 409, erro: "A OS-0001 está em andamento em Loja Centro. Pause ou conclua a OS-0001 e tente de novo." });
    expect(await prisma.atividadeAviso.count({ where: { atividadeId: "aB" } })).toBe(0);
  });

  it("no MESMO local (outro cliente, mesmo endereço) passa; com 'uma OS por vez', não", async () => {
    comoTecnico();
    await modo("UMA");
    const [r1] = await sync([op("avisoCliente", "aC", { dados: { evento: "A_CAMINHO" } })]);
    expect(r1).toMatchObject({ ok: false, status: 409 });
    expect(r1.erro).toContain("uma OS por vez");
    await modo("MESMO_LOCAL");
    const [r2] = await sync([op("avisoCliente", "aC", { dados: { evento: "CHEGOU" } })]);
    expect(r2).toMatchObject({ ok: true });
    expect(await status("aC")).toBe("EM_ANDAMENTO");
  });

  it("pausar a outra e chegar, no mesmo envio (o 'Pausar e iniciar' sem sinal): passa; retomar a pausada com ela em andamento: recusado", async () => {
    comoTecnico();
    const pausa = randomUUID();
    const pausar = (id: string, clientId: string) => op("pausar", id, { dados: { clientId, motivoId: null, motivo: "Almoço/intervalo", impedimento: false, observacao: null } });
    const rs = await sync([pausar("aA", pausa), pausar("aC", randomUUID()), op("avisoCliente", "aB", { dados: { evento: "CHEGOU" } })]);
    expect(rs.map((r) => r.ok)).toEqual([true, true, true]);
    expect(await status("aB")).toBe("EM_ANDAMENTO");
    const [r] = await sync([op("retomar", "aA", { dados: { pausaClientId: pausa } })]);
    expect(r).toMatchObject({ ok: false, status: 409, erro: "A OS-0002 está em andamento em Shopping Norte. Pause ou conclua a OS-0002 e tente de novo." });
    expect(await prisma.atividadePausa.count({ where: { atividadeId: "aA", fim: null } })).toBe(1);
    // sem restrição: retoma
    await modo("LIVRE");
    const [r2] = await sync([op("retomar", "aA", { dados: { pausaClientId: pausa } })]);
    expect(r2).toMatchObject({ ok: true });
    await modo("MESMO_LOCAL");
  });

  it("'Cheguei' longe do endereço (confirmado no app): a distância fica no histórico da OS", async () => {
    comoTecnico();
    await modo("LIVRE");
    await prisma.atividadeOs.create({ data: { id: "aE", empresaId: "e1", ordemServicoId: "osA", titulo: "Retorno", tecnicoId: "t1", dataAgendada: new Date(), status: "AGENDADA" } });
    const [r] = await sync([op("avisoCliente", "aE", { dados: { evento: "CHEGOU", longe: { distanciaM: 2300, lat: -23.97, lng: -46.33, precisao: 18 } } })]);
    expect(r).toMatchObject({ ok: true });
    const h = await prisma.osHistorico.findMany({ where: { ordemServicoId: "osA", acao: "Chegada longe do endereço" } });
    expect(h).toHaveLength(1);
    expect(h[0].usuarioId).toBe("uT");
    expect(h[0].detalhes).toBe("\"Retorno\": o técnico registrou a chegada a 2,3 km do endereço da OS (precisão do GPS 18 m) e confirmou no app. Posição -23.970000, -46.330000.");
    await modo("MESMO_LOCAL");
  });

  it("horas: duas OS sobrepostas do João contam o tempo real; a da Rosa (sozinha) fica inteira", async () => {
    const { horasSemDobra } = await import("@/lib/projetos/horas-simultaneas-server");
    const t0 = Date.parse("2026-11-10T11:00:00Z");
    await prisma.atividadeOs.createMany({ data: [
      { id: "h1", empresaId: "e1", ordemServicoId: "osA", titulo: "H1", tecnicoId: "t1", status: "CONCLUIDA", iniciadaEm: new Date(t0), concluidaEm: new Date(t0 + 4 * H) },
      { id: "h2", empresaId: "e1", ordemServicoId: "osB", titulo: "H2", tecnicoId: "t1", status: "CONCLUIDA", iniciadaEm: new Date(t0 + 2 * H), concluidaEm: new Date(t0 + 6 * H) },
      { id: "h3", empresaId: "e1", ordemServicoId: "osD", titulo: "H3", tecnicoId: "t2", status: "CONCLUIDA", iniciadaEm: new Date(t0), concluidaEm: new Date(t0 + 4 * H) },
    ] });
    const ler = (id: string) => prisma.atividadeOs.findUnique({ where: { id }, select: { id: true, iniciadaEm: true, concluidaEm: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } }, pausas: { select: { inicio: true, fim: true } } } });
    // só a h1 pedida: a h2 (outra OS do João, na mesma hora) é buscada no banco
    const h = await horasSemDobra(prisma, "e1", [await ler("h1"), await ler("h3")]);
    expect(h.get("h1|t1")).toBe(3);
    expect(h.get("h3|t2")).toBe(4);
    // outra empresa nunca entra na conta
    expect(await horasSemDobra(prisma, "e2", [await ler("h1")])).toEqual(new Map([["h1|t1", 4]]));
  });
});
