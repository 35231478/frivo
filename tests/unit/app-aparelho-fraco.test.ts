// @vitest-environment happy-dom
/**
 * App do técnico no aparelho fraco (22/12): 45 equipamentos numa OS, 12 OS no dia, CPU 6 vezes mais lenta e 3G.
 * Medido no navegador antes da correção:
 *  - com 60 fotos esperando sinal, o Meu dia PARADO lia 21 MB do IndexedDB a cada 30 s (a fila inteira, com as fotos,
 *    duas vezes, e os 12 retratos), e a memória chegava a 72 MB ao voltar de uma OS (52 leituras de retrato);
 *  - fora da conversa, o contador do Chat perguntava ao servidor 10 vezes por minuto, o dia todo (o rádio do celular
 *    não descansa).
 * Prova:
 *  - a fila e os retratos saem da memória depois da 1ª leitura; gravar acerta a cópia sem reler as fotos já guardadas;
 *  - a cópia nunca fica velha: gravação deste objeto, de outro objeto do mesmo banco (outra aba) e leitura que começou
 *    antes de uma gravação;
 *  - o que sai da memória vem congelado nos testes (ninguém altera a cópia das outras telas);
 *  - só o contador assinando: o laço espera PAUSA_FUNDO_MS entre as perguntas; a conversa aberta corta a pausa e
 *    segue em tempo real; o contador da barra assina sem tempo real.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { LacoNovidades, PAUSA_FUNDO_MS, ouvirPushNaAba, type AmbienteLaco } from "@/lib/chat/novidades-cliente";
import { MENSAGEM_PUSH_ABA } from "@/lib/push/sw";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/tecnico/contexto", () => ({ useTecnico: () => ({ motor: {} }) }));

const FOTO = `data:image/jpeg;base64,${"A".repeat(2000)}`;
let n = 0;
const op = (atividadeId: string, extra: Partial<OperacaoFila> = {}): OperacaoFila => ({
  id: `op${++n}`, tipo: "foto", atividadeId, equipamentoId: "eqA", em: "2026-12-22T12:00:00.000Z", criadoEm: "2026-12-22T12:00:00.000Z",
  estado: "pendente", tentativas: 0, dados: { dataUrl: FOTO, momento: "ANTES", clientId: `foto${n}` }, ...extra,
} as OperacaoFila);
const retrato = (atividadeId: string, titulo = "Higienização"): RetratoAtividade => ({
  cartao: { atividadeId }, execucao: { atividade: { id: atividadeId, titulo }, equipamentos: [] },
} as unknown as RetratoAtividade);

/** Conta as leituras que chegam ao IndexedDB (cada uma desserializa tudo o que lê: as fotos da fila, os retratos) */
function contarLeituras() {
  const c = { get: 0, getAll: 0 };
  const get = IDBObjectStore.prototype.get;
  const getAll = IDBObjectStore.prototype.getAll;
  const getAllIndice = IDBIndex.prototype.getAll;
  const espioes = [
    vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (this: IDBObjectStore, q: IDBValidKey | IDBKeyRange) { c.get++; return get.call(this, q); }),
    vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(function (this: IDBObjectStore, ...a: []) { c.getAll++; return getAll.apply(this, a); }),
    vi.spyOn(IDBIndex.prototype, "getAll").mockImplementation(function (this: IDBIndex, q?: IDBValidKey | IDBKeyRange | null, k?: number) { if (this.objectStore.name === "fila" && this.objectStore.transaction.mode === "readonly") c.getAll++; return getAllIndice.call(this, q, k); }),
  ];
  return { c, zerar: () => { c.get = 0; c.getAll = 0; }, soltar: () => espioes.forEach((e) => e.mockRestore()) };
}

