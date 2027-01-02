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
const br = (x: Date) => x.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

describe.skipIf(!URL_PG)("sem sinal: a visita remarcada depois de feita", () => {
  beforeAll(async () => { await d.subir(); }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("entra inteira; a data do escritório fica, e o histórico explica", async () => {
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
    expect(+b.atividade.dataAgendada).toBe(+nova);
    const linhas = b.historico.filter((x: any) => x.acao === "Visita iniciada antes da data remarcada").map((x: any) => x.detalhes);
    expect(linhas).toEqual([`"Visita 1": iniciada sem sinal em ${br(h.chegada)} às 08:02. A data agendada é ${br(nova)}.`]);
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
    expect((await d.noBanco(3)).historico.filter((x: any) => /remarcada/.test(x.acao))).toEqual([]);
  });
});
