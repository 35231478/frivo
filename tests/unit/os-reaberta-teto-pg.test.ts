/**
 * TETO POR DIA: a jornada máxima (10 h por dia) vale em cada dia de trabalho. Os dias parados, da OS reaberta ou da pausa
 * comum de vários dias, não aumentam o teto.
 * Rota real de reabrir, Prisma real, PostgreSQL real. Custo por hora de 20,00 (4.400 em 220 h). A conta à mão:
 *  - 10/12 das 07:00 às 22:00 = 15 h, no teto 10 h (200,00); reaberta e feita em 11/12 das 09:00 às 09:30 = 10,5 h (210,00);
 *  - reaberta no mesmo dia: 07:00 às 15:00 e 17:00 às 21:00 = 12 h num dia só, no teto 10 h;
 *  - a OS comum continua igual: 15 h num dia dão 10 h, e 08:00 às 18:00 do dia seguinte dão 20 h;
 *  - pausa comum: 10/12 das 07:00 às 22:00, parada por falta de peça até 14/12 às 09:00, fim às 11:00 = 10 + 2 = 12 h (240,00);
 *  - ao mesmo tempo que outra OS: o pedaço junto continua dividido.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const br = (dia: string, hora: string) => new Date(`2026-${dia}T${hora}:00-03:00`);

describe.skipIf(!process.env.PG_TESTE_URL)("OS reaberta e pausa longa: teto de horas por dia (PostgreSQL real)", () => {
  const banco = bancoDeTeste("os_reaberta_teto");
  let prisma: any;
  const os = async (n: number, ini: Date, fim: Date) => {
    await prisma.ordemServico.create({ data: { id: `o${n}`, empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", criadoPorId: "uAdmin", descricao: "Visita", status: "CONCLUIDA", dataConclusao: fim } });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: "p1", ordemServicoId: `o${n}`, origem: "VINCULADA" } });
    await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: "e1", ordemServicoId: `o${n}`, titulo: "Visita", status: "CONCLUIDA", tecnicoId: "rita", dataAgendada: ini, iniciadaEm: ini, concluidaEm: fim } });
  };
  /** Reabre pela rota, retoma e conclui de novo */
  const voltar = async (n: number, reaberta: Date, retomada: Date, fim: Date) => {
    vi.setSystemTime(reaberta);
    expect((await chamarRota("ordens/[id]/reabrir", "POST", { motivo: "Faltou trocar o filtro" }, { id: `o${n}` })).status).toBe(200);
    vi.setSystemTime(fim);
    await prisma.atividadePausa.updateMany({ where: { atividadeId: `a${n}`, fim: null }, data: { fim: retomada } });
    await prisma.atividadeOs.update({ where: { id: `a${n}` }, data: { status: "CONCLUIDA", concluidaEm: fim } });
    await prisma.ordemServico.update({ where: { id: `o${n}` }, data: { status: "CONCLUIDA", dataConclusao: fim } });
  };
  /** As horas de Rita em cada OS, de todo lugar que mostra: têm de ser as mesmas */
  const horas = async () => {
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const { medirMes } = await import("@/lib/desempenho/medicao-server");
    const { painelColaboradores } = await import("@/lib/relatorios-operacional/servidor");
    const obra: any = (await custoRealDasObras("e1", ["p1"], true)).get("p1");
    const margem: any = await margemDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31" } as any);
    const medidas = (await medirMes("e1", "2026-12")).atividades;
    const { contextoRelatorio } = await import("@/lib/relatorios-operacional/contexto");
    const colab = await painelColaboradores(contextoRelatorio({ ...sessao.atual.user }, { periodo: "todos" }, new Date()));
    return {
      obra: [obra.maoDeObra.horas, obra.total],
      margem: ((margem.margem ?? margem).linhas as any[]).reduce((s, l) => s + l.maoDeObra, 0),
      desempenho: Object.fromEntries(medidas.map((m) => [m.id, m!.horas!.rita])),
      colaboradores: colab.linhas.map((l) => l.horas),
    };
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    logarComo(sessao, { empresaId: "e1" });
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "04252011000110", email: "e@clima.ficticio" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "uAdmin@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente fictício", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "rita", empresaId: "e1", nome: "Rita (fictícia)", cpf: "1", telefone: "62900000000", salario: 4400 } });
    await prisma.colaboradorFolha.create({ data: { empresaId: "e1", colaboradorId: "rita", regime: "PJ", horasMes: 220 } });
    await prisma.projeto.create({ data: { id: "p1", empresaId: "e1", numero: "OBR-1", titulo: "Obra", clienteId: "c1" } });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(br("12-20", "12:00"));
    await prisma.ordemServico.deleteMany({});
  });

  it("15 h num dia e 30 min no dia seguinte: 10,5 h, e não 15,5", async () => {
    await os(1, br("12-10", "07:00"), br("12-10", "22:00"));
    expect(await horas()).toMatchObject({ obra: [10, 200], margem: 200, colaboradores: [10], desempenho: { a1: 10 } });
    await voltar(1, br("12-11", "08:00"), br("12-11", "09:00"), br("12-11", "09:30"));
    expect(await horas()).toMatchObject({ obra: [10.5, 210], margem: 210, colaboradores: [10.5], desempenho: { a1: 10.5 } });
  });

  it("os dias de espera não aumentam o teto, nem com duas reaberturas", async () => {
    await os(1, br("12-10", "07:00"), br("12-10", "22:00"));
    await voltar(1, br("12-14", "08:00"), br("12-14", "09:00"), br("12-14", "10:00"));
    await voltar(1, br("12-16", "08:00"), br("12-18", "07:00"), br("12-18", "19:00"));
    // 10 (de 15) + 1 + 10 (de 12) = 21 h
    expect(await horas()).toMatchObject({ obra: [21, 420], margem: 420, colaboradores: [21], desempenho: { a1: 21 } });
  });

  it("reaberta no mesmo dia: o teto é um só", async () => {
    await os(1, br("12-10", "07:00"), br("12-10", "15:00"));
    await voltar(1, br("12-10", "16:00"), br("12-10", "17:00"), br("12-10", "21:00"));
    expect(await horas()).toMatchObject({ obra: [10, 200], colaboradores: [10], desempenho: { a1: 10 } });
  });

  const pausar = (n: number, inicio: Date, fim: Date, motivo: string) =>
    prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: `a${n}`, motivo, inicio, fim, clientId: `p${n}-${inicio.getTime()}` } });

  it("a pausa comum de vários dias segue o mesmo teto: 15 h num dia e 2 h depois da peça = 12 h, e não 17", async () => {
    await os(1, br("12-10", "07:00"), br("12-14", "11:00"));
    await pausar(1, br("12-10", "22:00"), br("12-14", "09:00"), "Aguardando peça");
    expect(await horas()).toMatchObject({ obra: [12, 240], margem: 240, colaboradores: [12], desempenho: { a1: 12 } });
  });

  it("a pausa do mesmo dia não abre outro teto, e a de vários dias junto da reaberta conta cada dia uma vez", async () => {
    // 07:00 às 12:00 e 13:00 às 21:00 = 13 h num dia só: 10 h
    await os(1, br("12-10", "07:00"), br("12-10", "21:00"));
    await pausar(1, br("12-10", "12:00"), br("12-10", "13:00"), "Almoço");
    // 07:00 às 19:00 (12 h: 10), parada até 16/12 às 08:00, 2 h; reaberta e feita em 18/12 em 1 h = 13 h
    await os(2, br("12-14", "07:00"), br("12-16", "10:00"));
    await pausar(2, br("12-14", "19:00"), br("12-16", "08:00"), "Aguardando peça");
    await voltar(2, br("12-17", "08:00"), br("12-18", "09:00"), br("12-18", "10:00"));
    expect(await horas()).toMatchObject({ obra: [23, 460], colaboradores: [23], desempenho: { a1: 10, a2: 13 } });
  });

  it("a OS comum não muda: 15 h num dia dão 10 h, e a que atravessa a noite, o teto de cada dia", async () => {
    await os(1, br("12-10", "07:00"), br("12-10", "22:00"));
    await os(2, br("12-14", "08:00"), br("12-15", "18:00"));
    expect(await horas()).toMatchObject({ obra: [30, 600], colaboradores: [30], desempenho: { a1: 10, a2: 20 } });
  });

  it("com outra OS ao mesmo tempo na volta: o pedaço junto é dividido e a soma é o tempo de verdade", async () => {
    await os(1, br("12-10", "08:00"), br("12-10", "11:00"));
    await voltar(1, br("12-11", "08:00"), br("12-11", "09:00"), br("12-11", "11:00"));
    await os(2, br("12-11", "10:00"), br("12-11", "12:00"));
    // a1: 3 + 1 + metade de 1 = 4,5; a2: metade de 1 + 1 = 1,5; soma 6 h
    expect(await horas()).toMatchObject({ obra: [6, 120], colaboradores: [6], desempenho: { a1: 4.5, a2: 1.5 } });
  });
});
