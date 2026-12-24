/**
 * A VISITA QUE ATRAVESSA A MEIA-NOITE (PostgreSQL real): o técnico chegou às 23:58 e abre o app às 00:02.
 * Ela continua no Meu dia, no painel do escritório, na Linha do tempo, no Mapa e na Agenda de hoje até concluir ou
 * pausar. Vale na virada do dia, da semana, do mês e do ano. O que não está em curso não vem junto: a concluída, a não
 * concluída, a reagendada depois da chegada e a que ninguém atendeu.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/virada-visita-em-curso-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_virada_visita_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: (u: string) => { throw new Error(`redirect ${u}`); } }));

const br = (dia: string, hora: string) => new Date(`${dia}T${hora}:00.000-03:00`);
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "uT@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoGestor = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } }; };
const quem = { id: "uA", role: "ADMIN" as any, permissoes: permissoesTotais() };

/** véspera (o dia da chegada) → o dia seguinte */
const VIRADAS: [string, string, string][] = [
  ["do dia", "2026-12-22", "2026-12-23"],
  ["da semana e do mês", "2027-01-30", "2027-01-31"],
  ["do mês", "2027-02-28", "2027-03-01"],
  ["do ano", "2026-12-31", "2027-01-01"],
];

describe.skipIf(!URL_PG)("Visita em curso na virada (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  /** Uma OS com uma visita do técnico, agendada para as 23:00 da véspera */
  async function visita(dia: string, dados: Record<string, unknown> = {}) {
    const k = ++n;
    await prisma.ordemServico.create({ data: { id: `os${k}`, empresaId: "e1", numero: `OS-${1000 + k}`, clienteId: "c1", criadoPorId: "uA", descricao: "Corretiva", status: "AGENDADA" } });
    await prisma.atividadeOs.create({ data: { id: `at${k}`, empresaId: "e1", ordemServicoId: `os${k}`, titulo: "Corretiva", tecnicoId: "t1", dataAgendada: br(dia, "23:00"), duracaoMin: 60, ...dados } });
    return `at${k}`;
  }
  const chegada = (atividadeId: string, dia: string, evento = "CHEGOU") => prisma.atividadeAviso.create({
    data: { empresaId: "e1", atividadeId, evento, dia: diaCivilDeChave(dia), registradoEm: br(dia, "23:58"), usuarioId: "uT", avisoStatus: "INDISPONIVEL" },
  });
  const pausa = (atividadeId: string, dia: string, dados: Record<string, unknown> = {}) => prisma.atividadePausa.create({
    data: { empresaId: "e1", atividadeId, motivo: "Falta de peça", impedimento: true, inicio: br(dia, "23:59"), pausadoPorId: "uT", clientId: randomUUID(), ...dados },
  });
  const meuDia = async () => {
    comoTecnico();
    const { GET } = await import("@/app/api/tecnico/meu-dia/route");
    return (await GET(new NextRequest("http://localhost/api/tecnico/meu-dia"))).json();
  };
  const noApp = async () => { const d = await meuDia(); return [...d.atividades, ...d.anteriores].map((c: any) => c.atividadeId).sort(); };
  const noPainel = async (dia: string) => (await (await import("@/lib/dashboard/visao-geral-server")).dadosOperacao("e1", quem, dia)).atividades.map((a: any) => a.id).sort();
  /** A Agenda desenhada pela própria página: os cartões de um dia */
  async function naAgenda(dia: string, view: "mensal" | "semanal", noDia = dia) {
    comoGestor();
    const [ano, mes, d] = dia.split("-").map(Number);
    const { default: Pagina } = await import("@/app/(dashboard)/calendario/page");
    const el: any = await (Pagina as any)({ searchParams: Promise.resolve({ ano: String(ano), mes: String(mes), dia: String(d), view }) });
    let achado: any = null;
    const andar = (x: any) => {
      if (!x || achado) return;
      if (Array.isArray(x)) { x.forEach(andar); return; }
      if (x.props?.eventosPorDia) { achado = x.props; return; }
      if (x.props) Object.values(x.props).forEach((v) => { if (v && typeof v === "object") andar(v); });
    };
    andar(el);
    expect(achado, "a Agenda não entregou os cartões").not.toBeNull();
    return { cartoes: (achado.eventosPorDia[noDia] ?? []) as any[], total: achado.totalMes as number };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appOsSimultaneas: "LIVRE", appRastrearLocalizacao: true } });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João", email: "uT@x.com", senha: "x", role: "TECNICO" }, { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@x.com", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "uT@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  }, 180_000);
  beforeEach(async () => { await prisma.ordemServico.deleteMany({}); });
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it.each(VIRADAS)("virada %s: 'Cheguei' às 23:58 pelo app; às 00:02 a visita segue no app, no painel e na Agenda; concluída, sai do escritório e fica no app até o fim do dia", async (_nome, vespera, hoje) => {
    vi.setSystemTime(br(vespera, "23:58"));
    const id = await visita(vespera);
    comoTecnico();
    const { POST } = await import("@/app/api/tecnico/sync/route");
    const r = await (await POST(new NextRequest("http://localhost/api/tecnico/sync", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agora: new Date().toISOString(), operacoes: [{ id: randomUUID(), tipo: "avisoCliente", atividadeId: id, em: new Date().toISOString(), dados: { evento: "CHEGOU" } }] }),
    }))).json();
    expect(r.resultados[0].ok).toBe(true);
    vi.setSystemTime(br(hoje, "00:02"));
    expect(chaveDiaBR(new Date())).toBe(hoje);
    expect(await noApp()).toEqual([id]);
    expect(await noPainel(hoje)).toEqual([id]);
    const { dadosEquipe } = await import("@/lib/dashboard/visao-geral-server");
    expect((await dadosEquipe("e1")).linhas).toMatchObject([{ nome: "João", total: 1, atual: { emAndamento: true, hora: vespera.split("-").reverse().slice(0, 2).join("/") } }]);
    for (const view of ["semanal", "mensal"] as const) {
      const { cartoes, total } = await naAgenda(hoje, view);
      expect(cartoes.map((c) => c.atividadeId)).toEqual([id]);
      // a hora de ontem não vira hora de hoje: o cartão diz desde quando
      expect(cartoes[0]).toMatchObject({ hora: null, desde: vespera.split("-").reverse().slice(0, 2).join("/") });
      expect(total).toBe(1);
    }
    // no dia dela, continua como estava
    expect(await noPainel(vespera)).toEqual([id]);

    await prisma.atividadeOs.update({ where: { id }, data: { status: "CONCLUIDA", concluidaEm: new Date() } });
    // 24/12: no app ela fica o resto do dia, entre as concluídas (sumia assim que o técnico concluía); no escritório, sai
    expect((await meuDia()).anteriores.map((c: any) => [c.atividadeId, c.status])).toEqual([[id, "CONCLUIDA"]]);
    expect(await noPainel(hoje)).toEqual([]);
    expect((await naAgenda(hoje, "semanal")).cartoes).toEqual([]);
    vi.setSystemTime(new Date(br(hoje, "00:02").getTime() + 86_400_000));
    expect(await noApp()).toEqual([]);
  });

  it.each(VIRADAS)("virada %s: chegada registrada sem início também segue, e a OS abre sem outro 'Cheguei'", async (_nome, vespera, hoje) => {
    const id = await visita(vespera);
    await chegada(id, vespera);
    vi.setSystemTime(br(hoje, "00:02"));
    const d = await meuDia();
    expect(d.anteriores.map((c: any) => c.atividadeId)).toEqual([id]);
    expect(d.anteriores[0].avisos.CHEGOU.em).toBe(br(vespera, "23:58").toISOString());
    const { situacaoDoCartao } = await import("@/lib/tecnico/chegada");
    expect(situacaoDoCartao(d.anteriores[0], [])).toMatchObject({ estado: "chegou", entra: true });
    expect(await noPainel(hoje)).toEqual([id]);
    expect((await naAgenda(hoje, "semanal")).cartoes.map((c) => c.atividadeId)).toEqual([id]);
    const { posicoesDoMapa } = await import("@/lib/tecnico/posicao-server");
    expect((await posicoesDoMapa("e1", new Date(), true)).tecnicos.find((t) => t.id === "t1")?.os).toMatchObject({ atividadeId: id, situacao: "NO_LOCAL" });
  });

  it.each(VIRADAS)("virada %s: pausada fica no app (para retomar) e sai do dia do escritório; retomada, volta", async (_nome, vespera, hoje) => {
    const id = await visita(vespera, { status: "EM_ANDAMENTO", iniciadaEm: br(vespera, "23:50") });
    const p = await pausa(id, vespera);
    vi.setSystemTime(br(hoje, "00:02"));
    const d = await meuDia();
    expect(d.anteriores.map((c: any) => [c.atividadeId, c.pausa?.motivo])).toEqual([[id, "Falta de peça"]]);
    expect(await noPainel(hoje)).toEqual([]);
    expect((await naAgenda(hoje, "semanal")).cartoes).toEqual([]);
    await prisma.atividadePausa.update({ where: { id: p.id }, data: { fim: new Date() } });
    expect(await noPainel(hoje)).toEqual([id]);
    expect((await naAgenda(hoje, "semanal")).cartoes.map((c) => c.atividadeId)).toEqual([id]);
  });

  it("o que não está em curso não vem junto: não atendida, a caminho, concluída, cancelada, não concluída e reagendada depois da chegada", async () => {
    const [vespera, hoje] = ["2026-12-31", "2027-01-01"];
    await visita(vespera);
    await chegada(await visita(vespera), vespera, "A_CAMINHO");
    await chegada(await visita(vespera, { status: "CONCLUIDA", concluidaEm: br(vespera, "23:59") }), vespera);
    await chegada(await visita(vespera, { status: "CANCELADA" }), vespera);
    const nao = await visita(vespera, { dataAgendada: null });
    await chegada(nao, vespera);
    await pausa(nao, vespera, { fim: br(vespera, "23:59"), naoConcluida: true });
    // chegou no dia 29, o escritório reagendou para 31 e ninguém foi
    await chegada(await visita(vespera), "2026-12-29");
    // chegou hoje cedo demais? a agendada para amanhã não é de hoje
    await visita("2027-01-02");
    vi.setSystemTime(br(hoje, "00:02"));
    expect(await noApp()).toEqual([]);
    expect(await noPainel(hoje)).toEqual([]);
    expect((await naAgenda(hoje, "semanal")).cartoes).toEqual([]);
  });

  it("só o dia de hoje recebe a visita em curso: ontem e amanhã ficam com o que é deles", async () => {
    const id = await visita("2026-12-29", { status: "EM_ANDAMENTO", iniciadaEm: br("2026-12-29", "23:10") });
    vi.setSystemTime(br("2026-12-31", "00:02"));
    expect(await noPainel("2026-12-31")).toEqual([id]);
    expect(await noPainel("2026-12-30")).toEqual([]);
    expect(await noPainel("2027-01-01")).toEqual([]);
    // na mesma semana a visita aparece no dia dela e em hoje, e o total conta uma vez
    const { total } = await naAgenda("2026-12-31", "semanal");
    expect(total).toBe(1);
  });

  /** Onde a visita e a OS aparecem como atrasadas, tela por tela */
  async function atrasos(hoje: string, vespera: string) {
    const agora = new Date();
    const { dadosAtencao } = await import("@/lib/dashboard/visao-geral-server");
    const { dadosOperacional } = await import("@/lib/dashboard/dados");
    const { contarAlertasPrazos } = await import("@/lib/prazo-server");
    const { carregarAtividades } = await import("@/lib/atividades/lista-server");
    const { carregarListaOs } = await import("@/lib/os/lista-server");
    const { relatorioCumprimento } = await import("@/lib/prazos/cumprimento-server");
    const { GET } = await import("@/app/api/ordens/export/route");
    comoGestor();
    const at = await dadosAtencao("e1", quem, agora);
    const lista: any = await carregarListaOs("e1", { prazo: "atrasadas", periodo: "todos" }, agora, quem);
    const todas: any = await carregarListaOs("e1", { periodo: "todos" }, agora, quem);
    const csv = await (await GET(new NextRequest("http://localhost/api/ordens/export?periodo=todos"))).text();
    return {
      painel: at.atrasadas, maiorAtraso: at.maiorAtraso,
      operacional: (await dadosOperacional("e1", agora)).atrasadas,
      sino: (await contarAlertasPrazos("e1")).atendimentosAtraso,
      atividades: (await carregarAtividades("e1", { atrasadas: "1" }, agora, quem)).total,
      listaDeOs: lista.total,
      seloDaLista: todas.linhas.filter((l: any) => l.prazoSituacao === "ATRASADO").length,
      planilha: (csv.match(/Atrasada \d+ dia/g) ?? []).length,
      relatorio: (await relatorioCumprimento("e1", {}, agora)).linhas.filter((l) => l.execucao === "DESCUMPRIDO").length,
      agenda: (await naAgenda(hoje, "mensal", vespera)).cartoes.filter((c) => c.atrasada).length,
    };
  }
  const EM_TODAS = (n: number) => ({
    painel: n, maiorAtraso: n, operacional: n, sino: n, atividades: n, listaDeOs: n, seloDaLista: n, planilha: n, relatorio: n, agenda: n,
  });
  /** A OS prevista para o dia da visita, como o sistema grava ao agendar */
  const prevista = (id: string, dia: string, dados: Record<string, unknown> = {}) =>
    prisma.ordemServico.update({ where: { id: id.replace("at", "os") }, data: { previsaoConclusao: br(dia, "23:00"), ...dados } });

  it.each([VIRADAS[0], VIRADAS[3]])("virada %s: a visita em andamento, pausada ou com chegada não conta como atrasada em tela nenhuma; a que não começou, sim", async (_nome, vespera, hoje) => {
    const andamento = await visita(vespera, { status: "EM_ANDAMENTO", iniciadaEm: br(vespera, "23:50") });
    const pausada = await visita(vespera, { status: "EM_ANDAMENTO", iniciadaEm: br(vespera, "23:50") });
    await pausa(pausada, vespera);
    const chegou = await visita(vespera);
    await chegada(chegou, vespera);
    for (const id of [andamento, pausada, chegou]) await prevista(id, vespera);
    vi.setSystemTime(br(hoje, "00:02"));
    expect(await atrasos(hoje, vespera)).toEqual(EM_TODAS(0));

    await prevista(await visita(vespera), vespera); // ninguém foi
    await chegada(`at${n}`, vespera, "A_CAMINHO"); // saiu e não chegou: não começou
    expect(await atrasos(hoje, vespera)).toEqual(EM_TODAS(1));
  });

  it("o prazo próprio da OS é compromisso: vencido, atrasa mesmo com a visita em andamento", async () => {
    const id = await visita("2026-12-30", { status: "EM_ANDAMENTO", iniciadaEm: br("2026-12-30", "23:50") });
    await prevista(id, "2026-12-30", { prazoExecucao: diaCivilDeChave("2026-12-30") });
    vi.setSystemTime(br("2026-12-31", "00:02"));
    expect(await atrasos("2026-12-31", "2026-12-30")).toMatchObject({ painel: 0, atividades: 0, operacional: 1, sino: 1, listaDeOs: 1, seloDaLista: 1, relatorio: 1 });
  });

  it("chegada antiga sem início volta a contar; a não concluída com prazo vencido também", async () => {
    const antiga = await visita("2026-12-28");
    await chegada(antiga, "2026-12-28");
    await prevista(antiga, "2026-12-28");
    const nao = await visita("2026-12-30", { dataAgendada: null, prazo: diaCivilDeChave("2026-12-30") });
    await chegada(nao, "2026-12-30");
    vi.setSystemTime(br("2026-12-31", "00:02"));
    expect(await atrasos("2026-12-31", "2026-12-30")).toMatchObject({ painel: 2, atividades: 2, sino: 1, listaDeOs: 1 });
  });
});