describe("banco do aparelho: fila e retratos na memória", () => {
  let banco: BancoTecnico;
  let espiao: ReturnType<typeof contarLeituras> | null = null;
  beforeEach(async () => {
    (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uFraco");
  });
  afterEach(() => { espiao?.soltar(); espiao = null; banco.fechar(); });

  it("60 fotos esperando sinal: a fila é lida do IndexedDB UMA vez; as telas seguintes (a de cada OS também) saem da memória", async () => {
    for (let i = 0; i < 60; i++) await banco.enfileirar(op(i % 2 ? "aA" : "aB"));
    const outro = await BancoTecnico.abrir("uFraco"); // o app aberto de novo: memória vazia
    espiao = contarLeituras();
    expect((await outro.fila()).length).toBe(60);
    expect(espiao.c.getAll).toBe(1);
    // o Meu dia (cada OS do dia), a chegada pelo GPS a cada 30 s, a próxima parada…: nenhuma volta ao IndexedDB
    for (let volta = 0; volta < 5; volta++) {
      expect((await outro.fila()).length).toBe(60);
      expect((await outro.filaDaAtividade("aA")).length).toBe(30);
      expect((await outro.filaDaAtividade("aB")).length).toBe(30);
    }
    expect(espiao.c.getAll).toBe(1);
    outro.fechar();
  });

  it("gravar acerta a cópia na hora, sem reler a fila (a 61ª foto não relê as 60); igual ao que está no IndexedDB", async () => {
    for (let i = 0; i < 3; i++) await banco.enfileirar(op("aA"));
    await banco.fila();
    espiao = contarLeituras();
    const nova = await banco.enfileirar(op("aA"));
    const [a, b, c] = await banco.fila();
    await banco.atualizar([{ ...a, estado: "erro", erro: "Recusada.", tentativas: 1 }, { ...b, estado: "enviada", enviadaEm: 5 }]);
    await banco.remover([c.seq!]);
    await banco.limparEnviadas("aA", 10);
    const naMemoria = await banco.fila();
    expect(espiao.c.getAll).toBe(0);
    expect(naMemoria.map((o) => [o.seq, o.estado])).toEqual([[a.seq, "erro"], [nova.seq, "pendente"]]);
    espiao.soltar(); espiao = null;
    const doBanco = await BancoTecnico.abrir("uFraco");
    expect(await doBanco.fila()).toEqual(naMemoria);
    doBanco.fechar();
  });

  it("o retrato novo tira da fila as já refletidas (na memória também); depois da sincronização, só ele é relido", async () => {
    for (const id of ["aA", "aB", "aC"]) await banco.guardarRetrato(retrato(id), 0);
    const ja = await banco.enfileirar(op("aA"));
    await banco.atualizar([{ ...ja, estado: "enviada", enviadaEm: 5 }]);
    const fica = await banco.enfileirar(op("aA"));
    expect((await banco.retratos()).length).toBe(3);
    expect((await banco.fila()).length).toBe(2);
    espiao = contarLeituras();
    await banco.retrato("aA"); await banco.retratos(); await banco.retrato("aB");
    expect(espiao.c).toEqual({ get: 0, getAll: 0 });
    await banco.guardarRetrato(retrato("aA", "Higienização (nova)"), 10);
    expect((await banco.fila()).map((o) => o.seq)).toEqual([fica.seq]);
    const todos = await banco.retratos();
    expect(todos.find((g) => g.atividadeId === "aA")!.retrato.execucao.atividade.titulo).toBe("Higienização (nova)");
    expect(todos.length).toBe(3);
    // só o retrato gravado voltou ao IndexedDB (não os outros do dia), e a fila não foi relida
    expect(espiao.c).toEqual({ get: 1, getAll: 0 });
    await banco.apagarRetrato("aB");
    expect(await banco.retrato("aB")).toBeNull();
    expect((await banco.retratos()).map((g) => g.atividadeId).sort()).toEqual(["aA", "aC"]);
  });

  it("outra aba (outro objeto do mesmo banco) grava: aqui a cópia é descartada e a próxima leitura traz o novo", async () => {
    await banco.enfileirar(op("aA"));
    await banco.guardarRetrato(retrato("aA"), 0);
    expect((await banco.fila()).length).toBe(1);
    expect((await banco.retrato("aA"))!.retrato.execucao.atividade.titulo).toBe("Higienização");
    const outraAba = await BancoTecnico.abrir("uFraco");
    await outraAba.enfileirar(op("aA"));
    await outraAba.guardarRetrato(retrato("aA", "Gravado na outra aba"), 0);
    await new Promise((r) => setTimeout(r, 30)); // o aviso do BroadcastChannel chega
    expect((await banco.fila()).length).toBe(2);
    expect((await banco.retrato("aA"))!.retrato.execucao.atividade.titulo).toBe("Gravado na outra aba");
    outraAba.fechar();
  });

  it("a leitura que começou ANTES de uma gravação não vira cópia (traria a fila de antes)", async () => {
    await banco.enfileirar(op("aA"));
    const antiga = banco.fila();
    await banco.enfileirar(op("aA"));
    expect((await antiga).length).toBe(1);
    expect((await banco.fila()).length).toBe(2);
    const retratoAntigo = banco.retrato("aZ");
    await banco.guardarRetrato(retrato("aZ"), 0);
    expect(await retratoAntigo).toBeNull();
    expect(await banco.retrato("aZ")).not.toBeNull();
  });

  it("o que sai da memória é compartilhado entre as telas: nos testes vem congelado (quem alterar quebra)", async () => {
    await banco.enfileirar(op("aA"));
    await banco.guardarRetrato(retrato("aA"), 0);
    const [o] = await banco.fila();
    const g = (await banco.retrato("aA"))!;
    expect(() => { (o as any).estado = "enviada"; }).toThrow();
    expect(() => { ((o as any).dados as any).dataUrl = "x"; }).toThrow();
    expect(() => { (g.retrato.execucao.atividade as any).titulo = "x"; }).toThrow();
    // a lista em si é de quem pediu (ordenar não mexe na das outras telas)
    const l = await banco.fila();
    l.push(o);
    expect((await banco.fila()).length).toBe(1);
  });
});

describe("tempo real do chat: o contador da barra deixa o rádio descansar", () => {
  function ambiente() {
    const pedidos: string[] = [];
    const sonos: number[] = [];
    const acordes: (() => void)[] = [];
    let marca = 1;
    const amb: AmbienteLaco = {
      fetch: vi.fn(async (url: any) => {
        pedidos.push(String(url));
        return new Response(JSON.stringify({ marca: `${marca}.0`, mudou: false, naoLidas: 0 }), { status: 200 });
      }) as any,
      escondida: () => false,
      aoAparecer: () => () => {},
      // a pausa de fundo "dorme" até alguém acordar o laço (ou o teste soltar)
      dormir: (ms) => { sonos.push(ms); return ms === PAUSA_FUNDO_MS ? new Promise<void>((r) => acordes.push(r)) : new Promise<void>((r) => setTimeout(r, 0)); },
      agora: () => 0,
    };
    return { amb, pedidos, sonos, soltarPausa: () => acordes.splice(0).forEach((r) => r()), mudar: () => { marca += 1; } };
  }
  const tiques = async (k = 8) => { for (let i = 0; i < k; i++) await new Promise((r) => setTimeout(r, 0)); };

  it("só o contador: depois da 1ª resposta, espera PAUSA_FUNDO_MS entre as perguntas (antes, uma atrás da outra)", async () => {
    expect(PAUSA_FUNDO_MS).toBeGreaterThanOrEqual(30_000);
    const a = ambiente();
    const laco = new LacoNovidades("/api/tecnico/conversas/novidades", a.amb);
    const recebidas: number[] = [];
    laco.assinar((r) => recebidas.push(r.naoLidas ?? -1), false);
    await tiques();
    // a 1ª (sem marca) e a 2ª (com a marca); aí para na pausa
    expect(a.pedidos.length).toBe(2);
    expect(a.sonos).toContain(PAUSA_FUNDO_MS);
    await tiques();
    expect(a.pedidos.length).toBe(2);
    a.soltarPausa();
    await tiques();
    expect(a.pedidos.length).toBe(3);
    expect(recebidas).toEqual([0]);
    laco.parar(); a.soltarPausa();
  });

  it("a conversa abre durante a pausa: pergunta na hora e segue em tempo real; fechou, volta à pausa", async () => {
    const a = ambiente();
    const laco = new LacoNovidades("/x", a.amb);
    laco.assinar(() => {}, false);
    await tiques();
    expect(a.pedidos.length).toBe(2);
    const sairConversa = laco.assinar(() => {});
    await tiques(4);
    // tempo real: as perguntas seguem (cada resposta rápida sem mudança espera só PAUSA_MINIMA_MS)
    expect(a.pedidos.length).toBeGreaterThan(4);
    sairConversa();
    await tiques(4);
    const parado = a.pedidos.length;
    await tiques();
    expect(a.pedidos.length).toBe(parado);
    laco.parar(); a.soltarPausa();
  });

  it("o push que chega com o app aberto (aviso do service worker) faz perguntar na hora; outra mensagem não", () => {
    const sw = new EventTarget();
    const perguntas: number[] = [];
    const parar = ouvirPushNaAba(() => perguntas.push(1), sw);
    sw.dispatchEvent(new MessageEvent("message", { data: { tipo: "outra" } }));
    sw.dispatchEvent(new MessageEvent("message", { data: "frivo:push" }));
    expect(perguntas.length).toBe(0);
    sw.dispatchEvent(new MessageEvent("message", { data: { tipo: MENSAGEM_PUSH_ABA } }));
    expect(perguntas.length).toBe(1);
    parar();
    sw.dispatchEvent(new MessageEvent("message", { data: { tipo: MENSAGEM_PUSH_ABA } }));
    expect(perguntas.length).toBe(1);
    // sem service worker (navegador sem suporte): não quebra
    expect(() => ouvirPushNaAba(() => {}, undefined)()).not.toThrow();
  });

  it("o contador da barra do app assina SEM tempo real (a conversa usa o padrão, com tempo real)", async () => {
    const assinar = vi.spyOn(LacoNovidades.prototype, "assinar").mockImplementation(() => () => {});
    const { useNaoLidasChat } = await import("@/components/tecnico/chat-nao-lidas");
    function Barra() { useNaoLidasChat(); return null; }
    const el = document.createElement("div");
    const raiz = createRoot(el);
    await act(async () => { raiz.render(createElement(Barra)); });
    expect(assinar).toHaveBeenCalledTimes(1);
    expect(assinar.mock.calls[0][1]).toBe(false);
    await act(async () => { raiz.unmount(); });
    assinar.mockRestore();
  });
});
