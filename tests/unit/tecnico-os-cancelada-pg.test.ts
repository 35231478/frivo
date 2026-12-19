/**
 * OS CANCELADA no escritório e o app do técnico (teste do Edione em produção, 04/12: a OS-4470 foi cancelada e mesmo
 * assim apareceu no Meu dia do dia seguinte; o técnico registrou chegada, iniciou e concluiu, e o cliente recebeu
 * "Técnico chegou ao local"). Rotas reais com o Prisma real num PostgreSQL real; só o Resend é de mentira:
 *  - a atividade (aberta) da OS cancelada some do Meu dia e da Agenda; o aparelho que a tinha guardada recebe o
 *    "saiu do seu dia: cancelada" no próximo sync;
 *  - o servidor recusa chegada, início, equipamento feito, pausa e conclusão com a mensagem clara, e nada é gravado;
 *  - nenhum aviso ao cliente (o e-mail não sai; o retrato não leva o WhatsApp nem os botões de aviso);
 *  - o comentário segue a regra dele (conversa só para leitura);
 *  - cancelar não mexe nas atividades: reaberta a OS, tudo volta como estava.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/tecnico-os-cancelada-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { chaveDiaBR, inicioHojeBR } from "@/lib/fuso";
import { decidirAviso } from "@/lib/tecnico/aviso-cliente";
import { statusNoApp } from "@/lib/tecnico/somente-leitura";

// Meio-dia em Brasília: a rodada não atravessa a meia-noite (o "hoje" do teste é o do código)
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_os_cancelada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const H = 3_600_000;
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const resend = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { resend.enviados.push(m); return { data: { id: "x" } }; } }; } }));

const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "João", email: "uT@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
};

async function get(rota: string, params: Record<string, string> = {}, cab: Record<string, string> = {}, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod.GET(new NextRequest(`http://localhost/api/x${busca}`, { headers: cab }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
}
async function sync(operacoes: unknown[]) {
  const { POST } = await import("@/app/api/tecnico/sync/route");
  const res = await POST(new NextRequest("http://localhost/api/tecnico/sync", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacoes, agora: new Date().toISOString() }),
  }));
  return (await res.json()).resultados as { id: string; ok: boolean; status: number; erro?: string }[];
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) =>
  ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });

describe("regras puras", () => {
  it("no app, a atividade aberta de OS cancelada vale como cancelada; a concluída continua concluída", () => {
    expect(statusNoApp("AGENDADA", "CANCELADA")).toBe("CANCELADA");
    expect(statusNoApp("EM_ANDAMENTO", "CANCELADA")).toBe("CANCELADA");
    expect(statusNoApp("CONCLUIDA", "CANCELADA")).toBe("CONCLUIDA");
    expect(statusNoApp("AGENDADA", "AGENDADA")).toBe("AGENDADA");
    expect(statusNoApp("EM_ANDAMENTO", null)).toBe("EM_ANDAMENTO");
  });
  it("aviso ao cliente: OS cancelada nunca avisa, mesmo ligado e em tempo", () => {
    expect(decidirAviso({ ligado: true, atrasoMs: 0, evento: "CHEGOU", chegadaRegistrada: false, osCancelada: true }))
      .toEqual({ enviar: false, status: "INDISPONIVEL", detalhe: "OS cancelada" });
    expect(decidirAviso({ ligado: true, atrasoMs: 0, evento: "CHEGOU", chegadaRegistrada: false, osCancelada: false })).toEqual({ enviar: true });
  });
});

describe.skipIf(!URL_PG)("OS cancelada no escritório: some do app e o servidor recusa (PostgreSQL real)", () => {
  let prisma: any;
  let MSG_OS_CANCELADA = "";
  const hoje = inicioHojeBR();
  const as9 = new Date(hoje.getTime() + 9 * H);
  const amanha = new Date(hoje.getTime() + 34 * H);
  const ids = (l: { atividadeId: string }[]) => l.map((c) => c.atividadeId).sort();

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    ({ MSG_OS_CANCELADA } = await import("@/lib/execucao/contexto"));
    await Promise.all(["tecnico/meu-dia", "tecnico/agenda", "tecnico/sync", "tecnico/atividades/[atividadeId]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total Engenharia Ltda", nomeFantasia: "Clima Total", cnpj: "1", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appAvisarCliente: true, appExibirContatosCliente: true, appExibirDadosCliente: true } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "avisos@ct.com.br", nomeRemetente: "Clima Total" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "uT@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "uT@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "1", email: "manutencao@hospital.com", celular: "(11) 97777-0000" } });
    const os = (id: string, numero: string) => ({ id, empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva" });
    await prisma.ordemServico.createMany({ data: [os("osCanc", "OS-4470"), os("osOk", "OS-4471")] });
    const at = (id: string, osId: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", ordemServicoId: osId, titulo: "Preventiva mensal", tecnicoId: "t1", dataAgendada: as9, status: "AGENDADA", ...extra });
    await prisma.atividadeOs.createMany({ data: [
      at("aCanc", "osCanc"), at("aCancAmanha", "osCanc", { dataAgendada: amanha }), at("aOk", "osOk"), at("aOkAmanha", "osOk", { dataAgendada: amanha }),
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    resend.enviados.length = 0;
    comoTecnico();
    // Cada caso começa com a OS cancelada pelo escritório (só a OS: as atividades continuam abertas, como em produção)
    await prisma.ordemServico.update({ where: { id: "osCanc" }, data: { status: "CANCELADA" } });
  });

  it("some do Meu dia e da Agenda; o aparelho que a tinha guardada recebe 'cancelada' no próximo sync", async () => {
    const dia = (await get("tecnico/meu-dia", {}, { "x-frivo-antes": "aCanc,aOk" })).json;
    expect(ids([...dia.atividades, ...dia.anteriores])).toEqual(["aOk"]);
    expect(dia.saidas).toEqual([{ atividadeId: "aCanc", osNumero: "OS-4470", motivo: "cancelada", novaData: null }]);
    const agenda = (await get("tecnico/agenda", {}, {}, "?dias=3")).json;
    expect(ids(agenda.dias.flatMap((d: any) => d.atividades))).toEqual(["aOk", "aOkAmanha"]);
    expect(agenda.dias.map((d: any) => d.dia)).toContain(chaveDiaBR(amanha));
  });

  it("a já começada (em andamento) da OS cancelada também some do Meu dia", async () => {
    await prisma.atividadeOs.update({ where: { id: "aCanc" }, data: { status: "EM_ANDAMENTO", dataAgendada: null } });
    try {
      const dia = (await get("tecnico/meu-dia")).json;
      expect(ids([...dia.atividades, ...dia.anteriores])).toEqual(["aOk"]);
    } finally {
      await prisma.atividadeOs.update({ where: { id: "aCanc" }, data: { status: "AGENDADA", dataAgendada: as9 } });
    }
  });

  it("o servidor recusa chegada, início, equipamento, pausa e conclusão, com a mensagem clara; nada é gravado e o cliente não é avisado", async () => {
    const r = await sync([
      op("avisoCliente", "aCanc", { dados: { evento: "CHEGOU" } }),
      op("iniciar", "aCanc"),
      op("equipamento", "aCanc", { equipamentoId: "eqX", dados: { observacao: "ok" } }),
      op("pausar", "aCanc", { dados: { clientId: randomUUID(), motivoId: null, motivo: "Almoço", impedimento: false } }),
      op("concluir", "aCanc", { dados: {} }),
    ]);
    // A 1ª é recusada com o motivo; as seguintes da mesma atividade esperam por ela (a ordem vale por atividade)
    expect(r[0]).toMatchObject({ ok: false, status: 409, erro: MSG_OS_CANCELADA });
    for (const x of r) expect(x.ok).toBe(false);
    // Uma a uma, cada uma também é recusada pelo mesmo motivo
    for (const o of [op("iniciar", "aCanc"), op("equipamento", "aCanc", { equipamentoId: "eqX", dados: { observacao: "ok" } }), op("concluir", "aCanc", { dados: {} })]) {
      const [x] = await sync([o]);
      expect(x).toMatchObject({ ok: false, status: 409, erro: MSG_OS_CANCELADA });
    }
    const a = await prisma.atividadeOs.findUnique({ where: { id: "aCanc" }, select: { status: true, iniciadaEm: true } });
    expect(a).toEqual({ status: "AGENDADA", iniciadaEm: null });
    expect(await prisma.atividadeAviso.count({ where: { atividadeId: "aCanc" } })).toBe(0);
    expect(resend.enviados).toEqual([]);
    expect((await prisma.ordemServico.findUnique({ where: { id: "osCanc" }, select: { status: true } })).status).toBe("CANCELADA");
    // A outra OS (não cancelada) segue normal no mesmo lote
    const [ok] = await sync([op("avisoCliente", "aOk", { dados: { evento: "CHEGOU" } })]);
    expect(ok).toMatchObject({ ok: true });
    expect(resend.enviados).toHaveLength(1);
  });

  it("o retrato (o que fica no aparelho) mostra a atividade cancelada e sem nada que fale com o cliente", async () => {
    const { status, json } = await get("tecnico/atividades/[atividadeId]", { atividadeId: "aCanc" });
    expect(status).toBe(200);
    expect(json.cartao.status).toBe("CANCELADA");
    expect(json.execucao.atividade.status).toBe("CANCELADA");
    // B2 (auditoria 05/12): só leitura (a trava vinha só do status da atividade, que segue aberta)
    expect(json.execucao.bloqueada).toBe(true);
    expect(json.avisoCliente).toBeNull();
    expect(json.whatsapp).toBeNull();
    // A da OS em dia: tudo como sempre
    const ok = (await get("tecnico/atividades/[atividadeId]", { atividadeId: "aOk" })).json;
    expect(ok.cartao.status).toBe("EM_ANDAMENTO"); // o "Cheguei" do caso anterior começou o atendimento
    expect(ok.execucao.bloqueada).toBe(false);
    expect(ok.avisoCliente).not.toBeNull();
    expect(ok.whatsapp).toBeNull(); // app de campo, item 2: o número do cliente não sai para o app
  });

  it("o comentário da OS cancelada segue a regra dele (conversa só para leitura)", async () => {
    const [r] = await sync([op("comentario", "aCanc", { dados: { clientId: randomUUID(), texto: "Cheguei e o portão está fechado" } })]);
    expect(r.ok).toBe(false);
    expect(r.erro).toBe("OS cancelada: a conversa fica só para leitura.");
  });

  it("cancelar não mexe nas atividades: reaberta a OS, a atividade volta ao Meu dia e o técnico trabalha normalmente", async () => {
    expect((await prisma.atividadeOs.findUnique({ where: { id: "aCanc" }, select: { status: true } })).status).toBe("AGENDADA");
    await prisma.ordemServico.update({ where: { id: "osCanc" }, data: { status: "AGENDADA" } });
    const dia = (await get("tecnico/meu-dia")).json;
    expect(ids(dia.atividades)).toEqual(["aCanc", "aOk"]);
    const [r] = await sync([op("iniciar", "aCanc")]);
    expect(r).toMatchObject({ ok: true });
    expect((await prisma.atividadeOs.findUnique({ where: { id: "aCanc" }, select: { status: true } })).status).toBe("EM_ANDAMENTO");
    await prisma.atividadeOs.update({ where: { id: "aCanc" }, data: { status: "AGENDADA", iniciadaEm: null } });
  });
});
