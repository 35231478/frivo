/**
 * Varredura operacional, PR 5 (Painel), num PostgreSQL real (schema descartável via `prisma db push`):
 *  - V-02: o bloco "Etapas com prazo" só lê. O prazo com etapa vencida ainda não marcada já conta como vencido e
 *    nada é gravado; depois que o sino marca, os números são os mesmos;
 *  - DSH-02: "Vencendo hoje" é o mesmo conjunto do filtro "Vence hoje" da lista de etapas;
 *  - DSH-03 e V-04: o dia de hoje da Agenda (contado no banco, por horário) e o total do bloco por técnico batem,
 *    sem atividade cancelada nem atividade de OS cancelada.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/painel-dsh-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import path from "node:path";
import { inicioHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_painel_dsh_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000, hookTimeout: 180_000 });

/** O preparo não trava o processo do teste (um db push lento num shard carregado passaria dos 60 s do vitest) */
const dbPush = (url: string) => new Promise<void>((ok, falha) => {
  execFile(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
    cwd: RAIZ, env: { ...process.env, DATABASE_URL: url },
  }, (erro, _saida, saidaErro) => (erro ? falha(new Error(`${erro.message}\n${saidaErro}`)) : ok()));
});

describe.skipIf(!URL_PG)("Painel: prazos só lendo e o dia de hoje com um número só (PostgreSQL real)", () => {
  let prisma: any;
  const agora = new Date();
  const fimHoje = new Date(inicioHojeBR(agora, 1).getTime() - 1);
  const H = 3_600_000;
  let seq = 0;

  const os = (dados: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: {
    empresaId: "e1", clienteId: "c1", criadoPorId: "uA", numero: `OS-P${++seq}`, descricao: "Serviço", status: "ABERTA", ...dados,
  } });
  const prazo = async (status: string, etapas: { status: string; prazoLimite: Date }[]) => {
    const o = await os();
    return prisma.osPrazo.create({ data: {
      ordemServicoId: o.id, nome: "Compra de peça", status,
      etapas: { create: etapas.map((e, i) => ({ nome: `Etapa ${i + 1}`, ordem: i, ...e })) },
    }, include: { etapas: true } });
  };

  let vencidaSemMarcar: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    await dbPush(url);
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.exemplo" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.exemplo", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000" } });

    const meioDaTarde = new Date(agora.getTime() + (fimHoje.getTime() - agora.getTime()) / 2);
    // vencida e ainda ATIVO (ninguém abriu o sino nem a lista desde que venceu)
    vencidaSemMarcar = await prazo("ATIVO", [{ status: "EM_ANDAMENTO", prazoLimite: new Date(agora.getTime() - H) }]);
    // vence hoje, mais tarde
    await prazo("ATIVO", [{ status: "EM_ANDAMENTO", prazoLimite: meioDaTarde }]);
    // vence amanhã
    await prazo("ATIVO", [{ status: "EM_ANDAMENTO", prazoLimite: new Date(fimHoje.getTime() + 2 * H) }]);
    // a etapa atual vence hoje, mas outra já atrasou: o prazo é vencido, não "vencendo hoje"
    await prazo("ATIVO", [{ status: "ATRASADA", prazoLimite: new Date(agora.getTime() - 5 * H) }, { status: "EM_ANDAMENTO", prazoLimite: meioDaTarde }]);
    // já marcado como atrasado; e um concluído, que não conta
    await prazo("ATRASADO", [{ status: "ATRASADA", prazoLimite: new Date(agora.getTime() - 48 * H) }]);
    await prazo("CONCLUIDO", [{ status: "CONCLUIDA", prazoLimite: new Date(agora.getTime() - 48 * H) }]);

    // Agenda de hoje: 3 no mesmo horário, 1 em outro, 1 cancelada, 1 de OS cancelada; e 1 amanhã
    const hoje = new Date(Math.min(meioDaTarde.getTime(), fimHoje.getTime() - 60_000));
    const outroHorario = new Date(Math.max(inicioHojeBR(agora).getTime(), agora.getTime() - 2 * H));
    const aberta = await os();
    const cancelada = await os({ status: "CANCELADA" });
    const ativ = (osId: string, dataAgendada: Date, status = "AGENDADA") =>
      prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osId, titulo: "Preventiva", dataAgendada, status, tecnicoId: "t1" } });
    for (let i = 0; i < 3; i++) await ativ(aberta.id, hoje);
    await ativ(aberta.id, outroHorario);
    await ativ(aberta.id, hoje, "CANCELADA");
    await ativ(cancelada.id, hoje);
    await ativ(aberta.id, new Date(fimHoje.getTime() + 3 * H));
  });

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("V-02: conta sem gravar; a etapa vencida e não marcada já entra em vencidos", async () => {
    const { contarPrazosDoPainel } = await import("@/lib/prazo-server");
    expect(await contarPrazosDoPainel("e1", {}, true, agora)).toEqual({ prazosVencidos: 3, etapasVencendoHoje: 1, pedidosPendentes: 0 });
    expect(await contarPrazosDoPainel("e1", {}, false, agora)).toMatchObject({ pedidosPendentes: null });
    const depois = await prisma.osPrazo.findUnique({ where: { id: vencidaSemMarcar.id }, include: { etapas: true } });
    expect(depois.status).toBe("ATIVO");
    expect(depois.etapas[0].status).toBe("EM_ANDAMENTO");
  });

  it("V-02: depois que o sino marca, o sino e o Painel dão os mesmos números", async () => {
    const { contarAlertasPrazos, contarPrazosDoPainel } = await import("@/lib/prazo-server");
    const sino = await contarAlertasPrazos("e1");
    const painel = await contarPrazosDoPainel("e1", {}, true);
    expect({ v: painel.prazosVencidos, h: painel.etapasVencendoHoje }).toEqual({ v: sino.prazosVencidos, h: sino.etapasVencendoHoje });
    expect((await prisma.osPrazo.findUnique({ where: { id: vencidaSemMarcar.id } })).status).toBe("ATRASADO");
  });

  it("DSH-02: o filtro Vence hoje da lista de etapas traz o mesmo número do Painel", async () => {
    const { whereEtapaVenceHoje, contarPrazosDoPainel } = await import("@/lib/prazo-server");
    const lista = await prisma.osPrazo.count({ where: { ordemServico: { empresaId: "e1" }, status: "ATIVO", etapas: { some: whereEtapaVenceHoje(new Date()) } } });
    expect(lista).toBe((await contarPrazosDoPainel("e1", {}, false)).etapasVencendoHoje);
    expect(lista).toBe(1);
  });

  it("DSH-03 e V-04: hoje na Agenda e no bloco por técnico é o mesmo número, contado no banco", async () => {
    const { dadosAgenda, dadosOsDoDia } = await import("@/lib/dashboard/dados");
    const agenda = await dadosAgenda("e1", agora);
    const porTecnico = await dadosOsDoDia("e1", agora);
    expect(agenda.dias[0].total).toBe(4);
    expect(porTecnico.total).toBe(4);
    expect(agenda.dias[1].total).toBe(1);
    expect(agenda.dias.reduce((s: number, d: { total: number }) => s + d.total, 0)).toBe(5);
  });
});
