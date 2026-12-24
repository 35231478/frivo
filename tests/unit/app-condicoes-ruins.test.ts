// @vitest-environment happy-dom
/**
 * App do técnico — CONDIÇÕES RUINS (24/12, antes da equipe de verdade em janeiro): bateria que acaba de uma vez,
 * aplicativo fechado pelo sistema no meio do formulário, sem espaço. O que o técnico fez não some.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

let banco: BancoTecnico;
beforeEach(async () => {
  (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  banco = await BancoTecnico.abrir("uCondicoes");
});

describe("bateria que acaba de uma vez", () => {
  const abertas = async (acao: () => Promise<unknown>) => {
    const espia = vi.spyOn(IDBDatabase.prototype, "transaction");
    try { await acao(); return espia.mock.calls.map((c) => [c[0], (c[2] as IDBTransactionOptions | undefined)?.durability]); } finally { espia.mockRestore(); }
  };
  it("a gravação do técnico só vale depois de ir para o disco; a foto da câmera rápida também", async () => {
    const op = { id: "o1", tipo: "resposta", atividadeId: "a1", dados: {}, em: "", criadoEm: "", estado: "pendente", tentativas: 0 } as unknown as OperacaoFila;
    expect(await abertas(() => banco.enfileirar(op))).toEqual([["fila", "strict"]]);
    expect(await abertas(() => banco.gravar("rapida-foto:1", { x: 1 }))).toEqual([["dados", "strict"]]);
  });
  it("a cópia do que está no servidor não espera o disco (abrir o Meu dia não fica mais lento)", async () => {
    expect(await abertas(() => banco.gravar("meuDia", {}))).toEqual([["dados", undefined]]);
  });
});
