"use client";

/**
 * PJ4.2 (decisão 16) — fechar uma gaveta que guarda RASCUNHO (tabela de preço, produto, serviço): com mudança não
 * salva, pergunta antes ("Sair sem salvar?"); sem mudança, fecha direto. Vale para o Esc, o clique fora, o X e o
 * "Cancelar" (todos chamam o mesmo fechar). As outras gavetas seguem como estão.
 */
import { useCallback } from "react";
import { confirmar } from "@/components/ui/avisos";
import { TEXTO_SAIR_SEM_SALVAR } from "@/lib/ui/sair-sem-salvar";

export function useFecharComPergunta(perguntar: boolean, onFechar: () => void): () => Promise<void> {
  return useCallback(async () => {
    if (perguntar && !(await confirmar({ ...TEXTO_SAIR_SEM_SALVAR, perigo: true }))) return;
    onFechar();
  }, [perguntar, onFechar]);
}
