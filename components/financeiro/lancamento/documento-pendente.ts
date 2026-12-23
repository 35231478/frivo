"use client";

import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";

/**
 * FRIVO IA, FASE 2 (PR4): o documento lido no chat, à espera da Nova despesa. Fica só na memória desta aba (nada vai
 * para o servidor nem para o armazenamento do navegador): o chat guarda a leitura e o arquivo, o "Abrir na Nova
 * despesa" leva o id na URL e a Nova despesa abre preenchida. Recarregou a página: o documento não está mais aqui e a
 * Nova abre em branco (basta ler de novo).
 */
/** `leitura` null: o arquivo compartilhado do celular que não foi lido; vai só no Anexo */
export interface DocumentoPendente { leitura: LeituraCompleta | null; arquivo: File | null }

/** Os últimos lidos (a conversa pode ter vários; o mais antigo sai) */
export const MAX_PENDENTES = 5;

const pendentes = new Map<string, DocumentoPendente>();

const novoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function guardarDocumento(leitura: LeituraCompleta | null, arquivo: File | null): string {
  const id = novoId();
  pendentes.set(id, { leitura, arquivo });
  while (pendentes.size > MAX_PENDENTES) pendentes.delete(pendentes.keys().next().value!);
  return id;
}

export const temDocumento = (id: string | null | undefined) => !!id && pendentes.has(id);

/** O documento guardado (abrir de novo pelo chat abre de novo; salvar duas vezes cai no aviso de duplicidade) */
export const documentoPendente = (id: string | null | undefined): DocumentoPendente | null => (id ? pendentes.get(id) ?? null : null);

/** O endereço da Nova despesa com o documento */
export const hrefNovaDespesaComDocumento = (id: string) => `/financeiro/contas-pagar/nova?documento=${encodeURIComponent(id)}`;
