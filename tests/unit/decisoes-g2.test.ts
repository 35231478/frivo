/**
 * Decisões N5, N6 e N11 do app do técnico — a fila do aparelho (regras puras e o motor real com o banco do aparelho):
 *  - o motor tem UM jeito de retirar o que ainda não subiu (`retirarPendentes`): o que está no lote em envio, o que já
 *    subiu e o que saiu num envio sem resposta (o servidor pode ter aplicado) não saem — e o laço de envio que já tinha
 *    lido a fila não manda o que foi retirado no meio;
 *  - N5: a mensagem "Enviando…" (pendente) se acha na fila; a recusada tem o "Descartar" dela;
 *  - N6: desfazer o cadastro em campo — o que depende do equipamento, o plano (aparelho × servidor), quem cadastrou (o
 *    histórico da OS) e a tela (o equipamento sai na hora; a recusa o traz de volta);
 *  - N11: a assinatura do cliente se refaz só enquanto nenhuma subiu.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { CHAVE_ENVIOS_INCERTOS, MotorSync } from "@/lib/tecnico/offline/motor";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { mensagemPendenteNaFila } from "@/lib/tecnico/chat";
import { aceitesParaRefazer } from "@/lib/os/aceite";
import {
  MSG_VINCULO_COM_EXECUCAO, cadastroNaFila, gravacoesDoEquipamento, planoDesfazer, podeDesfazerCadastro, quemCadastrou, textoConfirmarDesfazer,
} from "@/lib/tecnico/desfazer-cadastro";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
let n = 0;
const abrirBanco = () => BancoTecnico.abrir(`g2-${++n}`, new IDBFactory());

/* ═════════════ o motor: retirar o que ainda não subiu ═════════════ */

function servidor() {
  const s = {
    online: true,
    lotes: [] as string[][],
    /** Próximas respostas do envio: "413" (envio grande demais), "rede" (cai), "segurar" (só responde quando soltar) */
    roteiro: [] as ("413" | "rede" | "segurar" | "recusar")[],
    soltar: null as null | (() => void),
    chamou: null as null | (() => void),
    fetch: vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
      if (!s.online) throw new TypeError("Failed to fetch");
      if (url !== "/api/tecnico/sync") return json({}, 404);
      const { operacoes } = JSON.parse(String(init!.body)) as { operacoes: { id: string }[] };
      s.lotes.push(operacoes.map((o) => o.id));
      const passo = s.roteiro.shift();
      const ok = () => json({ resultados: operacoes.map((o) => ({ id: o.id, ok: true, status: 200 })) });
      if (passo === "413") return json({ erro: "grande" }, 413);
      if (passo === "rede") throw new TypeError("Failed to fetch");
      if (passo === "recusar") return json({ resultados: operacoes.map((o) => ({ id: o.id, ok: false, status: 422, erro: "Recusada." })) });
      if (passo === "segurar") return new Promise<Response>((r) => { s.soltar = () => r(ok()); s.chamou?.(); });
      return ok();
    }),
  };
  return s;
}
const motorDe = (banco: BancoTecnico, s: ReturnType<typeof servidor>) => new MotorSync(banco, { fetch: s.fetch as unknown as typeof fetch, online: () => s.online });

