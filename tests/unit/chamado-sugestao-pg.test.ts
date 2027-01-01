/**
 * CHAMADO QUE SE RESOLVE, com PostgreSQL real: quem e quando para a solicitação, sem gravar nada.
 *  - habilidade, férias, jornada, almoço, agenda do dia, deslocamento, fim de semana e feriado;
 *  - perto primeiro; na mesma faixa de deslocamento, quem já atende o cliente;
 *  - corretiva não usa a equipe do contrato; o tipo que usa, sim, com os dois da equipe livres;
 *  - o prazo do contrato vem antes da distância, e o que ninguém cumpre é dito;
 *  - D-75: urgente com a empresa fechada, quem está de plantão (a jornada fora do expediente) vem primeiro;
 *  - a rota: permissão, outra empresa, solicitação já tratada e o aceite com a opção devolvida.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/chamado-sugestao-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import type { PedidoDeSugestao } from "@/lib/despacho/sugestao-do-chamado-server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cham_sug_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn() }));
vi.setConfig({ testTimeout: 60_000 });

/** Terça-feira, 05/01/2027, 09:40 em Brasília */
const AGORA = new Date("2027-01-05T12:40:00Z");
const em = (hora: string, dia = "2027-01-05") => new Date(`${dia}T${hora}:00-03:00`);
const CLIENTE = { latitude: -16.68, longitude: -49.25 };
/** 0,01 grau de latitude: cerca de 1,1 km */
const aKm = (km: number) => ({ latitude: CLIENTE.latitude + km / 111.2, longitude: CLIENTE.longitude });

