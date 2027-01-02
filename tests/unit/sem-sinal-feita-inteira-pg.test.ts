/**
 * D-79, o dia sem sinal: o técnico fez a visita inteira no celular e, sem saber, o escritório a passou para outro. Se o
 * outro ainda não começou, a visita volta a quem fez e entra inteira; quem tinha entrado recebe o aviso. Antes, só o que
 * era dos equipamentos entrava: chegada, material e conclusão ficavam no celular, e a visita seguia aberta com o outro.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("feita_inteira", sessao);
const trocar = (n: number, tecnicoIds: string[]) => d.escritorio("PUT", "ordens/[id]/atividades/[atividadeId]", { id: `os${n}`, atividadeId: `a${n}` }, { tecnicoIds, responsavelId: tecnicoIds[0] ?? null, equipeId: null, equipeIds: [] });
const voltas = (b: any) => b.historico.filter((x: any) => x.acao === "Visita de volta a quem fez");
const avisos = (n: number) => d.prisma.pushEnvio.findMany({ where: { chave: { startsWith: `ja-feita:a${n}:` } }, select: { usuarioId: true, titulo: true } });

describe.skipIf(!URL_PG)("sem sinal: o técnico trocado que já fez a visita inteira", () => {
  beforeAll(async () => { await d.subir(); }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("o outro não começou: entra tudo como de quem fez, uma vez só, e o outro é avisado", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(8);
    const h = await d.visita(c, 1);
    d.hora(11);
    await trocar(1, ["t2"]);
    d.hora(18, 30);
    c.rede = "boa";
    // A resposta do primeiro envio se perde, e o resto sobe de uma em uma: a conclusão só chega no último envio
    c.roteiro = ["resposta-perdida"];
    await c.subir();
    expect(await c.recusadas()).toEqual([]);
    expect(await c.fila()).toEqual([]);

    const b = await d.noBanco(1);
    expect([b.atividade.tecnicoId, b.atividade.status]).toEqual(["t1", "CONCLUIDA"]);
    expect([+b.atividade.iniciadaEm, +b.atividade.concluidaEm]).toEqual([+h.chegada, +h.conclusao]);
    expect([b.respostas.length, b.fotos.length, b.fotosOs.length, b.materiais.length, b.pausas.length, b.avisos.length, b.aceite.length]).toEqual([8, 10, 1, 1, 1, 1, 1]);
    expect(voltas(b).map((x: any) => [x.usuario.nome, x.detalhes])).toEqual([["Técnico Um", `"Visita 1": feita inteira sem sinal por quem estava antes da troca. Sem início de Técnico Dois.`]]);
    expect(voltas(b)[0].alteracoes.mudancas).toEqual([{ campo: "Responsável", antes: "Técnico Dois", depois: "Técnico Um" }]);
    await vi.waitFor(async () => expect(await avisos(1)).toEqual([{ usuarioId: "uT2", titulo: "OS-0001 já foi feita" }]));
  }, 60_000);

  it("o sinal voltou no meio, e a chegada foi recusada: ao concluir, tudo sobe", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(9, 30);
    await d.visita(c, 2, { concluir: false });
    await trocar(2, ["t2"]);
    c.rede = "boa";
    await c.subir(2);
    expect((await c.recusadas())[0]).toContain("OS com outro técnico");
    expect((await d.noBanco(2)).atividade).toMatchObject({ tecnicoId: "t2", status: "AGENDADA" });

    d.passar(2);
    await c.gravar({ atividadeId: "a2", tipo: "concluir", dados: { resumo: "Visita 2 feita" } });
    await c.subir();
    expect(await c.recusadas()).toEqual([]);
    const b = await d.noBanco(2);
    expect([b.atividade.tecnicoId, b.atividade.status, b.materiais.length, voltas(b).length]).toEqual(["t1", "CONCLUIDA", 1, 1]);
  });

  it("trocado duas vezes, com ajudante: volta quem estava, e sai só quem entrou", async () => {
    await d.prisma.tecnico.create({ data: { id: "t3", empresaId: "e1", nome: "Técnico Três", cpf: "3", telefone: "3", email: "t3@ficticio.test", competencias: { connect: [{ id: "to1" }] } } });
    await trocar(3, ["t1", "t3"]);
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(11);
    await d.visita(c, 3);
    await trocar(3, ["t3"]);
    await trocar(3, ["t2"]);
    d.hora(18, 30);
    c.rede = "boa";
    await c.subir();
    const b = await d.noBanco(3);
    expect([b.atividade.tecnicoId, b.atividade.status]).toEqual(["t1", "CONCLUIDA"]);
    expect((await d.prisma.atividadeTecnico.findMany({ where: { atividadeId: "a3" } })).map((t: any) => t.tecnicoId)).toEqual(["t3"]);
    await vi.waitFor(async () => expect((await avisos(3)).map((a: any) => a.usuarioId)).toEqual(["uT2"]));
  });

  it("visita pela metade continua com quem entrou", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(13);
    await d.visita(c, 4, { concluir: false });
    await trocar(4, ["t2"]);
    c.rede = "boa";
    await c.subir(2);
    const b = await d.noBanco(4);
    expect([b.atividade.tecnicoId, b.atividade.status, b.fotos.length, voltas(b).length]).toEqual(["t2", "AGENDADA", 10, 0]);
  });
});
