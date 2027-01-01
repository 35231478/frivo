/**
 * A OS REABERTA E OS DIAS EM QUE NINGUÉM TRABALHOU. Rotas e consultas reais, Prisma real, PostgreSQL real.
 * Conta à mão: serviço em 10/12 das 08:00 às 11:00; reaberta em 20/12 às 09:00; retomada em 22/12 às 14:00.
 *  - Diário de obra: gente em serviço só em 10/12 e em 22/12 (11 a 21/12 ninguém trabalhou), em qualquer recorte do período;
 *  - "Em andamento há": às 14:45 de 22/12 são 45 min, na lista, no painel e no mapa (não 12 dias);
 *  - expediente: retomada à noite, o serviço em curso mantém a localização, como em qualquer visita;
 *  - app: o motivo da reabertura aparece na OS parada, e o Concluir mostra só o tempo trabalhado;
 *  - app: a visita que começou de novo depois de "Não concluída" conta do início dela, não da retomada antiga.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/os-reaberta-parada-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, chamarRota, logarComo, URL_PG } from "../util/modulos-pg";
import { textoDecorrido } from "@/lib/os/andamento-ao-vivo";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const br = (dia: string, hora: string) => new Date(`2026-12-${dia}T${hora}:00-03:00`);

describe.skipIf(!URL_PG)("OS reaberta: os dias parados (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_os_reaberta_parada");
  let prisma: any;
  const naHora = (dia: string, hora: string) => vi.setSystemTime(br(dia, hora));
  const reabrir = async () => {
    naHora("20", "09:00");
    const r = await chamarRota("ordens/[id]/reabrir", "POST", { motivo: "Faltou trocar o filtro do split" }, { id: "os1" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  };
  /** Como lib/pausas/servidor › retomarAtividade: fecha a pausa aberta */
  const retomar = (dia: string, hora: string) => prisma.atividadePausa.updateMany({ where: { atividadeId: "a1", fim: null }, data: { fim: br(dia, hora) } });
  const diario = async (de: string, ate: string) => {
    const { carregarDiario } = await import("@/lib/projetos/diario-server");
    return (await carregarDiario("e1", "p1", `2026-12-${de}`, `2026-12-${ate}`)).dias.map((d) => [d.dia.slice(8), d.pessoas.length]);
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appRastrearLocalizacao: true } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "t1", telefone: "62900000000" } });
    await prisma.projeto.create({ data: { id: "p1", empresaId: "e1", numero: "OBR-1", titulo: "Obra (fictícia)", clienteId: "c1" } });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    logarComo(sessao, { empresaId: "e1" });
    await prisma.ordemServico.deleteMany({});
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uAdmin", descricao: "Preventiva", status: "CONCLUIDA", previsaoConclusao: br("10", "08:00"), dataConclusao: br("10", "11:00") } });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: "p1", ordemServicoId: "os1", origem: "VINCULADA" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Preventiva", status: "CONCLUIDA", tecnicoId: "t1", dataAgendada: br("10", "08:00"), iniciadaEm: br("10", "08:00"), concluidaEm: br("10", "11:00") } });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("Diário de obra: ninguém em serviço entre a conclusão e a retomada, no mês inteiro e num recorte do meio", async () => {
    naHora("19", "12:00");
    expect(await diario("01", "31")).toEqual([["10", 1]]);
    await reabrir();
    naHora("21", "12:00"); // ainda ninguém voltou
    expect(await diario("01", "31")).toEqual([["10", 1]]);
    await retomar("22", "14:00");
    naHora("22", "14:45");
    expect(await diario("01", "31")).toEqual([["22", 1], ["10", 1]]);
    expect(await diario("13", "20")).toEqual([]);
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { status: "CONCLUIDA", concluidaEm: br("23", "10:00") } });
    naHora("28", "12:00");
    expect(await diario("01", "31")).toEqual([["23", 1], ["22", 1], ["10", 1]]);
    expect(await diario("15", "22")).toEqual([["22", 1]]);
  });

  it("a pausa comum que atravessa dias continua como era: só a espera da reabertura sai", async () => {
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { concluidaEm: br("13", "11:00") } });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: "a1", motivo: "Falta de material", clientId: "p-comum", inicio: br("10", "10:00"), fim: br("13", "08:00") } });
    naHora("19", "12:00");
    expect((await diario("01", "31")).map((d) => d[0])).toEqual(["13", "12", "11", "10"]);
  });

  it("\"Em andamento há\" conta da retomada na lista, no painel e no mapa", async () => {
    await reabrir();
    await retomar("22", "14:00");
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { dataAgendada: br("22", "14:00") } });
    naHora("22", "14:45");
    const agora = new Date();
    const { carregarListaOs } = await import("@/lib/os/lista-server");
    const { dadosOsDoDia } = await import("@/lib/dashboard/dados");
    const { posicoesDoMapa } = await import("@/lib/tecnico/posicao-server");
    const lista = (await carregarListaOs("e1", { periodo: "todos" } as any, agora)).linhas[0].aoVivoDesde;
    const painel = (await dadosOsDoDia("e1", agora)).linhas[0].aoVivoDesde;
    const mapa = (await posicoesDoMapa("e1", agora, true)).tecnicos[0].os?.aoVivoDesde;
    expect([lista, painel, mapa].map((d) => d && textoDecorrido(d, agora))).toEqual(["há 45 min", "há 45 min", "há 45 min"]);
  });

  it("expediente: retomada à noite, a visita em curso vale como serviço", async () => {
    await reabrir();
    await retomar("22", "20:00");
    const { leiturasNoExpediente } = await import("@/lib/colaborador/expediente-server");
    // 19:30 ainda parada; 20:30 em serviço; 13 h depois, esquecida
    expect(await leiturasNoExpediente("e1", "t1", [br("22", "19:30"), br("22", "20:30")])).toEqual([false, true]);
  });

  it("app: depois de \"Não concluída\", o novo início vale mais que a retomada antiga", async () => {
    await reabrir();
    await retomar("22", "14:00");
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { status: "EM_ANDAMENTO", iniciadaEm: br("28", "09:00"), dataAgendada: br("28", "09:00") } });
    naHora("28", "09:30");
    const { verificarEsquecidas } = await import("@/lib/push/eventos");
    expect(await verificarEsquecidas("e1", new Date())).toBe(0);
    const { cartaoDaAtividade } = await import("@/lib/tecnico/dia");
    const cartao = (await cartaoDaAtividade("e1", "a1"))!;
    expect([cartao.retomadaEm, cartao.motivoReabertura]).toEqual([undefined, undefined]);
  });

  it("app: antes de retomar, o motivo de quem reabriu; ao concluir, só o tempo trabalhado (3 h do dia 10 e 45 min do dia 22)", async () => {
    await reabrir();
    const { cartaoDaAtividade } = await import("@/lib/tecnico/dia");
    const { pausasDaVisita } = await import("@/lib/pausas/regras");
    const { horariosDaConclusao } = await import("@/lib/tecnico/conclusao-os");
    const parada = (await cartaoDaAtividade("e1", "a1"))!;
    expect(parada.pausa).toMatchObject({ motivo: "Reabertura da OS", observacao: "Faltou trocar o filtro do split" });
    expect(parada.motivoReabertura).toBe("Faltou trocar o filtro do split");
    const termino = br("22", "14:45"), certo = { inicio: "10/12 08:00", termino: "14:45", duracao: "3h45", pausas: "12 dias" };
    // Retomada sem sinal: o toque ainda está no aparelho
    const toque = { tipo: "retomar", atividadeId: "a1", criadoEm: br("22", "14:00").toISOString(), dados: { pausaClientId: parada.pausa!.clientId } };
    expect(horariosDaConclusao(parada.iniciadaEm, termino, pausasDaVisita("a1", parada, [toque]))).toEqual(certo);
    await retomar("22", "14:00");
    const retomada = (await cartaoDaAtividade("e1", "a1"))!;
    expect(retomada).toMatchObject({ pausa: null, motivoReabertura: "Faltou trocar o filtro do split" });
    expect(horariosDaConclusao(retomada.iniciadaEm, termino, pausasDaVisita("a1", retomada, [toque]))).toEqual(certo);
  });
});
