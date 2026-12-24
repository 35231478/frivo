"use client";

import { useAtualizarSozinha } from "@/components/listagem/cabecalho-lista";

/** O Início fica aberto o dia todo, às vezes num monitor na parede: o que muda no celular aparece aqui em até meio minuto */
export const ATUALIZAR_INICIO_MS = 30_000;

export function AtualizarSozinha() {
  useAtualizarSozinha(true, ATUALIZAR_INICIO_MS);
  return null;
}
