/**
 * O dia sem sinal: o técnico fez a visita de manhã; às 11h o escritório, sem saber, a remarcou para outro dia. À noite o
 * serviço entra inteiro. Antes, "Cheguei" e o início voltavam com "só no dia dela" e seguravam tudo da visita no celular.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("remarcada", sessao);
const DIA = 86_400_000;
const voltou = (b: any) => b.historico.filter((x: any) => x.acao === "Data da visita voltou para o dia em que foi feita");
const br = (x: Date) => x.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

describe.skipIf(!URL_PG)("sem sinal: a visita remarcada depois de feita", () => {
  beforeAll(async () => { await d.subir(); }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("entra inteira; a data volta para o dia em que foi feita, e o histórico diz de onde e para onde", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(8);
    const h = await d.visita(c, 1);
    d.hora(11);
    const nova = new Date(d.sete + 2 * DIA + 3 * 3_600_000);
    await d.escritorio("PUT", "ordens/[id]/atividades/[atividadeId]", { id: "os1", atividadeId: "a1" }, { dataAgendada: nova.toISOString() });
    d.hora(18, 30);
    c.rede = "boa";
    c.roteiro = ["resposta-perdida"];
    await c.subir();
    expect(await c.recusadas()).toEqual([]);
    expect(await c.fila()).toEqual([]);

    const b = await d.noBanco(1);
    expect([b.atividade.status, +b.atividade.iniciadaEm, +b.atividade.concluidaEm]).toEqual(["CONCLUIDA", +h.chegada, +h.conclusao]);
    expect([b.respostas.length, b.fotos.length, b.fotosOs.length, b.materiais.length, b.pausas.length, b.aceite.length]).toEqual([8, 10, 1, 1, 1, 1]);
    // A data volta uma vez só, mesmo com o envio repetido; a data prevista da OS acompanha
    expect(+b.atividade.dataAgendada).toBe(+h.chegada);
    expect(+(await d.prisma.ordemServico.findUnique({ where: { id: "os1" } })).previsaoConclusao).toBe(+h.chegada);
    const linhas = voltou(b);
    expect(linhas.map((x: any) => x.detalhes)).toEqual([`"Visita 1": de ${br(nova)} às 10:00 para ${br(h.chegada)} às 08:02. Iniciada sem sinal em ${br(h.chegada)} às 08:02, antes da remarcação.`]);
    expect(linhas[0].alteracoes.mudancas).toEqual([{ campo: "Data agendada", antes: `${br(nova)} às 10:00`, depois: `${br(h.chegada)} às 08:02` }]);
  });

  it("a visita sem hora marcada volta só com o dia", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(9, 30);
    const h = await d.visita(c, 4);
    await d.prisma.atividadeOs.update({ where: { id: "a4" }, data: { dataAgendada: new Date(d.sete + DIA + 5 * 3_600_000), semHorario: true } });
    d.hora(18, 30);
    c.rede = "boa";
    await c.subir();
    const b = await d.noBanco(4);
    expect([b.atividade.semHorario, +b.atividade.dataAgendada]).toEqual([true, d.sete + 5 * 3_600_000]);
    expect(voltou(b).map((x: any) => x.detalhes)).toEqual([expect.stringContaining(`de ${br(new Date(d.sete + DIA))} para ${br(h.chegada)}. Iniciada sem sinal`)]);
  });

  it("com sinal, a visita de outro dia segue sem 'Cheguei' nem início", async () => {
    const c = await d.celular("t1");
    await d.prisma.atividadeOs.update({ where: { id: "a2" }, data: { dataAgendada: new Date(d.sete + 2 * DIA) } });
    await c.gravar({ atividadeId: "a2", tipo: "avisoCliente", dados: { evento: "CHEGOU" } });
    await c.subir(1);
    expect(await c.recusadas()).toEqual([expect.stringContaining("só no dia dela")]);
    expect((await d.noBanco(2)).atividade.status).toBe("AGENDADA");
  });

  it("visita no dia certo: nenhuma linha a mais no histórico", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(13);
    await d.visita(c, 3);
    d.hora(18, 30);
    c.rede = "boa";
    await c.subir();
    const b = await d.noBanco(3);
    expect(voltou(b)).toEqual([]);
    expect(+b.atividade.dataAgendada).toBe(d.sete + 200 * 60_000);
  });
});