describe.skipIf(!URL_PG)("Sugestão pronta na solicitação (PostgreSQL real)", () => {
  let prisma: any;
  let sugerir: (x?: Partial<Omit<PedidoDeSugestao, "os">> & { os?: Partial<PedidoDeSugestao["os"]> }) => Promise<any>;
  let n = 0;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" }] });
    await prisma.tipoOs.createMany({ data: [{ id: "corr", empresaId: "e1", nome: "Corretiva" }, { id: "prev", empresaId: "e1", nome: "Preventiva", usarEquipeContrato: true }] });
    const jornada = { jornadaEntrada: "08:00", jornadaSaida: "17:00", jornadaDias: ["SEG", "TER", "QUA", "QUI", "SEX"], tipoEquipe: "CAMPO" };
    const tecnico = (id: string, nome: string, x: Record<string, unknown> = {}, tipos = ["corr", "prev"]) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "1", ...jornada, competencias: { connect: tipos.map((t) => ({ id: t })) }, ...x } });
    await tecnico("caio", "Caio"); await tecnico("davi", "Davi"); await tecnico("eli", "Eli");
    await tecnico("ferias", "Fabi", { statusColaborador: "FERIAS" }); await tecnico("sem", "Gil", {}, ["prev"]);
    await prisma.equipe.create({ data: { id: "eq", empresaId: "e1", nome: "Equipe Sul", liderId: "davi", membros: { connect: [{ id: "davi" }, { id: "eli" }] } } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" }, { id: "c2", empresaId: "e1", nome: "Escola", cpfCnpj: "2" }] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Matriz", ...CLIENTE }, { id: "p1", empresaId: "e1", clienteId: "c2", nome: "A 1 km", ...aKm(1.02) },
      { id: "p2", empresaId: "e1", clienteId: "c2", nome: "A 2 km", ...aKm(2) }, { id: "p20", empresaId: "e1", clienteId: "c2", nome: "A 20 km", ...aKm(20) },
    ] });
    await prisma.contrato.create({ data: { id: "ct", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_COMPLETA", status: "ATIVO", periodicidade: "MENSAL", valorMensal: 100, valorTotal: 1200, dataInicio: new Date("2026-01-01"), diaVencimento: 10, equipePreventivaId: "eq" } });
    await prisma.contratoPrazoAtendimento.create({ data: { empresaId: "e1", contratoId: "ct", prioridade: "URGENTE", comparecerHoras: 2, soHorarioComercial: false } });
    const { sugestaoDoChamado } = await import("@/lib/despacho/sugestao-do-chamado-server");
    sugerir = ({ os, ...x } = {}) => sugestaoDoChamado({ empresaId: "e1", tipoOs: { id: "corr", nome: "Corretiva" }, contratoId: null, verPosicao: false, agora: AGORA, os: { clienteId: "c1", unidadeId: "u1", prioridade: "NORMAL", origem: "PORTAL_CLIENTE", chamadoAbertoEm: em("09:00"), ...os }, ...x });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.ordemServico.deleteMany({}); await prisma.feriado.deleteMany({});
  });

  const visita = async (tecnicoId: string, unidadeId: string, quando: Date, duracaoMin: number, x: Record<string, unknown> = {}) => {
    const id = `v${++n}`;
    await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${n}`, clienteId: unidadeId === "u1" ? "c1" : "c2", unidadeId, criadoPorId: "uA", status: "AGENDADA", descricao: "Limpeza" } });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: id, titulo: "Visita", tecnicoId, dataAgendada: quando, duracaoMin, status: "AGENDADA", ...x } });
  };
  const concluida = (tecnicoId: string, unidadeId: string, quando: Date) => visita(tecnicoId, unidadeId, quando, 60, { status: "CONCLUIDA", concluidaEm: new Date(+quando + 3_600_000) });
  const resumo = (s: any) => s.opcoes.map((o: any) => `${o.executor.nome} ${o.dia.slice(8)} ${o.hora}`);

  it("livres agora: quem já atende o cliente vem primeiro; sem habilidade e de férias não entram; nada é gravado", async () => {
    await concluida("eli", "u1", em("09:00", "2026-12-10"));
    await concluida("davi", "u1", em("09:00", "2025-06-10")); // mais de um ano: não conta
    const antes = await prisma.atividadeOs.count();
    const s = await sugerir();
    // 09:40 mais a folga de 30 minutos entre locais
    expect(resumo(s)).toEqual(["Eli 05 10:15", "Caio 05 10:15", "Davi 05 10:15"]);
    expect(s.opcoes.map((o: any) => o.motivo)).toEqual(["Já atende o cliente, atende Corretiva, cabe na jornada", "Atende Corretiva, cabe na jornada", "Atende Corretiva, cabe na jornada"]);
    expect([s.prazo, s.opcoes[0].noPrazo]).toEqual([null, null]);
    expect(await prisma.atividadeOs.count()).toBe(antes);
  });

  it("perto primeiro; na mesma faixa de deslocamento, quem já atende o cliente", async () => {
    await visita("caio", "p20", em("08:00"), 60, { status: "CONCLUIDA", concluidaEm: em("09:00") });
    await visita("davi", "p1", em("08:00"), 60, { status: "CONCLUIDA", concluidaEm: em("09:00") });
    await visita("eli", "p2", em("08:00"), 60, { status: "CONCLUIDA", concluidaEm: em("09:00") });
    expect((await sugerir()).opcoes.map((o: any) => [o.executor.id, o.motivo.split(",").slice(0, 2).join(",")])).toEqual([["davi", "A 1,0 km"], ["eli", "A 2,0 km"], ["caio", "A 20,0 km"]].map(([id, km]) => [id, expect.stringContaining(km)]));
    await concluida("eli", "u1", em("09:00", "2026-12-10")); await concluida("caio", "u1", em("09:00", "2026-12-11"));
    const s = await sugerir();
    expect(s.opcoes.map((o: any) => o.executor.id)).toEqual(["eli", "davi", "caio"]);
    expect(s.opcoes[0].motivo).toBe("Já atende o cliente, a 2,0 km, atende Corretiva, cabe na jornada");
  });

  it("a hora respeita a agenda, o almoço, o deslocamento e a visita que passou do previsto", async () => {
    await visita("caio", "p2", em("10:00"), 90);
    await visita("davi", "p20", em("10:00"), 420); // até 17:00
    await visita("eli", "p1", em("08:00"), 60, { status: "EM_ANDAMENTO", iniciadaEm: em("08:00") }); // devia ter acabado às 09:00
    // Caio: livre às 11:30, mas uma hora não cabe antes do almoço. Eli: sai do local a 1 km. Davi: só amanhã
    expect(resumo(await sugerir({ os: { prioridade: "ALTA" } }))).toEqual(["Eli 05 10:15", "Caio 05 13:00", "Davi 06 08:00"]);
  });

  it("no fim do dia, na sexta e no feriado, passa para o próximo dia útil", async () => {
    expect(resumo(await sugerir({ agora: em("16:30") }))[0]).toBe("Caio 06 08:00");
    expect(resumo(await sugerir({ agora: em("16:30", "2027-01-08") }))[0]).toBe("Caio 11 08:00");
    expect(resumo(await sugerir({ agora: em("10:00", "2027-01-09") }))[0]).toBe("Caio 11 08:00"); // sábado
    await prisma.feriado.create({ data: { empresaId: "e1", data: new Date("2027-01-06"), nome: "Feriado municipal", ativo: true } });
    expect(resumo(await sugerir({ agora: em("16:30") }))[0]).toBe("Caio 07 08:00");
    expect(resumo(await sugerir({ agora: em("09:00", "2027-01-06") }))[0]).toBe("Caio 07 08:00");
  });

  it("corretiva não usa a equipe do contrato; o tipo que a usa, sim, quando os dois estão livres", async () => {
    const corretiva = await sugerir({ contratoId: "ct" });
    expect(corretiva.opcoes.map((o: any) => o.executor.tipo)).toEqual(["tecnico", "tecnico", "tecnico"]);
    await visita("eli", "p1", em("10:00"), 120);
    const s = await sugerir({ contratoId: "ct", tipoOs: { id: "prev", nome: "Preventiva" } });
    expect(s.opcoes[0]).toMatchObject({ executor: { tipo: "equipe", id: "eq" }, tecnicoIds: ["davi", "eli"], dia: "2027-01-05", hora: "13:00" });
    expect(s.opcoes[0].motivo).toMatch(/^Equipe do contrato, /);
  });

  it("o prazo do contrato vem antes da distância; quando ninguém cumpre, a sugestão diz", async () => {
    // Perto, mas só à tarde; longe, mas agora. Aberto às 09:00, com 2 horas para comparecer
    await visita("davi", "p1", em("08:00"), 240); await visita("eli", "p1", em("08:00"), 240);
    await visita("caio", "p20", em("08:00"), 60, { status: "CONCLUIDA", concluidaEm: em("09:00") });
    const urgente = { contratoId: "ct", os: { prioridade: "URGENTE" } };
    const s = await sugerir(urgente);
    expect(s.opcoes[0]).toMatchObject({ executor: { id: "caio" }, noPrazo: true });
    expect(s.opcoes[0].motivo).toMatch(/dentro do prazo do contrato$/);
    expect(s.opcoes[1].noPrazo).toBe(false);
    expect(s.prazo).toBe("05/01/2027 às 11:00");
    await visita("caio", "p20", em("10:00"), 240);
    const tarde = await sugerir(urgente);
    expect(tarde.opcoes[0].noPrazo).toBe(false);
    expect(tarde.opcoes[0].motivo).not.toContain("prazo");
  });

  describe("D-75: urgente com a empresa fechada", () => {
    const sabado = em("10:00", "2027-01-09"), urgente = { os: { prioridade: "URGENTE" } };
    const faixa = (dias: string[], entrada: string, saida: string) => ({ dias, entrada, saida, intervaloInicio: null, intervaloFim: null });
    const jornada = (id: string, ...jornadaFaixas: object[]) => prisma.tecnico.update({ where: { id }, data: { jornadaFaixas } });
    afterEach(async () => { await prisma.tecnico.updateMany({ data: { jornadaFaixas: [], jornadaEscala: null, statusColaborador: "ATIVO" } }); await prisma.tecnico.update({ where: { id: "ferias" }, data: { statusColaborador: "FERIAS" } }); });

    it("sem ninguém de plantão, fica como hoje; com plantão, ele vem primeiro, no sábado", async () => {
      const antes = await sugerir({ ...urgente, agora: sabado });
      expect(resumo(antes)).toEqual(["Caio 11 08:00", "Davi 11 08:00", "Eli 11 08:00"]);
      await jornada("eli", faixa(["SEG", "TER", "QUA", "QUI", "SEX"], "08:00", "17:00"), faixa(["SAB"], "08:00", "14:00"));
      const s = await sugerir({ ...urgente, agora: sabado });
      // 10:00 mais a folga de 30 minutos; cada pessoa aparece uma vez
      expect(resumo(s)).toEqual(["Eli 09 10:30", "Caio 11 08:00", "Davi 11 08:00"]);
      expect(s.opcoes.map((o: any) => o.motivo)).toEqual(["De plantão, atende Corretiva", "Atende Corretiva, cabe na jornada", "Atende Corretiva, cabe na jornada"]);
      // Não urgente, e com a empresa aberta: como hoje
      expect(resumo(await sugerir({ os: { prioridade: "ALTA" }, agora: sabado }))[0]).toBe("Caio 11 08:00");
      expect((await sugerir(urgente)).opcoes[0].motivo).not.toContain("plantão");
      // A agenda do plantão vale: ocupado até 12:00. Sem caber uma hora antes do fim, não é plantão
      await visita("eli", "p1", em("09:00", "2027-01-09"), 180);
      expect(resumo(await sugerir({ ...urgente, agora: sabado }))[0]).toBe("Eli 09 12:15");
      expect(resumo(await sugerir({ ...urgente, agora: em("13:30", "2027-01-09") }))[0]).toBe("Caio 11 08:00");
    });

    it("o Urgente que o cliente marca no portal vira Alta e também chama o plantão; aceito, sai da conta de urgentes", async () => {
      const { PRIORIDADE_DA_URGENCIA } = await import("@/lib/portal/chamado-urgencia"), { contarAlertasPrazos } = await import("@/lib/prazo-server");
      const [{ GET }, { POST }] = await Promise.all([import("@/app/api/solicitacoes/[id]/aceite/route"), import("@/app/api/solicitacoes/[id]/aceitar/route")]);
      await jornada("eli", faixa(["SEG", "TER", "QUA", "QUI", "SEX"], "08:00", "17:00"), faixa(["SAB"], "08:00", "14:00"));
      const abrir = (id: string, x: object) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: id, clienteId: "c1", unidadeId: "u1", criadoPorId: "uA", tipoOsId: "corr", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", descricao: "Aparelho parado", chamadoAbertoEm: sabado, ...x } });
      await abrir("urg", { prioridade: PRIORIDADE_DA_URGENCIA.URGENTE, urgenciaCliente: "URGENTE" }); await abrir("nor", { prioridade: "NORMAL", urgenciaCliente: "NORMAL" });
      const conta = async () => { const c = await contarAlertasPrazos("e1"); return [c.chamadosPortal, c.chamadosUrgentes]; };
      vi.useFakeTimers({ toFake: ["Date"], now: sabado });
      try {
        const ler = async (id: string) => (await GET(new NextRequest(`http://localhost/api/solicitacoes/${id}/aceite?sugestao=1`), { params: Promise.resolve({ id }) })).json();
        expect(await conta()).toEqual([2, 1]);
        expect((await ler("nor")).sugestao.opcoes[0].motivo).not.toContain("plantão");
        const d = await ler("urg"), o = d.sugestao.opcoes[0];
        expect([o.executor.nome, o.dia, o.hora, o.motivo]).toEqual(["Eli", "2027-01-09", "10:30", "De plantão, atende Corretiva"]);
        const r = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ dataHora: `${o.dia}T${o.hora}`, descricao: d.descricaoOriginal, prioridade: d.prioridade, unidadeId: "u1", contratoId: "ct", tipoOsId: "corr", tecnicoIds: o.tecnicoIds, responsavelId: o.tecnicoIds[0] }) }), { params: Promise.resolve({ id: "urg" }) });
        expect(r.status).toBe(200);
        expect(await conta()).toEqual([1, 0]);
      } finally { vi.useRealTimers(); }
    });

    it("a noite segue na madrugada do dia seguinte, até a empresa abrir; entrar uma hora antes não é plantão", async () => {
      await jornada("caio", faixa(["SEG", "TER", "QUA", "QUI", "SEX"], "22:00", "06:00"));
      await jornada("davi", faixa(["SEG", "TER", "QUA", "QUI", "SEX"], "07:00", "17:00"));
      const s = await sugerir({ ...urgente, agora: em("19:00") });
      expect(resumo(s)).toEqual(["Caio 05 22:00", "Davi 06 07:00", "Eli 06 08:00"]);
      expect(s.opcoes.map((o: any) => o.motivo.startsWith("De plantão"))).toEqual([true, false, false]);
      // 01:00 de sábado: é o plantão de sexta, embora sábado não esteja na jornada
      expect(resumo(await sugerir({ ...urgente, agora: em("01:00", "2027-01-09") }))[0]).toBe("Caio 09 01:30");
      // Ocupado a noite toda: a madrugada, a partir da meia-noite
      await visita("caio", "p1", em("22:00"), 110);
      expect(resumo(await sugerir({ ...urgente, agora: em("19:00") }))[0]).toBe("Caio 06 00:15");
    });

    it("feriado, férias, habilidade e escala em texto", async () => {
      await prisma.feriado.create({ data: { empresaId: "e1", data: new Date("2027-01-05"), nome: "Feriado municipal", ativo: true } });
      // A jornada do expediente está de folga no feriado
      expect(resumo(await sugerir(urgente))[0]).toBe("Caio 06 08:00");
      await jornada("eli", faixa(["TER"], "18:00", "23:00"));
      expect(resumo(await sugerir(urgente))[0]).toBe("Eli 05 18:00");
      await prisma.tecnico.update({ where: { id: "eli" }, data: { statusColaborador: "FERIAS" } });
      expect(resumo(await sugerir(urgente))).toEqual(["Caio 06 08:00", "Davi 06 08:00"]);
      await prisma.tecnico.update({ where: { id: "eli" }, data: { statusColaborador: "ATIVO", jornadaEscala: "12x36" } });
      expect((await sugerir(urgente)).opcoes.some((o: any) => o.motivo.includes("plantão"))).toBe(false);
      await jornada("sem", faixa(["TER"], "18:00", "23:00"));
      expect((await sugerir(urgente)).opcoes.some((o: any) => o.executor.id === "sem")).toBe(false);
    });
  });

  it("ninguém com a habilidade: lista vazia", async () => {
    expect((await sugerir({ tipoOs: { id: "outro", nome: "Outro" } })).opcoes).toEqual([]);
  });

  it("a rota: só quem edita OS, só a empresa, só a pendente; a opção devolvida é aceita", async () => {
    await prisma.ordemServico.create({ data: { id: "ch1", empresaId: "e1", numero: "CH-1", clienteId: "c1", unidadeId: "u1", criadoPorId: "uA", tipoOsId: "corr", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", descricao: "Aparelho pingando", chamadoAbertoEm: new Date() } });
    const [{ GET }, { POST }] = await Promise.all([import("@/app/api/solicitacoes/[id]/aceite/route"), import("@/app/api/solicitacoes/[id]/aceitar/route")]);
    const p = { params: Promise.resolve({ id: "ch1" }) };
    const ler = async (qs = "?sugestao=1") => { const r = await GET(new NextRequest(`http://localhost/api/solicitacoes/ch1/aceite${qs}`), p); return { status: r.status, json: await r.json() }; };
    expect((await ler("")).json).not.toHaveProperty("sugestao");
    const { json } = await ler();
    expect(json).toMatchObject({ tipoOsSugeridoId: "corr", contrato: { contratoId: "ct" } });
    const o = json.sugestao.opcoes[0];
    const eu = sessao.atual.user;
    sessao.atual = { user: { ...eu, role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"] } as never) } };
    expect((await ler()).status).toBe(403);
    sessao.atual = { user: { ...eu, id: "uB", empresaId: "e2" } };
    expect((await ler()).status).toBe(404);
    sessao.atual = { user: eu };
    const r = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ dataHora: `${o.dia}T${o.hora}`, descricao: json.descricaoOriginal, prioridade: json.prioridade, unidadeId: "u1", contratoId: "ct", tipoOsId: "corr", tecnicoIds: o.tecnicoIds, responsavelId: o.tecnicoIds[0] }) }), p);
    expect(r.status).toBe(200);
    expect(await prisma.atividadeOs.findFirst({ where: { ordemServicoId: "ch1" }, select: { tecnicoId: true, tipoOsId: true, dataAgendada: true } })).toEqual({ tecnicoId: o.tecnicoIds[0], tipoOsId: "corr", dataAgendada: em(o.hora, o.dia) });
    expect((await ler()).status).toBe(409);
  });

  it("dois chamados com a mesma sugestão, aceitos ao mesmo tempo: um grava, o outro lê a nova sugestão e grava nela", async () => {
    const [{ GET }, { POST }] = await Promise.all([import("@/app/api/solicitacoes/[id]/aceite/route"), import("@/app/api/solicitacoes/[id]/aceitar/route")]);
    const ids = ["par1", "par2"], p = (id: string) => ({ params: Promise.resolve({ id }) });
    for (const id of ids) await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `CH-${id}`, clienteId: "c1", unidadeId: "u1", criadoPorId: "uA", tipoOsId: "corr", prioridade: "URGENTE", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", descricao: "Aparelho pingando", chamadoAbertoEm: new Date() } });
    const ler = async (id: string) => (await GET(new NextRequest(`http://localhost/api/solicitacoes/${id}/aceite?sugestao=1`), p(id))).json();
    // O corpo é o da tela (components/solicitacoes/sugestao-do-chamado): não diz que viu conflito
    const aceitar = (id: string, d: any, o: any) => POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ dataHora: `${o.dia}T${o.hora}`, descricao: d.descricaoOriginal, prioridade: d.prioridade, unidadeId: "u1", contratoId: "ct", tipoOsId: "corr", tecnicoIds: o.tecnicoIds, responsavelId: o.tecnicoIds[0] }) }), p(id));
    const lidos = await Promise.all(ids.map(ler)), opcao = (d: any) => d.sugestao.opcoes[0];
    expect(opcao(lidos[0])).toEqual(opcao(lidos[1]));
    const rs = await Promise.all(ids.map((id, i) => aceitar(id, lidos[i], opcao(lidos[i]))));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const perdeu = rs.findIndex((r) => r.status === 409);
    expect((await rs[perdeu].json()).codigo).toBe("CONFLITO");
    const nova = await ler(ids[perdeu]);
    expect(opcao(nova)).not.toEqual(opcao(lidos[perdeu]));
    expect((await aceitar(ids[perdeu], nova, opcao(nova))).status).toBe(200);
    // O prazo que a sugestão mostrou é o que o aceite gravou na OS
    const { formatarDataHora } = await import("@/lib/utils");
    const os = await prisma.ordemServico.findUnique({ where: { id: ids[perdeu] }, select: { atendimentoComparecerAte: true } });
    expect(formatarDataHora(os.atendimentoComparecerAte)).toBe(nova.sugestao.prazo);
  });
});