describe("o motor retira só o que ainda não subiu (N5/N6/N11)", () => {
  it("pendente sai (tudo ou nada); a que já subiu não sai", async () => {
    const s = servidor(); s.online = false;
    const banco = await abrirBanco();
    const m = motorDe(banco, s);
    const [a, b] = await m.registrar([{ tipo: "iniciar", atividadeId: "aA" }, { tipo: "iniciar", atividadeId: "aB" }]);
    expect(await m.retirarPendentes([a.seq!, 999])).toBe(false); // uma não existe: nada sai
    expect((await banco.fila()).length).toBe(2);
    expect(await m.retirarPendentes([a.seq!])).toBe(true);
    expect((await banco.fila()).map((o) => o.id)).toEqual([b.id]);
    expect(m.atual.pendentes).toBe(1);
    s.online = true;
    await m.sincronizar(true);
    expect((await banco.fila()).find((o) => o.id === b.id)?.estado).toBe("enviada");
    expect(await m.retirarPendentes([b.seq!])).toBe(false);
    expect(s.lotes.flat()).toEqual([b.id]); // a retirada nunca subiu
    banco.fechar();
  });

  it("a do lote EM ENVIO não sai; a que esperava o próximo lote sai e o laço (que já tinha lido a fila) não a manda", async () => {
    const s = servidor(); s.online = false;
    const banco = await abrirBanco();
    const m = motorDe(banco, s);
    const [a, b] = await m.registrar([{ tipo: "iniciar", atividadeId: "aA" }, { tipo: "iniciar", atividadeId: "aB" }]);
    // 413: daí em diante, uma gravação por envio
    s.online = true; s.roteiro = ["413", "segurar"];
    await m.sincronizar(true);
    expect(s.lotes).toEqual([[a.id, b.id]]);
    const chamou = new Promise<void>((ok) => { s.chamou = ok; });
    const rodada = m.sincronizar(true);
    await chamou; // o 1º lote (só a) está no ar; b espera o próximo lote desta MESMA rodada
    expect(s.lotes.at(-1)).toEqual([a.id]);
    expect(await m.retirarPendentes([a.seq!])).toBe(false);
    expect(await m.retirarPendentes([b.seq!])).toBe(true);
    s.soltar!();
    await rodada;
    expect(s.lotes.slice(1).flat()).toEqual([a.id]); // b nunca foi enviada
    expect((await banco.fila()).map((o) => [o.id, o.estado])).toEqual([[a.id, "enviada"]]);
    banco.fechar();
  });

  it("saiu num envio SEM resposta (rede caiu): não sai — nem depois de reabrir o app; com o resultado dela, sai", async () => {
    const s = servidor();
    const banco = await abrirBanco();
    const m = motorDe(banco, s);
    s.online = false;
    const [a] = await m.registrar([{ tipo: "iniciar", atividadeId: "aA" }]);
    s.online = true; s.roteiro = ["rede"];
    await m.sincronizar(true);
    expect((await banco.fila())[0].estado).toBe("pendente");
    expect(await m.retirarPendentes([a.seq!])).toBe(false);
    expect(await banco.ler<string[]>(CHAVE_ENVIOS_INCERTOS)).toEqual([a.id]);
    // O app fechou e abriu: a dúvida ficou guardada no aparelho
    const m2 = motorDe(banco, s);
    expect(await m2.retirarPendentes([a.seq!])).toBe(false);
    // O servidor respondeu por ela (recusou): não chegou — agora sai
    s.roteiro = ["recusar"];
    await m2.sincronizar(true);
    expect((await banco.fila())[0].estado).toBe("erro");
    expect(await m2.retirarPendentes([a.seq!])).toBe(true);
    expect(await banco.fila()).toEqual([]);
    banco.fechar();
  });

  it("envio recusado por inteiro (4xx): o servidor não aplicou — sai", async () => {
    const s = servidor(); s.online = false;
    const banco = await abrirBanco();
    const m = motorDe(banco, s);
    const [a] = await m.registrar([{ tipo: "iniciar", atividadeId: "aA" }]);
    s.online = true; s.roteiro = ["413"];
    await m.sincronizar(true);
    expect(await m.retirarPendentes([a.seq!])).toBe(true);
    banco.fechar();
  });
});

/* ═════════════ N5: a mensagem pendente ═════════════ */

const op = (x: Partial<OperacaoFila> & { seq: number; tipo: OperacaoFila["tipo"] }): OperacaoFila =>
  ({ id: `o${x.seq}`, atividadeId: "aA", criadoEm: "2026-12-05T12:00:00.000Z", estado: "pendente", tentativas: 0, dados: {}, ...x }) as unknown as OperacaoFila;

describe("N5: a mensagem ainda 'Enviando…' se acha na fila", () => {
  it("só a pendente (a recusada tem o Descartar; a que subiu não se cancela)", () => {
    const fila = [
      op({ seq: 1, tipo: "comentario", dados: { clientId: "c1", texto: "Oi" } as any }),
      op({ seq: 2, tipo: "comentario", estado: "erro", dados: { clientId: "c2", texto: "x" } as any }),
      op({ seq: 3, tipo: "comentario", estado: "enviada", dados: { clientId: "c3", texto: "y" } as any }),
    ];
    expect(mensagemPendenteNaFila(fila, "c1")?.seq).toBe(1);
    expect(mensagemPendenteNaFila(fila, "c2")).toBeNull();
    expect(mensagemPendenteNaFila(fila, "c3")).toBeNull();
    expect(mensagemPendenteNaFila(fila, "nada")).toBeNull();
  });
});

