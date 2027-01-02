/**
 * O DIA INTEIRO SEM SINAL com tudo o que o escritório mudou no mesmo dia (Pacote BQ): uma visita que ficou aberta, uma
 * remarcada depois de feita, uma com o técnico trocado, uma com a OS cancelada e o checklist editado, num celular só e num
 * envio só, à noite, com resposta perdida e o app fechado no meio. O escritório fica sabendo só do que não entrou. O motor do app, as rotas e o PostgreSQL de verdade. Dados fictícios.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/sem-sinal-dia-completo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const d = diaSemSinal("teste_dia_completo", sessao);
const hm = (x: Date) => new Date(+x - 3 * 3_600_000).toISOString().slice(11, 16);
const MUDOU = "Checklist alterado durante a visita", REMARCADA = "Visita iniciada antes da data remarcada", NAO_ENTROU = "Registro feito sem sinal não entrou";

describe.skipIf(!URL_PG)("o dia inteiro sem sinal, com o escritório mudando a agenda e o checklist", () => {
  const horas: Record<number, Record<string, Date>> = {}, banco: Record<number, Awaited<ReturnType<typeof d.noBanco>>> = {};
  let c: Awaited<ReturnType<typeof d.celular>>, nova: Date, recusadas: string[];
  beforeAll(async () => {
    await d.subir();
    // O banco carimba com o relógio de verdade: aqui o dia é simulado, e a hora de cada mudança é dita
    await d.prisma.checklistTipoItem.updateMany({ data: { criadoEm: d.hora(6, 30), atualizadoEm: d.hora(6, 30) } });
    c = await d.celular("t1");
    d.hora(7);
    for (const n of [1, 2, 3, 4, 5]) await c.motor.baixarRetrato(`a${n}`);
    const { tudoNormalNoEquipamento, estadoDaAtividade } = await import("@/lib/tecnico/offline/estado");
    // O "Tudo normal" leva os itens que marcou, como a tela faz
    const gravar = async (...ops: any[]) => {
      for (const o of ops) {
        if (o.tipo !== "tudoOk") { await c.gravar(o); continue; }
        const x = estadoDaAtividade((await c.banco.retrato(o.atividadeId)).retrato, await c.banco.filaDaAtividade(o.atividadeId));
        await c.gravar({ ...o, itens: tudoNormalNoEquipamento(x.equipamentos.find((e) => e.equipamento.id === o.equipamentoId)!).marcados });
      }
    };
    c.rede = "sem-sinal";
    // O escritório deixa a visita 8 em andamento em nome do técnico
    await d.prisma.atividadeOs.update({ where: { id: "a8" }, data: { status: "EM_ANDAMENTO", iniciadaEm: d.hora(7, 30) } });
    d.hora(8); horas[1] = await d.visita({ gravar }, 1);
    d.hora(9, 10); horas[2] = await d.visita({ gravar }, 2);
    // 10:10: a visita 2, já feita, é remarcada, e o checklist ganha um item com foto
    d.hora(10, 10);
    nova = new Date(d.sete + 2 * 86_400_000 + 3 * 3_600_000);
    await d.escritorio("PUT", "ordens/[id]/atividades/[atividadeId]", { id: "os2", atividadeId: "a2" }, { dataAgendada: nova.toISOString() });
    await d.prisma.checklistTipoItem.create({ data: { id: "suporte", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Fixação do suporte", ordem: 9, pedirFoto: true, criadoEm: d.hora(10, 10), atualizadoEm: d.hora(10, 10) } });
    d.hora(10, 30); horas[3] = await d.visita({ gravar }, 3);
    // 12:00: a visita 3, já feita, passa para o outro técnico
    d.hora(12);
    await d.escritorio("PUT", "ordens/[id]/atividades/[atividadeId]", { id: "os3", atividadeId: "a3" }, { tecnicoIds: ["t2"], responsavelId: "t2", equipeId: null, equipeIds: [] });
    d.hora(14); horas[4] = await d.visita({ gravar }, 4);
    // 16:30: a OS da visita 5, já feita, é cancelada
    d.hora(15, 10); horas[5] = await d.visita({ gravar }, 5);
    d.hora(16, 30);
    await d.escritorio("PUT", "ordens/[id]", { id: "os5" }, { status: "CANCELADA" });

    // 18:30: volta o sinal; a primeira resposta se perde, o app fecha e o resto sobe
    d.hora(18, 30);
    c.rede = "boa"; c.roteiro = ["resposta-perdida"];
    await c.motor.sincronizar(true); await c.motor.aguardar();
    await c.fechar(); await c.abrir();
    await c.subir(20);
    recusadas = await c.recusadas();
    for (const n of [1, 2, 3, 4, 5, 8]) banco[n] = await d.noBanco(n);
  }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("as três visitas do técnico entram inteiras, cada uma com a hora do aparelho", () => {
    for (const n of [1, 2, 4]) {
      const b = banco[n], h = horas[n];
      expect([b.atividade.status, b.respostas.length, b.fotos.length, b.fotosOs.length, b.materiais.length, b.pausas.length, b.aceite.length], `visita ${n}`).toEqual(["CONCLUIDA", 8, 10, 1, 1, 1, 1]);
      expect([hm(b.atividade.iniciadaEm), hm(b.atividade.concluidaEm), hm(b.aceite[0].confirmadoEm), hm(b.fotosOs[0].criadoEm), hm(b.materiais[0].criadoEm)], `visita ${n}`)
        .toEqual([h.chegada, h.conclusao, h.assinatura, h.fotoOs, h.material].map(hm));
      expect(hm(b.respostas.find((r: any) => r.equipamentoId === `eq${n}A` && r.itemId === "serpentina").respondidoEm)).toBe(hm(h.tudoOkA));
      expect(b.respostas.some((r: any) => r.itemId === "suporte")).toBe(false); // ninguém viu o item novo
    }
  });

  it("a remarcada guarda a data do escritório, e só ela tem a linha no histórico", () => {
    expect(+banco[2].atividade.dataAgendada).toBe(+nova);
    const quantas = (acao: string) => [1, 2, 3, 4].map((n) => banco[n].historico.filter((x: any) => x.acao === acao).length);
    expect(quantas(REMARCADA)).toEqual([0, 1, 0, 0]);
    // O item novo entrou depois de as quatro visitas descerem: as três concluídas dizem o que ficou sem resposta
    expect(quantas(MUDOU)).toEqual([1, 1, 0, 1]);
  });

  it("a do técnico trocado recebe fotos, respostas e medições, com a hora do aparelho; só o resto dela fica na fila", () => {
    const b = banco[3];
    expect([b.atividade.status, b.atividade.tecnicoId, b.respostas.length, b.fotos.length, b.fotosOs.length, b.materiais.length]).toEqual(["AGENDADA", "t2", 8, 10, 1, 0]);
    expect(hm(b.respostas.find((r: any) => r.equipamentoId === "eq3A" && r.itemId === "insuflamento").respondidoEm)).toBe(hm(horas[3].medicaoA));
    expect(hm(b.fotos.find((f: any) => f.clientId === "foto-3-A-antes1").criadoEm)).toBe(hm(horas[3].antesA));
    expect(new Set(recusadas.map((r) => r.slice(0, 2)))).toEqual(new Set(["a3", "a5"]));
    const da3 = recusadas.filter((r) => r.startsWith("a3 "));
    expect(da3.every((r) => /^a3 .*OS com outro técnico: .+ não entra mais\. Fotos, respostas e medições entram\./.test(r))).toBe(true);
  });

  it("a OS cancelada não recebe nada, e o escritório é avisado só das duas visitas que não entraram, com a hora e o motivo", async () => {
    const b = banco[5], h = horas[5];
    expect([b.atividade.iniciadaEm, b.respostas.length, b.fotos.length, b.aceite.length]).toEqual([null, 0, 0, 0]);
    const linhas = (n: number) => banco[n].historico.filter((x: any) => x.acao === NAO_ENTROU).map((x: any) => x.detalhes);
    expect([1, 2, 4, 8].flatMap(linhas)).toEqual([]);
    expect(linhas(3)).toEqual([expect.stringContaining(`a chegada (${hm(horas[3].chegada)}). Motivo: OS com outro técnico.`)]);
    expect(linhas(5)).toEqual([expect.stringContaining(`a chegada (${hm(h.chegada)}). Motivo: OS cancelada.`)]);
    await vi.waitFor(async () => expect((await d.prisma.pushEnvio.findMany({ where: { usuarioId: "uE", tipo: "NAO_ENTROU" }, select: { titulo: true } })).map((x: any) => x.titulo).sort())
      .toEqual(["Registro do app não entrou: OS-0003", "Registro do app não entrou: OS-0005"]), { timeout: 5000 });
  });

  it("a visita que o escritório deixou aberta não segurou o dia nem mudou; nada entrou em dobro", async () => {
    expect([banco[8].atividade.status, banco[8].fotos.length]).toEqual(["EM_ANDAMENTO", 0]);
    for (const n of [1, 2, 3, 4]) expect(new Set(banco[n].fotos.map((f: any) => f.clientId)).size).toBe(banco[n].fotos.length);
    expect(await d.prisma.ordemServico.findMany({ where: { id: { in: ["os1", "os2", "os4"] } }, select: { status: true } })).toEqual(Array(3).fill({ status: "CONCLUIDA" }));
  });
});
