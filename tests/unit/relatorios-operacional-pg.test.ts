/**
 * RELATÓRIOS DO OPERACIONAL (PostgreSQL real; o schema é descartável). Dados fictícios. O que se prova:
 *  - o cartão de cada situação é o que a regra da Linha do tempo diz, atividade por atividade;
 *  - TODO número da tela é o total da lista que ele abre (cartões, pontos dos gráficos, tipos, notas, tabela), sem filtro
 *    e com cada filtro ligado;
 *  - o tempo desconta a pausa, não conta o deslocamento nem dobra OS simultâneas, e é o mesmo do Desempenho;
 *  - o técnico vê só o que é dele; "Ver só os próprios" vale; a outra empresa não aparece;
 *  - o Exportar pede as duas permissões e leva a mesma lista.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorios-operacional-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS } from "@/lib/permissoes";
import { CARTOES_ATIVIDADES, lerLista, type RecorteLista } from "@/lib/relatorios-operacional/abas";
import { CARTAO_DA_SITUACAO, situacaoNoRelatorio } from "@/lib/relatorios-operacional/atividades";
import { contextoRelatorio, type UsuarioRelatorio } from "@/lib/relatorios-operacional/contexto";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorios_op_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** Quarta-feira, 10 h em Brasília. Os últimos 7 dias: de 17 a 23/12 */
const AGORA = new Date("2026-12-23T13:00:00Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const usuario = (extra: Partial<UsuarioRelatorio> = {}): UsuarioRelatorio => ({ id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, ...extra });
const r = (lista: RecorteLista["lista"], extra: Partial<RecorteLista> = {}): RecorteLista => ({ lista, em: null, nota: null, colab: null, tipo: null, ...extra });
const dia = (d: string, hora = "12:00") => new Date(`2026-12-${d}T${hora}:00-03:00`);

describe.skipIf(!URL_PG)("Relatórios do Operacional (PostgreSQL real)", () => {
  let prisma: any;
  let s: typeof import("@/lib/relatorios-operacional/servidor");
  const ctx = (sp: Record<string, string> = {}, u = usuario()) => contextoRelatorio(u, sp, AGORA);
  const total = async (c: ReturnType<typeof ctx>, x: RecorteLista) => {
    const pagina = await s.listaDoNumero(c, x, { pagina: 1, porPagina: 2 });
    const inteira = await s.listaDoNumero(c, x, null);
    // A paginada e a exportada dizem o mesmo total, e a exportada tem todas as linhas, sem repetir
    expect(inteira.total).toBe(pagina.total);
    expect(new Set(inteira.linhas.map((l: any) => l.id ?? l.osId)).size).toBe(inteira.total);
    return inteira.total;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    s = await import("@/lib/relatorios-operacional/servidor");
    await import("@/app/api/relatorios/operacional/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: ["uA", "uV", "uT"].map((id) => ({ id, empresaId: "e1", nome: id, email: `${id}@ficticio.test`, senha: "x" })) });
    await prisma.tecnico.createMany({ data: [
      ...[["tC", "Carlos"], ["tJ", "João"], ["tM", "Marta"]].map(([id, nome], i) => ({ id, empresaId: "e1", nome: `${nome} Fictício`, cpf: String(i), telefone: "1" })),
      { id: "tZ", empresaId: "e2", nome: "Zeca Outra", cpf: "9", telefone: "1" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "2" }, { id: "cZ", empresaId: "e2", nome: "Loja Outra", cpfCnpj: "3" },
    ] });
    await prisma.tipoOs.createMany({ data: [
      { id: "prev", empresaId: "e1", nome: "Preventiva" }, { id: "corr", empresaId: "e1", nome: "Corretiva" }, { id: "prevZ", empresaId: "e2", nome: "Preventiva" },
    ] });
    let n = 0;
    const os = (id: string, clienteId = "c1", extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${String(++n).padStart(4, "0")}`, clienteId, criadoPorId: "uA", descricao: "Serviço fictício", ...extra } });
    const at = (id: string, ordemServicoId: string, extra: Record<string, unknown> = {}) => prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId, titulo: `Visita ${id}`, tipoOsId: "prev", tecnicoId: "tC", dataAgendada: dia("20"), ...extra } });
    const concluida = (d: string, de: string, ate: string) => ({ status: "CONCLUIDA", dataAgendada: dia(d, de), iniciadaEm: dia(d, de), concluidaEm: dia(d, ate) });
    const equipe = (...ids: string[]) => ({ tecnicosEquipe: { create: ids.map((tecnicoId) => ({ tecnicoId })) } });
    const pausa = (id: string, inicio: Date, fim: Date | null, impedimento: boolean) => ({ pausas: { create: [{ id, clientId: id, empresaId: "e1", motivo: "Motivo fictício", impedimento, inicio, fim }] } });
    const aviso = (evento: string, em: Date) => ({ empresaId: "e1", evento, dia: new Date(`${new Date(em.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`), registradoEm: em, usuarioId: "uT" });

    for (const [id, c] of [["o1", "c1"], ["o2", "c2"], ["o3", "c1"], ["o4", "c1"], ["o5", "c2"], ["o6", "c1"]] as const) await os(id, c);
    await os("oV", "c2", { vendedorId: "uV" });
    await os("oX", "c1", { status: "CANCELADA" });
    await os("oS", "c1", { origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO" });
    await prisma.ordemServico.create({ data: { id: "oZ", empresaId: "e2", numero: "OS-0001", clienteId: "cZ", criadoPorId: "uA", descricao: "x" } });

    // Pendentes: sem quem execute (uma de outubro: todo o período). Só com a equipe não é pendente.
    await at("pend1", "o1", { tecnicoId: null });
    await at("pend2", "o1", { tecnicoId: null, dataAgendada: new Date("2026-10-01T15:00:00Z") });
    await at("soEquipe", "o1", { tecnicoId: null, ...equipe("tJ") });
    // Agendadas: dentro, na borda (0h de 17 em Brasília), fora do período; a de "A caminho" de ontem continua agendada
    await at("ag1", "o2"); await at("agBorda", "o2", { dataAgendada: dia("17", "00:00") });
    await at("agFora", "o2", { dataAgendada: new Date("2026-12-17T02:59:00Z") });
    await at("agOntem", "o2", { avisosCliente: { create: [aviso("A_CAMINHO", dia("22", "09:00"))] } });
    // Em deslocamento hoje; quem já tocou em Cheguei não está mais a caminho
    await at("desl", "o3", { dataAgendada: dia("23", "10:00"), avisosCliente: { create: [aviso("A_CAMINHO", dia("23", "09:30"))] } });
    await at("chegou", "o3", { dataAgendada: dia("23", "10:00"), avisosCliente: { create: [aviso("A_CAMINHO", dia("23", "09:00")), aviso("CHEGOU", dia("23", "09:40"))] } });
    // Em andamento: agendada em novembro e iniciada no período; pausada (almoço); impedida (com as duas pausas abertas)
    await at("and1", "o3", { status: "EM_ANDAMENTO", dataAgendada: new Date("2026-11-20T15:00:00Z"), iniciadaEm: dia("23", "08:00") });
    await at("andPausaFechada", "o3", { status: "EM_ANDAMENTO", iniciadaEm: dia("23", "08:00"), ...pausa("p0", dia("23", "08:30"), dia("23", "08:40"), true) });
    await at("pausada", "o3", { status: "EM_ANDAMENTO", iniciadaEm: dia("23", "08:00"), ...pausa("p1", dia("23", "09:00"), null, false) });
    await at("impedida", "o3", { status: "EM_ANDAMENTO", iniciadaEm: dia("22", "08:00"), ...pausa("p2", dia("22", "09:00"), null, true) });
    // Concluídas: 3 h com 1 h de pausa; duas ao mesmo tempo; a equipe com um ausente; sem tipo; fora do período; às 23 h
    await at("c1", "o4", { ...concluida("18", "08:00", "11:00"), avisosCliente: { create: [aviso("A_CAMINHO", dia("18", "07:00"))] }, ...pausa("p3", dia("18", "09:00"), dia("18", "10:00"), false) });
    await at("sim1", "o4", concluida("19", "08:00", "10:00"));
    await at("sim2", "o5", { ...concluida("19", "08:00", "10:00"), tipoOsId: "corr" });
    await at("equipe", "o5", { ...concluida("21", "08:00", "12:00"), ...equipe("tJ", "tM"), presentesEm: dia("21", "08:00"), presentes: { create: [{ tecnicoId: "tC" }, { tecnicoId: "tJ" }] } });
    await at("semTipo", "o6", { ...concluida("21", "13:00", "14:00"), tipoOsId: null, tecnicoId: "tM" });
    await at("tarde", "oV", { ...concluida("20", "22:00", "23:30"), tecnicoId: "tJ" });
    await at("antiga", "o6", { status: "CONCLUIDA", dataAgendada: dia("01"), iniciadaEm: dia("01", "08:00"), concluidaEm: dia("01", "09:00") });
    // Canceladas: a atividade e as de OS cancelada (mesmo a concluída)
    await at("canc", "o6", { status: "CANCELADA" });
    await at("osCanc", "oX"); await at("osCancConcluida", "oX", concluida("20", "08:00", "09:00"));
    // Fora de tudo: a solicitação ainda pendente e a outra empresa
    await at("solic", "oS", { tecnicoId: null });
    await prisma.atividadeOs.create({ data: { id: "z1", empresaId: "e2", ordemServicoId: "oZ", titulo: "x", tipoOsId: "prevZ", tecnicoId: "tZ", ...concluida("20", "08:00", "09:00") } });

    const aceite = (ordemServicoId: string, avaliacao: number | null, em: Date, extra: Record<string, unknown> = {}) => prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId, token: `tk-${ordemServicoId}`, situacao: "CONFIRMADO", avaliacao, confirmadoEm: em, ...extra } });
    await aceite("o4", 5, dia("19", "15:00"), { avaliacaoComentario: "Atendimento rápido." });
    await aceite("o5", 2, dia("21", "15:00"));
    await aceite("oV", 4, dia("21", "23:50"));
    await aceite("o6", 1, dia("02")); // fora do período
    await aceite("o1", null, dia("20")); // confirmou sem avaliar
    await prisma.osAceite.create({ data: { empresaId: "e2", ordemServicoId: "oZ", token: "tk-z", situacao: "CONFIRMADO", avaliacao: 1, confirmadoEm: dia("20") } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("abre nos últimos 7 dias, e cada cartão conta o que deve", async () => {
    const c = ctx();
    expect(c.filtros.periodo.rotulo).toBe("17/12/2026 a 23/12/2026");
    const p = await s.painelAtividades(c);
    expect(p.cartoes).toEqual({ pendentes: 2, agendadas: 5, deslocamento: 1, andamento: 2, pausadas: 1, impedidas: 1, concluidas: 6, canceladas: 3 });
    const ids = async (lista: RecorteLista["lista"]) => (await s.listaDoNumero(c, r(lista), null)).linhas.map((l: any) => l.id).sort();
    expect(await ids("pendentes")).toEqual(["pend1", "pend2"]);
    expect(await ids("agendadas")).toEqual(["ag1", "agBorda", "agOntem", "chegou", "soEquipe"]);
    expect(await ids("deslocamento")).toEqual(["desl"]);
    expect(await ids("andamento")).toEqual(["and1", "andPausaFechada"]);
    expect(await ids("pausadas")).toEqual(["pausada"]);
    expect(await ids("impedidas")).toEqual(["impedida"]);
    expect(await ids("concluidas")).toEqual(["c1", "equipe", "semTipo", "sim1", "sim2", "tarde"]);
    expect(await ids("canceladas")).toEqual(["canc", "osCanc", "osCancConcluida"]);
  });

  it("cada atividade está em um cartão só, o da regra da Linha do tempo (todo o período)", async () => {
    const c = ctx({ periodo: "todos" });
    const todas = await prisma.atividadeOs.findMany({
      where: { empresaId: "e1", ordemServicoId: { not: "oS" } },
      select: { id: true, status: true, tecnicoId: true, tecnicosEquipe: true, avisosCliente: true, pausas: { where: { fim: null } }, ordemServico: { select: { status: true } } },
    });
    const esperado = Object.fromEntries(todas.map((a: any) => [a.id, CARTAO_DA_SITUACAO[situacaoNoRelatorio({
      status: a.status, temExecutor: !!a.tecnicoId || a.tecnicosEquipe.length > 0, avisosCliente: a.avisosCliente, pausasAbertas: a.pausas, osCancelada: a.ordemServico.status === "CANCELADA",
    }, AGORA)]]));
    const achado: Record<string, string> = {};
    for (const cartao of CARTOES_ATIVIDADES) {
      for (const l of (await s.listaDoNumero(c, r(cartao), null)).linhas as any[]) { expect(achado[l.id], l.id).toBeUndefined(); achado[l.id] = cartao; expect(CARTAO_DA_SITUACAO[l.situacao as keyof typeof CARTAO_DA_SITUACAO], l.id).toBe(cartao); }
    }
    expect(achado).toEqual(esperado);
  });

  const FILTROS: Record<string, string>[] = [
    {}, { periodo: "todos" }, { periodo: "12m" }, { clienteId: "c1" }, { tecnicoId: "tC" }, { tecnicoId: "tM" }, { tipoOsId: "prev" }, { tipoOsId: "sem" }, { tecnicoId: "tC,tJ" }, { tipoOsId: "prev,sem", tecnicoId: "tJ,tM", periodo: "todos" },
    { clienteId: "c2", tecnicoId: "tJ" }, { clienteId: "c2", tecnicoId: "tC", tipoOsId: "corr", periodo: "todos" }, { de: "2026-12-19", ate: "2026-12-20" },
  ];
  it.each(FILTROS)("todo número é o total da lista que ele abre: %j", async (f) => {
    const c = ctx(f);
    const p = await s.painelAtividades(c);
    for (const cartao of CARTOES_ATIVIDADES) expect(await total(c, r(cartao)), cartao).toBe(p.cartoes[cartao]);
    // A distribuição: cada tipo e o total, que é a soma dos cartões do período
    for (const t of p.porTipo) expect(await total(c, r("periodo", { tipo: t.id })), t.nome).toBe(t.quantas);
    const soma = p.porTipo.reduce((x, t) => x + t.quantas, 0);
    expect(await total(c, r("periodo"))).toBe(soma);
    expect(soma).toBe(CARTOES_ATIVIDADES.reduce((x, k) => x + (k === "pendentes" ? 0 : p.cartoes[k]), 0));
    // Cada ponto do gráfico, e a soma deles
    for (const ponto of p.concluidas.pontos) if (ponto.valor) expect(await total(c, r("concluidas", { em: ponto.chave })), ponto.chave).toBe(ponto.valor);
    expect(p.concluidas.pontos.reduce((x, q) => x + (q.valor ?? 0), 0)).toBe(p.cartoes.concluidas);
    for (const ponto of p.media.pontos) if (ponto.valor !== null) expect((await s.listaDoNumero(c, r("avaliacoes", { em: ponto.chave }), null) as any).media, ponto.chave).toBe(ponto.valor);

    const a = await s.painelAvaliacoes(c);
    expect([a.total, a.media]).toEqual([p.avaliacoes, p.mediaGeral]);
    expect(await total(c, r("avaliacoes"))).toBe(a.total);
    for (const n of [1, 2, 3, 4, 5]) expect(await total(c, r("avaliacoes", { nota: n })), `nota ${n}`).toBe(a.porNota[n]);

    const col = await s.painelColaboradores(c);
    for (const l of col.linhas) {
      const lista = await s.listaDoNumero(c, r("concluidas", { colab: l.id }), null) as any;
      expect(lista.total, l.nome).toBe(l.atividades);
      expect(lista.horas).toBeCloseTo(l.horas, 6);
      expect(lista.linhas.reduce((x: number, y: any) => x + y.horas, 0)).toBeCloseTo(l.horas, 6);
      const ordens = await s.listaDoNumero(c, r("os-atendidas", { colab: l.id }), null) as any;
      expect(ordens.total, l.nome).toBe(l.ordens);
      expect(ordens.linhas.map((x: any) => x.id).sort()).toEqual([...new Set(lista.linhas.map((x: any) => x.osId))].sort());
      const notas = await s.listaDoNumero(c, r("avaliacoes", { colab: l.id }), null) as any;
      expect([notas.total, notas.media], l.nome).toEqual([l.avaliacoes, l.media]);
    }
    if (f.tecnicoId) expect(col.linhas.every((l) => f.tecnicoId.split(",").includes(l.id))).toBe(true);
  }, 60_000);

  it("mais de um colaborador ou tipo no filtro: a lista é a união do que cada um traz, sem repetir", async () => {
    const ids = async (f: Record<string, string>) => ((await s.listaDoNumero(ctx({ periodo: "todos", ...f }), r("periodo"), null)) as any).linhas.map((l: any) => l.id).sort();
    for (const [k, a, b] of [["tecnicoId", "tC", "tJ"], ["tipoOsId", "prev", "sem"]]) {
      const [x, y, juntos] = [await ids({ [k]: a }), await ids({ [k]: b }), await ids({ [k]: `${a},${b}` })];
      expect(x.length && y.length).toBeTruthy();
      expect(juntos).toEqual([...new Set([...x, ...y])].sort());
    }
    // Id repetido, vazio ou de outra empresa não muda a conta nem abre dado alheio
    expect(await ids({ tecnicoId: "tC,,tC,tZ" })).toEqual(await ids({ tecnicoId: "tC" }));
    expect(await ids({ tecnicoId: "tZ" })).toEqual([]);
  });

  it("o gráfico mostra os 7 dias, com os zerados, no dia de Brasília (23h30 é do dia 20)", async () => {
    const p = await s.painelAtividades(ctx());
    expect(p.concluidas.pontos.map((x) => [x.chave.slice(8), x.valor])).toEqual([["17", 0], ["18", 1], ["19", 2], ["20", 1], ["21", 2], ["22", 0], ["23", 0]]);
    expect(p.media.pontos.map((x) => x.valor)).toEqual([null, null, 5, null, 3, null, null]);
    expect(p.mediaGeral).toBe(3.67);
  });

  it("o tempo desconta a pausa, começa depois do deslocamento, não dobra OS simultâneas e só conta quem estava", async () => {
    const p = await s.painelColaboradores(ctx());
    const de = (id: string) => p.linhas.find((l) => l.id === id)!;
    // Carlos: 2 h (3 h menos 1 h de pausa, sem a hora do deslocamento) + 2 h (duas OS ao mesmo tempo) + 4 h
    expect(de("tC")).toMatchObject({ atividades: 4, horas: 8, avaliacoes: 2, media: 3.5 });
    expect(de("tJ")).toMatchObject({ atividades: 2, horas: 5.5 });
    // Marta estava escolhida na equipe, mas não foi: só a dela
    expect(de("tM")).toMatchObject({ atividades: 1, horas: 1 });
    expect([p.melhorAvaliado?.id, p.maisAtividades?.id, p.maisTempo?.id]).toEqual(["tC", "tC", "tC"]);
  });

  it("as horas, as atividades e as notas do mês são as do Desempenho", async () => {
    const [{ medirMes }, { horasDoColaborador }] = await Promise.all([import("@/lib/desempenho/medicao-server"), import("@/lib/desempenho/regras")]);
    const mes = await medirMes("e1", "2026-12");
    const p = await s.painelColaboradores(ctx({ mes: "2026-12" }));
    expect(p.linhas.map((l) => l.id).sort()).toEqual(["tC", "tJ", "tM"]);
    for (const l of p.linhas) {
      expect(Math.round(l.horas * 100) / 100, l.nome).toBe(horasDoColaborador(l.id, mes.atividades));
      expect(l.atividades, l.nome).toBe(mes.atividades.filter((a) => a.executores.includes(l.id)).length);
      expect({ media: l.media, avaliacoes: l.avaliacoes }, l.nome).toEqual(mes.avaliacoes.get(l.id) ?? { media: null, avaliacoes: 0 });
    }
  });

  it("as horas em partes (período longo) são as da conta inteira, também com OS simultâneas em partes diferentes", async () => {
    const { horasSemDobra } = await import("@/lib/projetos/horas-simultaneas-server");
    const { SELECT_QUEM_CONTA } = await import("@/lib/equipes/presentes");
    const alvos = await prisma.atividadeOs.findMany({ where: { empresaId: "e1", status: "CONCLUIDA" }, select: { id: true, iniciadaEm: true, concluidaEm: true, ...SELECT_QUEM_CONTA, pausas: { select: { inicio: true, fim: true } } } });
    const ordem = (m: Map<string, number>) => [...m].sort(([a], [b]) => a.localeCompare(b));
    const inteira = ordem(await horasSemDobra(prisma, "e1", alvos));
    expect(inteira.length).toBeGreaterThan(8);
    for (const lote of [1, 2, 3]) expect(ordem(await horasSemDobra(prisma, "e1", alvos, lote)), String(lote)).toEqual(inteira);
  });

  it("o tempo da linha de uma concluída é o da ficha da OS", async () => {
    const { duracaoRealMs } = await import("@/lib/os/ficha/geral-field");
    const l = (await s.listaDoNumero(ctx(), r("concluidas"), null)).linhas.find((x: any) => x.id === "c1") as any;
    const a = await prisma.atividadeOs.findUnique({ where: { id: "c1" }, include: { pausas: true } });
    expect(l.horas * 3_600_000).toBe(duracaoRealMs(a, AGORA));
    expect(l.horas).toBe(2);
  });

  it("o técnico vê só o que é dele, mesmo pedindo outro colaborador no endereço", async () => {
    const tecnicos = [
      usuario({ id: "uT", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tJ" }),
      // O perfil de técnico com Relatórios › Visualizar, num login que não é do papel TECNICO
      usuario({ id: "uT", role: "OPERADOR", permissoes: { ...PRESETS.TECNICO, relatorios: { visualizar: true, exportar: true } }, tecnicoId: "tJ" }),
    ];
    for (const u of tecnicos) {
      const c = ctx({ tecnicoId: "tC", periodo: "todos" }, u);
      expect(c.soTecnicoId).toBe("tJ");
      const p = await s.painelAtividades(c);
      expect(p.cartoes).toEqual({ pendentes: 0, agendadas: 1, deslocamento: 0, andamento: 0, pausadas: 0, impedidas: 0, concluidas: 2, canceladas: 0 });
      expect((await s.painelColaboradores(c)).linhas.map((l) => l.id)).toEqual(["tJ"]);
      expect(await total(c, r("concluidas", { colab: "tC" }))).toBe(1); // a que os dois fizeram juntos, e só ela
      expect((await s.painelAvaliacoes(c)).total).toBe(2);
      const { opcoesDoRelatorio } = await import("@/lib/relatorios-operacional/opcoes-server");
      const o = await opcoesDoRelatorio(c);
      expect(o.colaboradores).toEqual([]);
      expect(o.clientes.map((x) => x.value).sort()).toEqual(["c1", "c2"]);
    }
    const semVinculo = ctx({ periodo: "todos" }, usuario({ role: "TECNICO", permissoes: PRESETS.TECNICO }));
    expect(Object.values((await s.painelAtividades(semVinculo)).cartoes).every((n) => n === 0)).toBe(true);
    // Quem não é técnico continua vendo a empresa, mesmo com ficha de colaborador
    expect(ctx({}, usuario({ role: "OPERADOR", permissoes: PRESETS.SUPERVISOR, tecnicoId: "tJ" })).soTecnicoId).toBeNull();
    expect(ctx({}, usuario({ role: "OPERADOR", permissoes: PRESETS.FINANCEIRO, tecnicoId: "tJ" })).soTecnicoId).toBeNull();
  });

  it("'Ver só os próprios' limita as OS; a outra empresa não entra em nada", async () => {
    const vendedor = usuario({ id: "uV", role: "OPERADOR", permissoes: { ...montarPermissoes({ ordens: ["visualizar"], relatorios: ["visualizar"] }), ordens: { visualizar: true, verSoProprios: true } } });
    const p = await s.painelAtividades(ctx({ periodo: "todos" }, vendedor));
    expect([p.cartoes.concluidas, p.cartoes.agendadas, p.avaliacoes]).toEqual([1, 0, 1]);
    const outra = ctx({ periodo: "todos" }, usuario({ empresaId: "e2" }));
    expect((await s.painelAtividades(outra)).cartoes.concluidas).toBe(1);
    expect((await s.painelColaboradores(outra)).linhas.map((l) => l.id)).toEqual(["tZ"]);
    // Id de outra empresa no endereço: nada
    const c = ctx({ periodo: "todos", clienteId: "cZ" });
    expect(Object.values((await s.painelAtividades(c)).cartoes).every((n) => n === 0)).toBe(true);
    expect(await total(ctx({ periodo: "todos" }), r("concluidas", { colab: "tZ" }))).toBe(0);
  });

  it("o Exportar pede Exportar e Visualizar, e leva a lista do número", async () => {
    const { GET } = await import("@/app/api/relatorios/operacional/route");
    const pedir = (q: string) => GET(new NextRequest(`http://localhost/api/relatorios/operacional?${q}`));
    const como = (permissoes: any) => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes } }; };
    sessao.atual = null;
    expect((await pedir("aba=atividades")).status).toBe(401);
    como(montarPermissoes({ relatorios: ["visualizar"] }));
    expect((await pedir("aba=atividades")).status).toBe(403);
    como(montarPermissoes({ relatorios: ["exportar"] }));
    expect((await pedir("aba=atividades")).status).toBe(403);
    como(montarPermissoes({ relatorios: ["visualizar", "exportar"] }));
    for (const aba of ["atividades", "avaliacoes", "colaboradores"]) {
      const pdf = await pedir(`aba=${aba}&formato=pdf&mes=2026-12`);
      expect([pdf.status, pdf.headers.get("content-type")], aba).toEqual([200, "application/pdf"]);
      expect((await pedir(`aba=${aba}&formato=xlsx&mes=2026-12`)).status, aba).toBe(200);
    }
    const csv = Buffer.from(await (await pedir("aba=atividades&lista=concluidas&em=2026-12-19&formato=csv&mes=2026-12")).arrayBuffer()).toString("utf8");
    expect(csv.trim().split(/\r?\n\r?\n/)[0].split(/\r?\n/)).toHaveLength(3); // o cabeçalho e as duas do dia 19; o período e os filtros vêm depois, no fim
    expect(csv).toContain("Visita sim1");
    expect(csv).toContain("Visita sim2");
  });

  it("o endereço com lista, nota ou dia inválidos não quebra", () => {
    expect(lerLista({ lista: "qualquer" })).toBeNull();
    expect(lerLista({ lista: "avaliacoes", nota: "9", em: "2026-13-40" })).toEqual(r("avaliacoes"));
    expect(lerLista({ lista: ["concluidas", "x"], em: "2026-12" })).toEqual(r("concluidas", { em: "2026-12" }));
  });
});
