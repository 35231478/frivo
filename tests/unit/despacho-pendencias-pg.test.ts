/**
 * O DIA DE QUEM DESPACHA, nas Pendências e nas Solicitações, com PostgreSQL real:
 *  - o número de cada item é o da lista que ele abre (esquecidas, impedimento, não concluídas, sem contato, chegada);
 *  - a solicitação pendente conta só no item dela (antes entrava também em "OS sem técnico");
 *  - dois despachantes na mesma solicitação: aceitar e recusar ao mesmo tempo não cancela a OS já agendada;
 *  - o aceite grava a duração, e quem só edita OS também recebe o aviso de choque de horário.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/despacho-pendencias-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MOTIVO_CLIENTE_SEM_EMAIL } from "@/lib/os/aviso-chegada";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_desp_pend_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn() }));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const pedido = (url: string, method = "GET", corpo?: unknown) => new NextRequest(`http://localhost${url}`, { method, ...(corpo ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) });
const spDaUrl = (href: string) => Object.fromEntries(new URL(href, "http://x").searchParams);

describe.skipIf(!URL_PG)("Despacho nas Pendências (PostgreSQL real)", () => {
  let prisma: any;
  const agora = new Date();
  const horas = (n: number) => new Date(agora.getTime() + n * 3_600_000);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Caio", cpf: "1", telefone: "1" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Escola", cpfCnpj: "2" },
      { id: "c3", empresaId: "e1", nome: "Fechada", cpfCnpj: "3", ativo: false }, { id: "c4", empresaId: "e1", nome: "Com contato", cpfCnpj: "4" }, { id: "cX", empresaId: "e2", nome: "Da outra", cpfCnpj: "5" },
    ] });
    const contato = await prisma.contatoCliente.create({ data: { empresaId: "e1", clienteId: "c4", nome: "Rita", email: "rita@x.com" } });
    await prisma.comunicacaoPreferencia.create({ data: { empresaId: "e1", clienteId: "c4", contatoId: contato.id, tipo: "ORDENS" } });

    const os = (id: string, status: string, x: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${id}`, clienteId: "c1", criadoPorId: "uA", status, descricao: "Ar pingando", ...x } });
    const visita = (id: string, osId: string, x: Record<string, unknown>) => prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId: osId, titulo: "Visita", tecnicoId: "t1", ...x } });
    // Esquecidas: três em andamento desde ontem (uma arquivada), uma de agora
    for (const n of [1, 2, 3]) { await os(`esq${n}`, "EM_ANDAMENTO"); await visita(`aEsq${n}`, `esq${n}`, { status: "EM_ANDAMENTO", iniciadaEm: horas(-30), dataAgendada: horas(-30), ...(n === 3 && { arquivadaEm: agora }) }); }
    await os("agora", "EM_ANDAMENTO"); await visita("aAgora", "agora", { status: "EM_ANDAMENTO", iniciadaEm: agora, dataAgendada: agora });
    // Impedimento: duas paradas; e uma pausa comum
    const pausa = (atividadeId: string, x: Record<string, unknown>) => prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId, clientId: `p-${atividadeId}`, motivo: "Sem acesso", inicio: horas(-1), ...x } });
    for (const n of [1, 2, 3]) { await os(`imp${n}`, "PAUSADA"); await visita(`aImp${n}`, `imp${n}`, { status: "EM_ANDAMENTO", iniciadaEm: agora, dataAgendada: agora }); await pausa(`aImp${n}`, { impedimento: n < 3 }); }
    // Não concluídas: duas à espera de nova data
    for (const n of [1, 2]) { await os(`nc${n}`, "ABERTA"); await visita(`aNc${n}`, `nc${n}`, { status: "AGENDADA", dataAgendada: null }); await pausa(`aNc${n}`, { impedimento: true, naoConcluida: true, fim: agora }); }
    // Sem contato para o relatório: c1, c2 e c3 (inativo); c4 tem contato marcado
    for (const c of ["c1", "c2", "c3", "c4"]) { await os(`rel${c}`, "CONCLUIDA", { clienteId: c, dataConclusao: horas(-5) }); await visita(`aRel${c}`, `rel${c}`, { status: "CONCLUIDA", concluidaEm: horas(-5) }); }
    // Cliente não avisado da chegada: duas OS
    for (const a of ["aAgora", "aImp3"]) await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: a, evento: "CHEGOU", dia: new Date("2026-12-24"), registradoEm: agora, usuarioId: "uA", avisoStatus: "SEM_DESTINO", avisoDetalhe: MOTIVO_CLIENTE_SEM_EMAIL } });
    // Uma OS sem técnico
    await os("semTec", "ABERTA");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const contar = async () => {
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    return contarSino({ empresaId: "e1", usuarioId: "uA", escopo: escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false }), filtroTecnico: {}, agora, painel: true } as never) as Promise<any>;
  };
  const solicitacao = (id: string) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `CH-${id}`, clienteId: "c1", criadoPorId: "uA", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", descricao: "Aparelho pingando" } });
  // Cada chamado na sua hora: o Caio não fica com duas visitas no mesmo horário
  const marcadas = new Map<string, string>();
  const horaDe = (id: string) => marcadas.get(id) ?? marcadas.set(id, `${String(8 + marcadas.size).padStart(2, "0")}:00`).get(id)!;
  const aceitar = async (id: string, x: Record<string, unknown> = {}) => {
    const { POST } = await import("@/app/api/solicitacoes/[id]/aceitar/route");
    return POST(pedido(`/api/solicitacoes/${id}/aceitar`, "POST", { dataHora: `2027-01-12T${horaDe(id)}`, descricao: "Aparelho pingando", tecnicoId: "t1", ...x }), { params: Promise.resolve({ id }) });
  };
  const recusar = async (id: string) => {
    const { DELETE } = await import("@/app/api/ordens/[id]/route");
    return DELETE(pedido(`/api/ordens/${id}`, "DELETE", { motivo: "Fora da área", recusa: true }), { params: Promise.resolve({ id }) });
  };

  it("o número de cada item das Pendências é o da lista que ele abre", async () => {
    como();
    const { itemPendencia } = await import("@/lib/alertas/pendencias");
    const { carregarAtividades } = await import("@/lib/atividades/lista-server");
    const { whereOrdensDaLista } = await import("@/lib/listas/filtros-server");
    const { whereClientes, whereFornecedoresAvulsos } = await import("@/lib/listas/filtros");
    const c = await contar();
    for (const [id, n] of [["atividadesEsquecidas", 3], ["impedimentosAbertos", 2], ["visitasNaoConcluidas", 2]] as const) {
      const item = itemPendencia(id, c);
      expect([id, item.valor], id).toEqual([id, n]);
      expect(item.href.startsWith("/atividades?")).toBe(true);
      expect((await carregarAtividades("e1", spDaUrl(item.href), agora, sessao.atual.user)).total, id).toBe(n);
    }
    const semContato = itemPendencia("relatorioSemContato", c);
    expect(semContato.valor).toBe(3);
    const sp = spDaUrl(semContato.href);
    expect((await prisma.cliente.findMany({ where: whereClientes("e1", sp).where, select: { id: true }, orderBy: { id: "asc" } })).map((x: any) => x.id)).toEqual(["c1", "c2", "c3"]);
    expect(whereFornecedoresAvulsos("e1", sp)).toBeNull();
    // "Ver só os próprios": só os clientes das OS da pessoa
    expect(await prisma.cliente.count({ where: whereClientes("e1", sp, [], undefined, { criadoPorId: "ninguém" }).where })).toBe(0);
    const chegada = itemPendencia("avisosChegada", c);
    expect(chegada.valor).toBe(2);
    expect(await prisma.ordemServico.count({ where: await whereOrdensDaLista("e1", spDaUrl(chegada.href), agora) })).toBe(2);
    // o endereço de outra empresa não traz nada desta
    expect((await carregarAtividades("e2", { pendencia: "esquecidas" }, agora, null)).total).toBe(0);
    // valor desconhecido não filtra (nem derruba a tela)
    expect((await carregarAtividades("e1", { pendencia: "qualquer" }, agora, sessao.atual.user)).total).toBeGreaterThan(5);
  });

  it("a solicitação pendente conta só em Solicitações de clientes; aceita sem técnico na visita, volta à conta", async () => {
    como();
    const antes = await contar();
    await solicitacao("sol1"); await solicitacao("sol2");
    const c = await contar();
    expect([c.chamadosPortal - antes.chamadosPortal, c.osSemTecnico - antes.osSemTecnico]).toEqual([2, 0]);
    const { itemPendencia } = await import("@/lib/alertas/pendencias");
    // O item abre a tela Solicitações (#1828), que mostra as pendentes: o número tem de ser o da lista dela
    const { carregarSolicitacoes } = await import("@/lib/solicitacoes-server");
    const item = itemPendencia("chamadosPortal", c);
    expect(item.href.split("?")[0]).toBe("/solicitacoes");
    expect((await carregarSolicitacoes("e1", spDaUrl(item.href), sessao.atual.user)).total).toBe(item.valor);
    // A urgente (Alta, da urgência do cliente, ou Crítica) vai escrita na linha, sem somar de novo no número
    expect([item.detalhe ?? null, c.chamadosUrgentes]).toEqual([null, 0]);
    await prisma.ordemServico.update({ where: { id: "sol1" }, data: { prioridade: "ALTA" } });
    await prisma.ordemServico.update({ where: { id: "sol2" }, data: { prioridade: "CRITICO" } });
    const u = await contar();
    expect([u.chamadosPortal, u.chamadosUrgentes, u.total, itemPendencia("chamadosPortal", u).detalhe]).toEqual([c.chamadosPortal, 2, c.total, "2 urgentes"]);
    const { dadosAtencao } = await import("@/lib/dashboard/visao-geral-server");
    expect(await dadosAtencao("e1", sessao.atual.user)).toMatchObject({ solicitacoes: u.chamadosPortal, urgentes: 2 });
    await prisma.ordemServico.deleteMany({ where: { id: { in: ["sol1", "sol2"] } } });
  });

  it("dois despachantes aceitam a mesma: uma visita só; aceitar e recusar juntos: quem perde recebe 409 e a OS fica como o outro deixou", async () => {
    como();
    await solicitacao("dupla");
    expect((await Promise.all([aceitar("dupla"), aceitar("dupla")])).map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.atividadeOs.count({ where: { ordemServicoId: "dupla" } })).toBe(1);
    for (let i = 0; i < 6; i++) {
      const id = `mista${i}`; await solicitacao(id);
      const [a, r] = await Promise.all([aceitar(id), recusar(id)]);
      expect([a.status, r.status].sort(), id).toEqual([200, 409]);
      const os = await prisma.ordemServico.findUnique({ where: { id }, select: { status: true, _count: { select: { atividades: true } } } });
      expect(os, id).toEqual(a.status === 200 ? { status: "AGENDADA", _count: { atividades: 1 } } : { status: "CANCELADA", _count: { atividades: 0 } });
    }
  });

  it("a recusa que começou antes do aceite não cancela a OS agendada", async () => {
    como();
    await solicitacao("tarde");
    const { cancelarOs } = await import("@/lib/acoes-massa/regras");
    const { SOLICITACAO_PENDENTE, MSG_SOLICITACAO_TRATADA } = await import("@/lib/solicitacoes");
    expect((await aceitar("tarde")).status).toBe(200);
    const r = await cancelarOs("tarde", { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana", motivo: "", role: "OPERADOR", permissoes: permissoesTotais() } as never, { recusa: true, enquanto: { where: { ...SOLICITACAO_PENDENTE }, motivo: MSG_SOLICITACAO_TRATADA } });
    expect(r).toMatchObject({ ok: false, motivo: MSG_SOLICITACAO_TRATADA });
    expect((await prisma.ordemServico.findUnique({ where: { id: "tarde" } })).status).toBe("AGENDADA");
  });

  it("o aceite grava a duração e avisa do choque quem só edita OS; duração ruim: 400", async () => {
    como(montarPermissoes({ ordens: ["visualizar", "editar"] } as never));
    await solicitacao("dur");
    expect((await aceitar("dur", { duracaoMin: 0 })).status).toBe(400);
    expect((await aceitar("dur", { dataHora: "2027-02-02T08:00", duracaoMin: 90 })).status).toBe(200);
    expect((await prisma.atividadeOs.findFirst({ where: { ordemServicoId: "dur" } })).duracaoMin).toBe(90);
    const { GET } = await import("@/app/api/calendario/conflitos/route");
    const choque = async () => { const r = await GET(pedido("/api/calendario/conflitos?" + new URLSearchParams({ quando: "2027-02-02T12:15:00.000Z", tecnicos: "t1", duracao: "" }))); return { status: r.status, json: await r.json() }; };
    expect(await choque()).toEqual({ status: 200, json: { conflitos: ["OS CH-dur às 08:00 (Caio)"], ids: [expect.any(String)] } });
    como(montarPermissoes({ ordens: ["visualizar"] } as never));
    expect((await choque()).status).toBe(403);
  });
});
