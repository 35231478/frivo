"use client";

import { useSyncExternalStore } from "react";
import type { EstadoItemImportacao, TipoImportacaoIa } from "@/lib/financeiro/importacao-ia";

/**
 * A fila do Importar com ajuda da IA: os documentos enviados, a leitura de cada um e o que já foi lançado. Fica só na
 * memória desta aba, como o documento lido no chat (documento-pendente): nada vai para o armazenamento do navegador.
 * Recarregou a página, a fila some (o que foi lançado já está nas contas; o resto, basta enviar de novo).
 */
export interface ItemImportacao {
  id: string;
  tipo: TipoImportacaoIa;
  nome: string;
  estado: EstadoItemImportacao;
  erro?: string;
  /** A leitura completa da rota (LeituraReceitaCompleta ou LeituraCompleta, conforme o tipo) */
  leitura?: unknown;
  /** O arquivo enviado (a foto já reduzida): vai para a aba Anexo da Nova, quando o anexo aceita */
  arquivo: File | null;
}

let itens: readonly ItemImportacao[] = [];
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((o) => o());
const novoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function adicionarNaFila(tipo: TipoImportacaoIa, nome: string, arquivo: File | null): string {
  const id = novoId();
  itens = [...itens, { id, tipo, nome, estado: "lendo", arquivo }];
  avisar();
  return id;
}

export function atualizarNaFila(id: string, parcial: Partial<Omit<ItemImportacao, "id" | "tipo">>) {
  itens = itens.map((i) => (i.id === id ? { ...i, ...parcial } : i));
  avisar();
}

export function removerDaFila(id: string) {
  itens = itens.filter((i) => i.id !== id);
  avisar();
}

export const itemDaFila = (id: string | null | undefined): ItemImportacao | null => (id ? itens.find((i) => i.id === id) ?? null : null);

/** O Salvar da Nova marca o documento como lançado (a fila mostra "Lançado" e tira o Conferir) */
export const marcarLancado = (id: string | null | undefined) => { if (id && itemDaFila(id)) atualizarNaFila(id, { estado: "lancado" }); };

/** Para os testes: a fila vazia */
export const limparFila = () => { itens = []; avisar(); };

const assinar = (o: () => void) => { ouvintes.add(o); return () => { ouvintes.delete(o); }; };
const vazia: readonly ItemImportacao[] = [];

/** A fila de um tipo, atualizada a cada leitura */
export function useFilaImportacao(tipo: TipoImportacaoIa): readonly ItemImportacao[] {
  const todos = useSyncExternalStore(assinar, () => itens, () => vazia);
  return todos.filter((i) => i.tipo === tipo);
}
