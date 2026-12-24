"use client";

import { useAtualizarSozinha } from "@/components/listagem/cabecalho-lista";

/**
 * A página do portal se relê sozinha a cada minuto, enquanto está à vista: o "Técnico a caminho" aparece sem recarregar.
 * Só os dados do servidor voltam; o que está sendo digitado (a resposta, o motivo) fica como está.
 */
export function AtualizarSozinha() {
  useAtualizarSozinha();
  return null;
}
