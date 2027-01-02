/**
 * O dia sem sinal: o escritório edita o checklist do tipo com a visita já no celular. O técnico respondeu tudo o que o
 * aparelho mostrava. Antes, o item novo impedia a conclusão ("Para concluir, falta: … foto em “Fixação do suporte”") e a
 * resposta do item retirado voltava recusada, e cada uma segurava o que vinha depois dela no celular.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { FOTO, diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("checklist_mudou", sessao);

describe.skipIf(!URL_PG)("sem sinal: o checklist editado com a visita no celular", () => {
  let b: Awaited<ReturnType<typeof d.noBanco>>, c: Awaited<ReturnType<typeof d.celular>>;
  beforeAll(async () => {
    await d.subir();
    // O banco carimba com o relógio de verdade: aqui o dia é simulado, e a hora de cada mudança é dita
    await d.prisma.checklistTipoItem.updateMany({ data: { criadoEm: d.hora(6, 30), atualizadoEm: d.hora(6, 30) } });
    c = await d.celular("t1");
    d.hora(7);
    for (const n of [1, 2]) await c.motor.baixarRetrato(`a${n}`);
    const { tudoNormalNoEquipamento, estadoDaAtividade } = await import("@/lib/tecnico/offline/estado");
    c.rede = "sem-sinal";

    // 10:00: sai "Serpentina limpa", entra "Fixação do suporte" com foto, e "Limpeza dos filtros" passa a pedir observação
    d.hora(10);
    const tela = await d.escritorio("GET", "tipos-equipamento/[id]/checklist", { id: "te1" });
    const campos = ({ id, texto, pedirFoto, pedirObservacao, tipoResposta, unidade, grandeza, valorMin, valorMax }: any) => ({ id, texto, pedirFoto, pedirObservacao, tipoResposta, unidade, grandeza, valorMin, valorMax });
    await d.escritorio("PUT", "tipos-equipamento/[id]/checklist", { id: "te1" }, { itens: [
      ...tela.itens.filter((i: any) => i.id !== "serpentina").map(campos).map((i: any) => (i.id === "filtro" ? { ...i, pedirObservacao: true } : i)),
      { texto: "Fixação do suporte", pedirFoto: true, pedirObservacao: false, tipoResposta: "OK_ATENCAO_NA" },
    ] });

    await d.prisma.checklistTipoItem.updateMany({ where: { texto: "Fixação do suporte" }, data: { criadoEm: d.hora(10) } });
    await d.prisma.checklistTipoItem.updateMany({ where: { texto: { in: ["Fixação do suporte", "Limpeza dos filtros"] } }, data: { atualizadoEm: d.hora(10) } });

    // 14:00: a visita inteira, com o que o celular mostra (o "Tudo normal" leva os itens que marcou, como a tela faz)
    d.hora(14);
    const gravar = async (...ops: any[]) => {
      for (const o of ops) {
        if (o.tipo !== "tudoOk") { await c.gravar(o); continue; }
        const x = estadoDaAtividade((await c.banco.retrato(o.atividadeId)).retrato, await c.banco.filaDaAtividade(o.atividadeId));
        await c.gravar({ ...o, itens: tudoNormalNoEquipamento(x.equipamentos.find((e) => e.equipamento.id === o.equipamentoId)!).marcados });
      }
    };
    await d.visita({ gravar }, 1);
    d.hora(18, 30);
    c.rede = "boa";
    c.roteiro = ["resposta-perdida"];
    await c.subir();
    b = await d.noBanco(1);
  }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("tudo sobe, a visita e a OS concluem", async () => {
    expect(await c.recusadas()).toEqual([]);
    expect(await c.fila()).toEqual([]);
    expect([b.atividade.status, b.fotos.length, b.aceite.length]).toEqual(["CONCLUIDA", 10, 1]);
    expect((await d.prisma.ordemServico.findUnique({ where: { id: "os1" } })).status).toBe("CONCLUIDA");
  });

  it("o item retirado guarda a resposta; o item novo, que ninguém viu, não sai como OK", async () => {
    const itens = (eq: string) => b.respostas.filter((r: any) => r.equipamentoId === eq).map((r: any) => r.itemId);
    for (const eq of ["eq1A", "eq1B"]) expect(itens(eq)).toEqual(["dreno", "filtro", "insuflamento", "serpentina"]);
  });

  it("o histórico da OS diz o que ficou sem resposta", () => {
    expect(b.historico.filter((x: any) => x.acao === "Checklist alterado durante a visita").map((x: any) => x.detalhes))
      .toEqual(['"Visita 1": a visita já estava no celular. Sem resposta: Fixação do suporte.']);
  });

  it("o que o aparelho mostrava continua obrigatório, e a OS não conclui pelo escritório sem o checklist", async () => {
    await c.motor.baixarRetrato("a2");
    await c.gravar({ atividadeId: "a2", tipo: "iniciar" }, { atividadeId: "a2", tipo: "resposta", equipamentoId: "eq2A", itemId: "filtro", dados: { status: "OK", observacao: "Limpo" } },
      ...["ANTES", "DEPOIS"].map((momento) => ({ atividadeId: "a2", tipo: "foto", equipamentoId: "eq2A", dados: { dataUrl: FOTO, clientId: `foto-a2-${momento}`, momento } })), { atividadeId: "a2", tipo: "concluir", dados: {} });
    await c.subir(1);
    const r = await c.recusadas();
    expect(r).toHaveLength(1);
    expect(r[0]).toContain("Dreno desobstruído");
    expect(r[0]).toContain("Fixação do suporte");
    const { responderItem } = await import("@/lib/execucao/acoes");
    const { carregarContexto } = await import("@/lib/execucao/contexto");
    const ctx = await carregarContexto({ empresaId: "e1", usuarioId: "uE", escopo: { restrito: false, tecnicoId: null } } as any, "a2", { equipamentoId: "eq2A", canal: "escritorio" });
    if (!ctx.ok) throw new Error(ctx.erro);
    expect(await responderItem(ctx, "serpentina", { status: "OK" })).toMatchObject({ ok: false, status: 400 });
  });
});
