/**
 * O dia sem sinal: o técnico fez a visita inteira no celular e, antes de subir qualquer coisa, o escritório a passou para
 * outro, que já começou. As fotos, as respostas e as medições dele entram; o resto volta dizendo por quê. Antes, tudo
 * voltava com "não está atribuída", como se a visita nunca tivesse sido dele: a regra só reconhecia quem já tinha enviado alguma coisa.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("trocado", sessao);
const trocar = (n: number, tecnicoIds: string[]) => d.escritorio("PUT", "ordens/[id]/atividades/[atividadeId]", { id: `os${n}`, atividadeId: `a${n}` }, { tecnicoIds, responsavelId: tecnicoIds[0], equipeId: null, equipeIds: [] });

describe.skipIf(!URL_PG)("sem sinal: o técnico trocado antes do primeiro envio", () => {
  beforeAll(async () => { await d.subir(); }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("o outro já começou: fotos, respostas e medições entram; o resto fica no celular com o motivo", async () => {
    const c = await d.celular("t1");
    c.rede = "sem-sinal";
    d.hora(8);
    await d.visita(c, 1);
    d.hora(11);
    await trocar(1, ["t2"]);
    // O outro já chegou: a visita é dele (sem isto, ela volta a quem fez: sem-sinal-feita-inteira-pg)
    const outro = await d.celular("t2");
    await outro.gravar({ atividadeId: "a1", tipo: "avisoCliente", dados: { evento: "CHEGOU" } });
    await outro.subir();
    d.hora(18, 30);
    c.rede = "boa";
    await c.subir();

    const b = await d.noBanco(1);
    expect([b.respostas.length, b.fotos.length, b.fotosOs.length]).toEqual([8, 10, 1]);
    expect(b.respostas.every((r: any) => r.respondidoPorId === "uT")).toBe(true);
    expect(b.vinculos.map((v: any) => v.situacao)).toEqual(["FUNCIONANDO", "FUNCIONANDO"]);
    // A visita é do técnico novo: a situação dela não muda, e o que não entrou diz por quê
    expect([b.atividade.status, b.atividade.tecnicoId, b.materiais.length]).toEqual(["EM_ANDAMENTO", "t2", 0]);
    const recusadas = await c.recusadas();
    expect(recusadas.length).toBeGreaterThan(0);
    expect(recusadas.every((r) => /OS com outro técnico: .+ não entra mais\. Fotos, respostas e medições entram\./.test(r))).toBe(true);
  });

  it("quem nunca esteve na visita continua sem gravar nela", async () => {
    const { processarLote } = await import("@/lib/tecnico/sync");
    const ator = { empresaId: "e1", usuarioId: "uT2", escopo: { restrito: true, tecnicoId: "t2" } } as any;
    const op = () => ({ id: randomUUID(), em: new Date().toISOString(), atividadeId: "a2", tipo: "resposta", equipamentoId: "eq2A", itemId: "filtro", dados: { status: "OK" } });
    expect((await processarLote(ator, [op()], {}))[0]).toMatchObject({ ok: false, status: 403 });
    // Passou três dias da troca: também não
    await trocar(2, ["t2"]);
    await trocar(2, ["t1"]);
    expect((await processarLote(ator, [op()], {}))[0]).toMatchObject({ ok: true });
    d.hora(18, 30, 4);
    expect((await processarLote(ator, [op()], {}))[0]).toMatchObject({ ok: false, status: 403 });
  });
});