/* ═════════════ N11: refazer a assinatura ═════════════ */

describe("N11: a assinatura se refaz só enquanto nenhuma subiu", () => {
  it("pendente ou recusada: refaz; uma que subiu: não (o servidor mantém a primeira)", () => {
    const pend = op({ seq: 4, tipo: "aceite" });
    expect(aceitesParaRefazer([pend, op({ seq: 5, tipo: "concluir" })], "aA")).toEqual([pend]);
    expect(aceitesParaRefazer([op({ seq: 4, tipo: "aceite", estado: "erro" })], "aA")).toHaveLength(1);
    expect(aceitesParaRefazer([op({ seq: 3, tipo: "aceite", estado: "enviada" }), pend], "aA")).toEqual([]);
    expect(aceitesParaRefazer([pend], "outra")).toEqual([]);
  });
});

/* ═════════════ N6: desfazer o cadastro em campo ═════════════ */

const E = "11111111-1111-4111-8111-111111111111";
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, extra: Record<string, unknown> = {}) => ({
  vinculoId: `v-${id}`, feito: false, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false,
  equipamento: { id, titulo: `Equip ${id}`, descricao: "", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null },
  ...extra,
});
function retrato(equipamentos: unknown[] = [], status = "EM_ANDAMENTO"): RetratoAtividade {
  return {
    cartao: { atividadeId: "aA", osId: "osA", osNumero: "OS-1" } as any,
    execucao: {
      atividade: { id: "aA", titulo: "Preventiva", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "EM_EXECUCAO", clienteId: "c1", unidadeId: "un1" },
      bloqueada: status === "CONCLUIDA", equipamentos, adicionais: [], fotosServico: [],
      conclusao: { ok: false, semEquipamento: true, dispensa: null, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null },
    },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: { unidadeId: "un1", tipos: [], setores: [], ambientes: [] }, geradoEm: "2026-12-05T12:00:00.000Z",
  } as unknown as RetratoAtividade;
}

