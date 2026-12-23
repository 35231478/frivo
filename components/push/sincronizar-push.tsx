"use client";

import { useEffect } from "react";
import { MARCA_SINCRONIZADO, sincronizarAparelho } from "@/lib/push";

/**
 * HOTFIX push: uma vez por aba e por PESSOA (quem entra na mesma aba depois de outro leva o aparelho para o nome dele), com a permissão JÁ dada, confere a inscrição deste aparelho e grava no servidor —
 * refaz a que estava com outra chave VAPID e devolve a que o servidor apagou. Não mostra nada e nunca pede permissão.
 */
export function SincronizarPush({ usuarioId }: { usuarioId: string }) {
  useEffect(() => {
    try { if (sessionStorage.getItem(MARCA_SINCRONIZADO) === usuarioId) return; } catch { /* sem sessionStorage: tenta assim mesmo */ }
    void sincronizarAparelho().then((r) => {
      if (r === "sincronizado") { try { sessionStorage.setItem(MARCA_SINCRONIZADO, usuarioId); } catch { /* ok */ } }
    });
  }, [usuarioId]);
  return null;
}
