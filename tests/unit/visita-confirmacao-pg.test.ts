/**
 * Confirmação da visita, pelas rotas reais, num PostgreSQL real: pedir, responder pelo link, registrar por telefone, remarcar.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/visita-confirmacao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes } from "@/lib/permissoes";
import { chaveHojeBR, inicioDoDiaBR } from "@/lib/fuso";
import { MSG_ACABOU_DE_SAIR, MSG_JA_PEDIDA, MSG_JA_RESPONDIDA, MSG_NAO_CABE, MSG_SEM_CELULAR, SITUACOES_CONFIRMACAO } from "@/lib/visitas/confirmacao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_confirmacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const fila = vi.hoisted(() => [] as (() => unknown)[]);
const push = vi.hoisted(() => [] as any[]);
const emails = vi.hoisted(() => [] as any[]);
const correio = vi.hoisted(() => ({ ok: true, espera: 0 }));
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (f: () => unknown) => { fila.push(f); } }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<object>()), enviarPush: async (p: any) => { push.push(p); return null; } }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), enviarEmail: async (_e: string, p: any) => {
  if (correio.espera) await new Promise((r) => setTimeout(r, correio.espera));
  if (!correio.ok) return { ok: false, erro: "caixa cheia" };
  emails.push(p); return { ok: true };
} }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("confirmação da visita (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  const as = (dia: number, hora = 14, minuto = 0) => new Date(inicioDoDiaBR(chaveHojeBR(dia))!.getTime() + (hora * 60 + minuto) * 60_000);
  const logar = async (id: string, permissoes: Parameters<typeof montarPermissoes>[0], extra: object = {}) => {
    sessao.atual = { user: { id, empresaId: "e1", name: id, email: `${id}@ficticio.test`, role: "OPERADOR", permissoes: montarPermissoes(permissoes), ...extra } };
  };
  const comoAgenda = () => logar("agenda", { ordens: ["visualizar", "editar"] });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj: e === "e1" ? "12345678000190" : "12345678000270", email: `${e}@ficticio.test`, telefone: "6130000000" } });
      await prisma.usuario.create({ data: { id: `abre-${e}`, empresaId: e, nome: "Quem abre", email: `abre-${e}@ficticio.test`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente Fictício", celular: "61999990000", email: "cliente@ficticio.test", unidades: { create: { id: `un-${e}`, empresaId: e, nome: "Sede Norte" } } } });
    }
    for (const [id, permissoes] of [["agenda", { ordens: ["visualizar", "editar"] }], ["colega", { ordens: ["visualizar", "editar"] }], ["soVe", { ordens: ["visualizar"] }]] as const) {
      await prisma.perfilAcesso.create({ data: { id: `p-${id}`, empresaId: "e1", nome: id, tipo: "SUPERVISOR", permissoes: montarPermissoes(permissoes as any) } });
      await prisma.usuario.create({ data: { id, empresaId: "e1", nome: id, email: `${id}@ficticio.test`, senha: "x", role: "OPERADOR", perfilAcessoId: `p-${id}` } });
    }
    await prisma.cliente.create({ data: { id: "c-mudo", empresaId: "e1", nome: "Sem Contato" } });
  }, 120_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  beforeEach(async () => {
    fila.length = push.length = emails.length = 0; correio.ok = true; correio.espera = 0;
    await prisma.tentativaAcesso.deleteMany({}).catch(() => {});
    await comoAgenda();
  });

  async function visita(d: { empresa?: string; dataAgendada?: Date | null; semHorario?: boolean; status?: string; osStatus?: string; clienteId?: string } = {}) {
    const e = d.empresa ?? "e1";
    const os = await prisma.ordemServico.create({ data: {
      empresaId: e, numero: `OS-${++n}`, clienteId: d.clienteId ?? `c-${e}`, unidadeId: d.clienteId ? null : `un-${e}`, criadoPorId: `abre-${e}`, descricao: "Limpeza", status: d.osStatus ?? "AGENDADA",
      atividades: { create: { empresaId: e, titulo: "Limpeza", status: d.status ?? "AGENDADA", dataAgendada: d.dataAgendada === undefined ? as(1) : d.dataAgendada, semHorario: d.semHorario ?? false } },
    }, include: { atividades: true } });
    return { osId: os.id as string, id: os.atividades[0].id as string, numero: os.numero as string };
  }
  const req = (corpo: unknown, ip = "10.0.0.1") => new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(corpo), headers: { "x-forwarded-for": ip } });
  const esvaziar = async () => { for (const f of fila.splice(0)) await f(); };
  async function pedir(ids: string[], canal = "EMAIL", extra: object = {}) {
    const { POST } = await import("@/app/api/atividades/confirmacao/route");
    const r = await POST(req({ ids, canal, ...extra }));
    return { status: r.status, json: await r.json() as any };
  }
  async function previa(ids: string[]) {
    const { GET } = await import("@/app/api/atividades/confirmacao/route");
    const r = await GET(new NextRequest(`http://localhost/x?ids=${ids.join(",")}`));
    return { status: r.status, json: await r.json() as any };
  }
  async function telefone(corpo: object) {
    const { POST } = await import("@/app/api/atividades/confirmacao/resposta/route");
    const r = await POST(req(corpo));
    return { status: r.status, json: await r.json() as any };
  }
  async function responder(token: string, corpo: object, ip?: string) {
    const { POST } = await import("@/app/api/publico/visitas/[token]/responder/route");
    const r = await POST(req(corpo, ip), { params: Promise.resolve({ token }) });
    await esvaziar();
    return { status: r.status, json: await r.json() as any };
  }
  const gravados = (atividadeId: string) => prisma.atividadeConfirmacao.findMany({ where: { atividadeId }, orderBy: { criadoEm: "asc" } });
  const historico = async (osId: string) => (await prisma.osHistorico.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" } })).map((h: any) => h.acao);
  const estado = async (token: string) => (await (await import("@/lib/visitas/confirmacao-server")).pedidoDoLink(token))?.estado ?? null;
  async function mover(id: string, dataAgendada: Date, antes: Date) {
    await prisma.atividadeOs.update({ where: { id }, data: { dataAgendada } });
    await (await import("@/lib/push/eventos")).notificarReagendamento("e1", id, antes);
  }

  it("pede por e-mail: uma linha, o link, o histórico, e nada muda na visita", async () => {
    const v = await visita();
    const r = await pedir([v.id]);
    expect(r).toMatchObject({ status: 200, json: { itens: [{ id: v.id, ok: true, para: "cliente@ficticio.test" }] } });
    const [p] = await gravados(v.id);
    expect(p).toMatchObject({ empresaId: "e1", canal: "EMAIL", enviadaPara: "cliente@ficticio.test", pedidaPorId: "agenda", resposta: null, dataAgendada: as(1) });
    expect(p.token.length).toBeGreaterThanOrEqual(43);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ tipo: "VISITA_CONFIRMAR", para: "cliente@ficticio.test" });
    expect(emails[0].variaveis.link_documento).toMatch(new RegExp(`/visita/${p.token}$`));
    expect(await historico(v.osId)).toEqual(["Confirmação da visita pedida"]);
    expect(await prisma.atividadeOs.findUnique({ where: { id: v.id } })).toMatchObject({ status: "AGENDADA", dataAgendada: as(1) });
  });

  it("duplo toque e duas pessoas ao mesmo tempo: um e-mail só", async () => {
    const v = await visita();
    correio.espera = 50;
    const r = await Promise.all(Array.from({ length: 6 }, () => pedir([v.id])));
    expect(r.filter((x) => x.json.itens[0].ok)).toHaveLength(1);
    expect(r.filter((x) => !x.json.itens[0].ok).every((x) => x.json.itens[0].motivo === MSG_JA_PEDIDA && x.json.itens[0].jaPedida)).toBe(true);
    expect(emails).toHaveLength(1);
    expect(await gravados(v.id)).toHaveLength(1);
  });

  it("enviar de novo: só depois de um minuto, um por vez, com o mesmo link", async () => {
    const v = await visita();
    await pedir([v.id]);
    expect((await pedir([v.id], "EMAIL", { deNovo: true })).json.itens[0]).toMatchObject({ ok: false, motivo: MSG_ACABOU_DE_SAIR });
    const [antes] = await gravados(v.id);
    await prisma.atividadeConfirmacao.update({ where: { id: antes.id }, data: { enviadaEm: new Date(Date.now() - 120_000) } });
    const r = await Promise.all([1, 2, 3].map(() => pedir([v.id], "EMAIL", { deNovo: true })));
    expect(r.filter((x) => x.json.itens[0].ok)).toHaveLength(1);
    expect(emails).toHaveLength(2);
    expect((await gravados(v.id))[0].token).toBe(antes.token);
  });

  it("o e-mail falhou: a visita volta para A pedir, com o motivo, e o próximo envio sai", async () => {
    const v = await visita();
    correio.ok = false;
    const r = await pedir([v.id]);
    expect(r.json.itens[0]).toMatchObject({ ok: false });
    expect(r.json.itens[0].motivo).toContain("caixa cheia");
    expect((await gravados(v.id))[0]).toMatchObject({ enviadaEm: null, canal: null });
    expect((await previa([v.id])).json.itens[0].situacao).toBe("A_PEDIR");
    correio.ok = true;
    expect((await pedir([v.id])).json.itens[0].ok).toBe(true);
    expect(await historico(v.osId)).toEqual(["Confirmação da visita não enviada", "Confirmação da visita pedida"]);
  });

  it("várias de uma vez: cada uma com o resultado dela; a iniciada, a passada e a cancelada não recebem", async () => {
    const boa = await visita(), iniciada = await visita({ status: "EM_ANDAMENTO" }), passada = await visita({ dataAgendada: as(-1) }), cancelada = await visita({ status: "CANCELADA" }), osCancelada = await visita({ osStatus: "CANCELADA" }), semEmail = await visita({ clienteId: "c-mudo" });
    const r = await pedir([boa, iniciada, passada, cancelada, osCancelada, semEmail].map((v) => v.id));
    expect(r.json.itens.map((i: any) => i.ok)).toEqual([true, false, false, false, false, false]);
    expect(r.json.itens.slice(1, 5).every((i: any) => i.motivo === MSG_NAO_CABE)).toBe(true);
    expect(emails).toHaveLength(1);
    expect(await gravados(semEmail.id)).toHaveLength(0);
  });

  it("WhatsApp: a mensagem pronta com o link, nada é enviado; sem celular, o motivo", async () => {
    const v = await visita(), mudo = await visita({ clienteId: "c-mudo" });
    const r = await pedir([v.id], "WHATSAPP");
    const [p] = await gravados(v.id);
    expect(r.json.itens[0].ok).toBe(true);
    expect(decodeURIComponent(r.json.itens[0].whatsappUrl)).toContain(`/visita/${p.token}`);
    expect(r.json.itens[0].whatsappUrl).toContain("5561999990000");
    expect(emails).toHaveLength(0);
    expect((await pedir([mudo.id], "WHATSAPP")).json.itens[0]).toMatchObject({ ok: false, motivo: MSG_SEM_CELULAR });
    expect((await pedir([v.id, mudo.id], "WHATSAPP")).status).toBe(400);
  });

  it("o cliente confirma pelo link: fica na visita e no histórico, avisa no sino, e a agenda não muda", async () => {
    const v = await visita();
    await pedir([v.id]);
    const [{ token, id }] = await gravados(v.id);
    expect(await responder(token, { resposta: "CONFIRMADA", dias: [chaveHojeBR(3)] })).toEqual({ status: 200, json: { ok: true } });
    expect((await gravados(v.id))[0]).toMatchObject({ resposta: "CONFIRMADA", origem: "LINK", diasIndicados: [] });
    expect(await historico(v.osId)).toEqual(["Confirmação da visita pedida", "Visita confirmada pelo cliente"]);
    expect(push).toHaveLength(1);
    expect(push[0]).toMatchObject({ tipo: "VISITA_RESPOSTA", empresaId: "e1", mensagem: { url: `/ordens/${v.osId}` } });
    expect(push[0].chave).toContain(id);
    // O segundo toque, mesmo mudando de ideia, recebe a resposta que vale
    expect((await responder(token, { resposta: "OUTRO_DIA" })).status).toBe(409);
    expect((await gravados(v.id))[0].resposta).toBe("CONFIRMADA");
    expect(push).toHaveLength(1);
    expect((await pedir([v.id], "EMAIL", { deNovo: true })).json.itens[0]).toMatchObject({ ok: false, motivo: MSG_JA_RESPONDIDA });
  });

  it("toques ao mesmo tempo no link: uma resposta, um aviso", async () => {
    const v = await visita();
    await pedir([v.id]);
    const [{ token }] = await gravados(v.id);
    const r = await Promise.all([1, 2, 3, 4].map((i) => responder(token, { resposta: i % 2 ? "CONFIRMADA" : "OUTRO_DIA" })));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409, 409]);
    expect(push).toHaveLength(1);
    expect((await historico(v.osId)).filter((a: string) => a !== "Confirmação da visita pedida")).toHaveLength(1);
  });

  it("pede outro dia: guarda até três dias e o período, e a visita continua onde está", async () => {
    const v = await visita();
    await pedir([v.id]);
    const [{ token }] = await gravados(v.id);
    expect((await responder(token, { resposta: "OUTRO_DIA", dias: [1, 2, 3, 4].map((d) => chaveHojeBR(d)) })).status).toBe(400);
    expect((await responder(token, { resposta: "OUTRO_DIA", dias: [chaveHojeBR(-1)] })).json.erro).toBe("Este dia já passou. Escolha outro.");
    expect((await responder(token, { resposta: "TALVEZ" })).status).toBe(400);
    expect((await responder(token, { resposta: "OUTRO_DIA", dias: [chaveHojeBR(5), chaveHojeBR(4)], periodo: "TARDE" })).status).toBe(200);
    expect((await gravados(v.id))[0]).toMatchObject({ resposta: "OUTRO_DIA", diasIndicados: [chaveHojeBR(4), chaveHojeBR(5)], periodoIndicado: "TARDE" });
    expect(push[0].mensagem.titulo).toContain("Cliente pediu outro dia");
    expect(push[0].mensagem.corpo).toContain("à tarde");
    expect((await prisma.atividadeOs.findUnique({ where: { id: v.id } })).dataAgendada).toEqual(as(1));
  });

  it("remarcou, trocou a hora ou cancelou: o link antigo diz isso e não recebe resposta; voltar ao dia antigo não o revive", async () => {
    const remarcada = await visita(), cancelada = await visita(), daOs = await visita();
    await pedir([remarcada.id, cancelada.id, daOs.id]);
    const t = async (v: { id: string }) => (await gravados(v.id))[0].token;
    await prisma.atividadeOs.update({ where: { id: remarcada.id }, data: { dataAgendada: as(1, 15) } });
    expect(await estado(await t(remarcada))).toBe("MUDOU"); // na hora, antes de qualquer rotina
    const r = await responder(await t(remarcada), { resposta: "CONFIRMADA" });
    expect(r).toMatchObject({ status: 410, json: { mudou: true } });
    expect(r.json.erro).toContain("não vale mais");
    await mover(remarcada.id, as(1, 15), as(1));
    await mover(remarcada.id, as(1), as(1, 15));
    expect(await estado(await t(remarcada))).toBe("MUDOU");
    expect((await previa([remarcada.id])).json.itens[0].situacao).toBe("A_PEDIR");
    // Pedir de novo no dia antigo abre outro link, e o primeiro não volta
    const velho = await t(remarcada);
    expect((await pedir([remarcada.id])).json.itens[0].ok).toBe(true);
    expect(await t(remarcada)).not.toBe(velho);
    expect(await estado(velho)).toBeNull();
    expect(await estado(await t(remarcada))).toBe("ABERTO");

    await prisma.atividadeOs.update({ where: { id: cancelada.id }, data: { status: "CANCELADA" } });
    await prisma.ordemServico.update({ where: { id: daOs.osId }, data: { status: "CANCELADA" } });
    for (const v of [cancelada, daOs]) {
      expect(await estado(await t(v))).toBe("CANCELADA");
      expect((await responder(await t(v), { resposta: "CONFIRMADA" })).status).toBe(410);
      expect((await gravados(v.id))[0].resposta).toBeNull();
    }
    expect(push.filter((p) => p.tipo === "VISITA_RESPOSTA")).toHaveLength(0);
  });

  it("a remarcação pela janela da lista encerra o pedido e deixa a visita em A pedir", async () => {
    const v = await visita({ semHorario: true, dataAgendada: as(1, 12) });
    await telefone({ atividadeId: v.id, resposta: "OUTRO_DIA", dias: [chaveHojeBR(4)] });
    const { POST } = await import("@/app/api/atividades/lote/route");
    const r = await POST(req({ acao: "remarcar", ids: [v.id], dia: chaveHojeBR(4), avisarClientes: false, confirmarConflito: true }));
    expect((await r.json()).itens[0].ok).toBe(true);
    await esvaziar();
    expect((await gravados(v.id))[0].encerradaEm).toBeInstanceOf(Date);
    expect((await previa([v.id])).json.itens[0].situacao).toBe("A_PEDIR");
  });

  it("validade: a hora passou, o link não recebe; o dia passou, nem a resposta dada aparece", async () => {
    const { pedidoDoLink, responderPeloLink } = await import("@/lib/visitas/confirmacao-server");
    const v = await visita(), semHora = await visita({ semHorario: true, dataAgendada: as(1, 12) });
    await pedir([v.id, semHora.id]);
    const [{ token }] = await gravados(v.id), [{ token: dois }] = await gravados(semHora.id);
    expect((await pedidoDoLink(token, as(1, 13, 59)))!.estado).toBe("ABERTO");
    expect((await pedidoDoLink(token, as(1, 14, 1)))!.estado).toBe("VENCIDO");
    expect((await pedidoDoLink(dois, as(1, 20)))!.estado).toBe("ABERTO");
    expect(await responderPeloLink(token, { resposta: "CONFIRMADA", dias: [], periodo: null }, as(1, 14, 1))).toEqual({ ok: false, estado: "VENCIDO" });
    await responder(token, { resposta: "CONFIRMADA" });
    expect((await pedidoDoLink(token, as(1, 20)))!.estado).toBe("CONFIRMADA");
    expect((await pedidoDoLink(token, as(2, 1)))!.estado).toBe("VENCIDO");
  });

  it("o link mostra só empresa, serviço, local, dia e período: nada do cliente", async () => {
    const v = await visita();
    await pedir([v.id]);
    const lido = await (await import("@/lib/visitas/confirmacao-server")).pedidoDoLink((await gravados(v.id))[0].token);
    expect(lido).toMatchObject({ servico: "Visita técnica", local: "Sede Norte" });
    expect(JSON.stringify(lido!.pedido.atividade)).not.toMatch(/Cliente Fictício|Limpeza/);
  });

  it("limite de tentativas: endereço inventado conta, e depois dele nem o link bom responde", async () => {
    const v = await visita();
    await pedir([v.id]);
    const [{ token }] = await gravados(v.id);
    let ultimo = 404;
    for (let i = 0; i < 40 && ultimo === 404; i++) ultimo = (await responder(`inventado-${i}`, { resposta: "CONFIRMADA" }, "10.9.9.9")).status;
    expect(ultimo).toBe(429);
    expect((await responder(token, { resposta: "CONFIRMADA" }, "10.9.9.9")).status).toBe(429);
    expect((await responder(token, { resposta: "CONFIRMADA" }, "10.9.9.8")).status).toBe(200);
  });

  it("por telefone: com ou sem pedido, corrige a anterior e não passa por cima da que chegou pelo link", async () => {
    const v = await visita();
    expect((await telefone({ atividadeId: v.id, resposta: "OUTRO_DIA", dias: [chaveHojeBR(4)], periodo: "MANHA" })).status).toBe(200);
    const [p] = await gravados(v.id);
    expect(p).toMatchObject({ resposta: "OUTRO_DIA", origem: "TELEFONE", registradaPorId: "agenda", enviadaEm: null, diasIndicados: [chaveHojeBR(4)] });
    expect((await telefone({ atividadeId: v.id, resposta: "CONFIRMADA", vista: p.respondidaEm.toISOString() })).status).toBe(200);
    expect((await gravados(v.id))[0]).toMatchObject({ resposta: "CONFIRMADA", diasIndicados: [], periodoIndicado: null });
    expect(await historico(v.osId)).toEqual(["Cliente pediu outro dia", "Visita confirmada pelo cliente"]);

    const w = await visita();
    await pedir([w.id]);
    await responder((await gravados(w.id))[0].token, { resposta: "OUTRO_DIA", dias: [chaveHojeBR(6)] });
    expect(await telefone({ atividadeId: w.id, resposta: "CONFIRMADA", vista: null })).toEqual({ status: 409, json: { erro: MSG_JA_RESPONDIDA } });
    expect((await gravados(w.id))[0].resposta).toBe("OUTRO_DIA");
    expect((await telefone({ atividadeId: (await visita({ status: "EM_ANDAMENTO" })).id, resposta: "CONFIRMADA" })).status).toBe(422);
  });

  it("permissão: sem editar OS, técnico e outra empresa não pedem, não veem e não registram", async () => {
    const v = await visita(), outra = await visita({ empresa: "e2" });
    expect((await pedir([outra.id])).json.itens[0]).toMatchObject({ ok: false, motivo: expect.stringContaining("não encontrada") });
    expect((await previa([outra.id])).json.itens).toEqual([]);
    expect((await telefone({ atividadeId: outra.id, resposta: "CONFIRMADA" })).status).toBe(404);
    await logar("soVe", { ordens: ["visualizar"] });
    expect([(await pedir([v.id])).status, (await previa([v.id])).status, (await telefone({ atividadeId: v.id, resposta: "CONFIRMADA" })).status]).toEqual([403, 403, 403]);
    sessao.atual = null;
    expect((await pedir([v.id])).status).toBe(401);
    expect(emails).toHaveLength(0);
    expect(await prisma.atividadeConfirmacao.count({ where: { atividadeId: { in: [v.id, outra.id] } } })).toBe(0);
  });

  it("o filtro da lista traz as mesmas visitas que o selo mostra", async () => {
    await prisma.ordemServico.deleteMany({ where: { empresaId: "e1" } });
    const vs = [];
    for (const d of [{}, {}, {}, {}, {}, { status: "EM_ANDAMENTO" }, { status: "CONCLUIDA", osStatus: "CONCLUIDA" }, { osStatus: "CANCELADA" }, { dataAgendada: as(-1) }, { dataAgendada: null }, { semHorario: true, dataAgendada: as(0, 12) }, { dataAgendada: as(0, 0, 1) }]) vs.push(await visita(d));
    await pedir([vs[1].id, vs[2].id, vs[3].id]);
    await responder((await gravados(vs[2].id))[0].token, { resposta: "CONFIRMADA" });
    await responder((await gravados(vs[3].id))[0].token, { resposta: "OUTRO_DIA" });
    await pedir([vs[4].id]); await mover(vs[4].id, as(2), as(1)); // remarcada: volta para A pedir
    await prisma.atividadeOs.update({ where: { id: vs[2].id }, data: { status: "EM_ANDAMENTO" } }); // confirmada e já iniciada
    const { atividadesParaPlanilha } = await import("@/lib/atividades/lista-server");
    const todas = await atividadesParaPlanilha("e1", {}, new Date(), undefined as any);
    expect(todas).toHaveLength(vs.length);
    for (const s of SITUACOES_CONFIRMACAO) {
      const noFiltro = (await atividadesParaPlanilha("e1", { confirmacao: s }, new Date(), undefined as any)).map((l) => l.id).sort();
      expect({ s, ids: noFiltro }).toEqual({ s, ids: todas.filter((l) => l.confirmacao?.situacao === s).map((l) => l.id).sort() });
      expect(noFiltro.length).toBeGreaterThan(0);
    }
    expect((await atividadesParaPlanilha("e1", { confirmacao: "CONFIRMADA" }, new Date(), undefined as any)).map((l) => l.id)).toEqual([vs[2].id]);
  });

  it("o app do técnico mostra a resposta só para o dia em que a visita está marcada", async () => {
    const { cartaoDaAtividade } = await import("@/lib/tecnico/dia");
    const v = await visita();
    const noApp = async () => { const c: any = await cartaoDaAtividade("e1", v.id); return (c?.cartao ?? c)?.confirmacao ?? null; };
    expect(await noApp()).toBeNull();
    await telefone({ atividadeId: v.id, resposta: "CONFIRMADA" });
    expect(await noApp()).toBe("CONFIRMADA");
    await mover(v.id, as(3), as(1));
    expect(await noApp()).toBeNull();
  });

  it("o SQL é igual ao schema, roda duas vezes e não muda o que existe", async () => {
    const v = await visita();
    await telefone({ atividadeId: v.id, resposta: "OUTRO_DIA", dias: [chaveHojeBR(4)] });
    const desenho = () => prisma.$queryRawUnsafe(`
      SELECT 'c' AS t, column_name AS nome, data_type || coalesce(datetime_precision::text, '') || is_nullable || coalesce(column_default, '') AS d FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'atividade_confirmacoes'
      UNION ALL SELECT 'i', indexname, replace(indexdef, '${SCHEMA}.', '') FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'atividade_confirmacoes'
      UNION ALL SELECT 'k', conname, replace(pg_get_constraintdef(oid), '${SCHEMA}.', '') FROM pg_constraint WHERE conrelid = '"${SCHEMA}".atividade_confirmacoes'::regclass ORDER BY 1, 2`);
    const rodar = () => execFileSync("psql", [URL_PG!, "-q", "-v", "ON_ERROR_STOP=1", "-c", `SET search_path TO "${SCHEMA}"`, "-f", "prisma/sql/2027-08-04_confirmacao_da_visita.sql"], { cwd: RAIZ, stdio: "pipe" });
    const doSchema = await desenho();
    rodar(); rodar();
    expect(await desenho()).toEqual(doSchema);
    expect(await gravados(v.id)).toHaveLength(1);
    await prisma.$executeRawUnsafe(`DROP TABLE "${SCHEMA}".atividade_confirmacoes`);
    rodar();
    expect(await desenho()).toEqual(doSchema);
  });
});