describe("N6: o que depende do equipamento cadastrado", () => {
  const fila = [
    op({ seq: 1, tipo: "cadastrarEquipamento", dados: { id: E, tipo: "AR_CONDICIONADO_SPLIT" } as any }),
    op({ seq: 2, tipo: "resposta", equipamentoId: E, itemId: "i1", dados: { status: "OK" } } as any),
    op({ seq: 3, tipo: "foto", equipamentoId: E, dados: { dataUrl: "data:x", clientId: "f1" } } as any),
    op({ seq: 4, tipo: "fotoLegenda", dados: { clientId: "f1", legenda: "Antes" } as any }),
    op({ seq: 5, tipo: "fotoOs", dados: { dataUrl: "data:x", equipamentoId: E, legenda: "Placa", clientId: "g1" } as any }),
    op({ seq: 6, tipo: "fotoOsRemover", dados: { clientId: "g1" } as any }),
    op({ seq: 7, tipo: "resposta", equipamentoId: "outro", itemId: "i1", dados: { status: "OK" } } as any),
    op({ seq: 8, tipo: "comentario", dados: { clientId: "m1", texto: "Foto", equipamentoId: E } as any }),
    op({ seq: 9, tipo: "material", dados: { clientId: "mt1", quantidade: 1, equipamentoId: E } as any }),
    op({ seq: 10, tipo: "materialRemover", dados: { clientId: "mt1" } as any }),
    op({ seq: 11, tipo: "fotoLegenda", dados: { clientId: "outraFoto", legenda: "x" } as any }),
    op({ seq: 12, tipo: "equipamento", equipamentoId: E, estado: "enviada", dados: { feito: true } } as any),
  ];

  it("as gravações dele (e as que seguem essas pelo id do aparelho) saem; a mensagem do chat, a de outro equipamento e a que subiu ficam", () => {
    expect(gravacoesDoEquipamento(fila, "aA", E).map((o) => o.seq)).toEqual([2, 3, 4, 5, 6, 9, 10]);
    expect(cadastroNaFila(fila, "aA", E)?.seq).toBe(1);
    expect(cadastroNaFila(fila, "aB", E)).toBeNull();
  });

  it("plano: ainda no aparelho, sai o cadastro com o que depende dele; já no servidor, a operação de desfazer (as dependentes saem antes)", () => {
    const naFila = fila.filter((o) => o.seq !== 12);
    const r = retrato([]);
    const p = planoDesfazer(r, naFila, E);
    expect(p).toEqual({ ok: true, onde: "aparelho", retirar: [1, 2, 3, 4, 5, 6, 9, 10], gravacoes: 7 });
    expect(textoConfirmarDesfazer(p as any)).toContain("As 7 gravações feitas nele neste aparelho saem junto.");
    // Já subiu (o cadastro não está mais na fila; o retrato traz o equipamento, dele)
    const r2 = retrato([equip(E, { cadastradoPorMim: true })]);
    expect(planoDesfazer(r2, [op({ seq: 20, tipo: "resposta", equipamentoId: E, itemId: "i1", dados: { status: "OK" } } as any)], E))
      .toEqual({ ok: true, onde: "servidor", retirar: [20], gravacoes: 1 });
    // O servidor já tem checklist dele nesta atividade (ou a gravação já subiu): a regra do escritório segura
    const r3 = retrato([equip(E, { cadastradoPorMim: true, respostas: { i1: { status: "OK" } } })]);
    expect(planoDesfazer(r3, [], E)).toEqual({ ok: false, motivo: MSG_VINCULO_COM_EXECUCAO });
    expect(planoDesfazer(r2, [fila[11]], E)).toEqual({ ok: false, motivo: MSG_VINCULO_COM_EXECUCAO });
  });

  it("quem oferece: o cadastro dele (na fila ou pelo sinal do retrato), antes de concluir", () => {
    const r = retrato([equip(E, { cadastradoPorMim: true }), equip("eqOutro")]);
    const x = estadoDaAtividade(r, []);
    expect(podeDesfazerCadastro(x, [], E)).toBe(true);
    expect(podeDesfazerCadastro(x, [], "eqOutro")).toBe(false);
    // Concluída (no aparelho também): não
    const concluida = estadoDaAtividade(r, [op({ seq: 30, tipo: "concluir", dados: {} as any })]);
    expect(podeDesfazerCadastro(concluida, [], E)).toBe(false);
    expect(podeDesfazerCadastro(estadoDaAtividade(retrato([equip(E, { cadastradoPorMim: true })], "CONCLUIDA"), []), [], E)).toBe(false);
    // Cadastrado neste aparelho, ainda na fila
    const x2 = estadoDaAtividade(r, [fila[0]]);
    expect(podeDesfazerCadastro({ ...x2, equipamentos: [...x2.equipamentos, equip("eqNovo") as any] }, [op({ seq: 1, tipo: "cadastrarEquipamento", dados: { id: "eqNovo" } as any })], "eqNovo")).toBe(true);
  });

  it("quem cadastrou: o histórico da OS no instante do cadastro (de uma pessoa só)", () => {
    const t = new Date("2026-12-05T12:00:00.000Z");
    const h = (usuarioId: string, ms: number) => ({ usuarioId, criadoEm: new Date(t.getTime() + ms) });
    expect(quemCadastrou(t, [h("uT", 800)])).toBe("uT");
    expect(quemCadastrou(t, [h("uT", 800), h("uT", 5_000)])).toBe("uT");
    expect(quemCadastrou(t, [h("uT", 800), h("uX", 2_000)])).toBeNull(); // dois cadastros ao mesmo tempo: não dá para saber
    expect(quemCadastrou(t, [h("uT", 10 * 60_000)])).toBeUndefined(); // longe: não é deste equipamento
    expect(quemCadastrou(t, [])).toBeUndefined();
  });

  it("a tela: desfazer (pendente ou já enviada) tira o equipamento na hora; RECUSADO, ele volta — e não trava a OS", () => {
    const r = retrato([equip(E, { cadastradoPorMim: true }), equip("eqOutro")]);
    const desfazer = (estado: OperacaoFila["estado"]) => op({ seq: 40, tipo: "desfazerCadastroEquipamento", estado, dados: { equipamentoId: E } as any });
    expect(estadoDaAtividade(r, [desfazer("pendente")]).equipamentos.map((e) => e.equipamento.id)).toEqual(["eqOutro"]);
    expect(estadoDaAtividade(r, [desfazer("enviada")]).equipamentos.map((e) => e.equipamento.id)).toEqual(["eqOutro"]);
    expect(estadoDaAtividade(r, [desfazer("erro")]).equipamentos.map((e) => e.equipamento.id)).toEqual([E, "eqOutro"]);
    expect(NAO_TRAVAM.has("desfazerCadastroEquipamento")).toBe(true);
  });
});
