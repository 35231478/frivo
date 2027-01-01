/**
 * A OS REABERTA QUE TERMINA COMO NÃO CONCLUÍDA (decisão de 01/01): as horas já feitas continuam no custo da obra e na Margem.
 * Rota real de reabrir e a função real do app que encerra a visita, Prisma real, PostgreSQL real. Custo de 20,00 por hora
 * (4.400 em 220 h). A conta à mão: 10/12 das 08:00 às 11:00 = 3 h; reaberta, das 09:00 às 10:30 de 11/12 = 1,5 h; soma 4,5 h = 90,00.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const br = (dia: string, hora: string) => new Date(`2026-12-${dia}T${hora}:00-03:00`);

describe.skipIf(!process.env.PG_TESTE_URL)("OS reaberta que termina como Não concluída: as horas ficam no custo (PostgreSQL real)", () => {
  const banco = bancoDeTeste("os_reaberta_nao_concluida");
  let prisma: any;
  const os = async (n: number, ini: Date, fim: Date, naObra = true) => {
    await prisma.ordemServico.create({ data: { id: `o${n}`, empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", criadoPorId: "uAdmin", descricao: "Visita", status: "CONCLUIDA", dataConclusao: fim } });
    if (naObra) await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: "p1", ordemServicoId: `o${n}`, origem: "VINCULADA" } });
    await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: "e1", ordemServicoId: `o${n}`, titulo: "Visita", status: "CONCLUIDA", tecnicoId: "rita", dataAgendada: ini, iniciadaEm: ini, concluidaEm: fim } });
    const { congelarAoConcluir } = await import("@/lib/projetos/apontamentos-server");
    await congelarAoConcluir("e1", `a${n}`, "uAdmin");
  };
  const concluir = async (n: number, d: Record<string, unknown>) => {
    await prisma.atividadeOs.update({ where: { id: `a${n}` }, data: { status: "CONCLUIDA", ...d } });
    const { congelarAoConcluir } = await import("@/lib/projetos/apontamentos-server");
    await congelarAoConcluir("e1", `a${n}`, "uAdmin");
  };
  /** Parada por impedimento em `parou`, e encerrada sem concluir dez minutos depois, pelo caminho do app */
  const naoConcluir = async (n: number, parou: Date) => {
    const fim = new Date(parou.getTime() + 600_000);
    vi.setSystemTime(fim);
    const clientId = `imp-${n}-${parou.getTime()}`;
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: `a${n}`, motivo: "Falta de peça", impedimento: true, inicio: parou, clientId } });
    const { naoConcluirAtividade } = await import("@/lib/pausas/servidor");
    const atividade = await prisma.atividadeOs.findUnique({ where: { id: `a${n}` }, include: { ordemServico: true } });
    expect((await naoConcluirAtividade({ empresaId: "e1", usuarioId: "uAdmin", atividade } as never, { pausaClientId: clientId })).ok).toBe(true);
    expect(await prisma.atividadeOs.findUnique({ where: { id: `a${n}` } })).toMatchObject({ status: "AGENDADA", dataAgendada: null, iniciadaEm: null, concluidaEm: null });
  };
  const reabrir = async (n: number, quando: Date, retomada: Date) => {
    vi.setSystemTime(quando);
    expect((await chamarRota("ordens/[id]/reabrir", "POST", { motivo: "Voltou a pingar" }, { id: `o${n}` })).status).toBe(200);
    await prisma.atividadePausa.updateMany({ where: { atividadeId: `a${n}`, fim: null }, data: { fim: retomada } });
  };
  const custo = async () => {
    vi.setSystemTime(br("28", "12:00"));
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    const { fontesDaMargem } = await import("@/lib/financeiro/margem-server");
    const obra: any = (await custoRealDasObras("e1", ["p1"], true)).get("p1");
    const { lancamentos } = await fontesDaMargem("e1", { de: "2026-12-01", ate: "2026-12-31" }, new Date(), undefined, true);
    const soma = (f: (l: any) => boolean) => lancamentos.filter((l) => l.tipo === "maoDeObra" && f(l)).reduce((s, l) => s + l.valor, 0);
    return { horas: obra.maoDeObra.horas, obra: obra.total, margem: soma((l) => !!l.os), rita: soma((l) => l.tecnico === "rita"), beto: soma((l) => l.tecnico === "beto") };
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    logarComo(sessao, { empresaId: "e1" });
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "04252011000110", email: "e@clima.ficticio" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "uAdmin@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente fictício", cpfCnpj: "11222333000181" } });
    for (const [id, cpf] of [["rita", "1"], ["beto", "2"]]) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome: `${id} (fictício)`, cpf, telefone: "62900000000", salario: 4400 } });
      await prisma.colaboradorFolha.create({ data: { empresaId: "e1", colaboradorId: id, regime: "PJ", horasMes: 220 } });
    }
    await prisma.projeto.create({ data: { id: "p1", empresaId: "e1", numero: "OBR-1", titulo: "Obra", clienteId: "c1" } });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await prisma.ordemServico.deleteMany({});
    await prisma.tecnico.updateMany({ data: { salario: 4400 } });
  });

  it("3 h da primeira vez e 1,5 h da volta: 90,00 na obra e na Margem, também por técnico, com o custo congelado", async () => {
    await os(1, br("10", "08:00"), br("10", "11:00"));
    expect(await custo()).toEqual({ horas: 3, obra: 60, margem: 60, rita: 60, beto: 0 });
    await reabrir(1, br("11", "08:00"), br("11", "09:00"));
    await naoConcluir(1, br("11", "10:30"));
    expect(await custo()).toEqual({ horas: 4.5, obra: 90, margem: 90, rita: 90, beto: 0 });
    // O aumento de depois não muda o custo das horas já feitas
    await prisma.tecnico.update({ where: { id: "rita" }, data: { salario: 8800 } });
    expect(await custo()).toMatchObject({ obra: 90, margem: 90 });
  });

  it("marcada de novo com outra pessoa e concluída: as horas de antes ficam com quem fez, e as novas somam uma vez", async () => {
    await os(1, br("10", "08:00"), br("10", "11:00"));
    await reabrir(1, br("11", "08:00"), br("11", "09:00"));
    await naoConcluir(1, br("11", "10:30"));
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { tecnicoId: "beto", dataAgendada: br("15", "09:00") } });
    expect(await custo()).toEqual({ horas: 4.5, obra: 90, margem: 90, rita: 90, beto: 0 });
    await concluir(1, { iniciadaEm: br("15", "09:00"), concluidaEm: br("15", "10:00") });
    await prisma.tecnico.updateMany({ data: { salario: 8800 } });
    expect(await custo()).toEqual({ horas: 5.5, obra: 110, margem: 110, rita: 90, beto: 20 });
    // Reaberta e não concluída outra vez: cada trecho entra uma vez
    await reabrir(1, br("16", "08:00"), br("16", "09:00"));
    await naoConcluir(1, br("16", "11:00"));
    expect(await custo()).toEqual({ horas: 7.5, obra: 150, margem: 150, rita: 90, beto: 60 });
  });

  it("com outra OS na mesma hora, o pedaço junto é dividido: a soma é o tempo de verdade", async () => {
    await os(1, br("10", "08:00"), br("10", "11:00"));
    await reabrir(1, br("11", "08:00"), br("11", "09:00"));
    await naoConcluir(1, br("11", "11:00"));
    await os(2, br("11", "10:00"), br("11", "12:00"));
    // 3 h em 10/12 e das 09:00 às 12:00 de 11/12 = 6 h
    expect(await custo()).toMatchObject({ horas: 6, obra: 120, margem: 120 });
    // Quem olha só a outra OS vê a parte dela: meia hora das 10:00 às 11:00 e uma hora sozinha
    const { horasSemDobra } = await import("@/lib/projetos/horas-simultaneas-server");
    const a2 = await prisma.atividadeOs.findUnique({ where: { id: "a2" }, include: { tecnicosEquipe: true, presentes: true, pausas: true } });
    expect((await horasSemDobra(prisma, "e1", [a2])).get("a2|rita")).toBe(1.5);
  });

  it("quem entrou depois de reabrir tem o custo congelado ao sair, e a OS que entra na obra depois é congelada no Recalcular", async () => {
    await os(1, br("10", "08:00"), br("10", "11:00"));
    await reabrir(1, br("11", "08:00"), br("11", "09:00"));
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { tecnicosEquipe: { create: { tecnicoId: "beto" } } } });
    await naoConcluir(1, br("11", "10:00"));
    await prisma.tecnico.updateMany({ data: { salario: 8800 } });
    expect(await custo()).toEqual({ horas: 8, obra: 160, margem: 160, rita: 80, beto: 80 }); // 4 h de cada pessoa, a 20,00

    await prisma.ordemServico.deleteMany({});
    await prisma.tecnico.updateMany({ data: { salario: 4400 } });
    await os(2, br("10", "08:00"), br("10", "11:00"), false);
    await reabrir(2, br("11", "08:00"), br("11", "09:00"));
    await naoConcluir(2, br("11", "10:00"));
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: "p1", ordemServicoId: "o2", origem: "VINCULADA" } });
    const { recalcularMaoDeObra } = await import("@/lib/projetos/apontamentos-server");
    expect(await recalcularMaoDeObra("e1", "p1", { usuarioId: "uAdmin", usuarioNome: "Admin" } as never)).toEqual({ atividades: 1, horas: 4, valor: 80 });
    await expect(recalcularMaoDeObra("e1", "p1", { usuarioId: "uAdmin", usuarioNome: "Admin" } as never)).rejects.toThrow();
  });

  it("a visita nunca reaberta segue como antes (sem horas), a cancelada não conta, e cada empresa vê só as dela", async () => {
    await os(1, br("10", "08:00"), br("10", "11:00"));
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { status: "EM_ANDAMENTO", concluidaEm: null } });
    await naoConcluir(1, br("10", "11:00"));
    expect(await custo()).toMatchObject({ horas: 0, obra: 0, margem: 0 });

    await os(2, br("12", "08:00"), br("12", "11:00"));
    await reabrir(2, br("13", "08:00"), br("13", "09:00"));
    await naoConcluir(2, br("13", "10:00"));
    expect(await custo()).toMatchObject({ horas: 4, obra: 80, margem: 80 });
    const { trechosNaoConcluidos } = await import("@/lib/projetos/horas-nao-concluidas-server");
    expect([(await trechosNaoConcluidos(prisma, "e1", {})).length, (await trechosNaoConcluidos(prisma, "e2", {})).length]).toEqual([1, 0]);
    await prisma.atividadeOs.update({ where: { id: "a2" }, data: { status: "CANCELADA" } });
    expect(await custo()).toMatchObject({ horas: 0, margem: 0 });
  });
});
