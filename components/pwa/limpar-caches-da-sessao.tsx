"use client";

import { useEffect } from "react";
import { esquecerCopiasDoAparelho } from "@/lib/tecnico/offline/esquecer";
import { limparCachesDaSessao } from "@/lib/pwa/caches-da-sessao";

/**
 * SEG-05: nas telas de entrar (sistema e portal do cliente), apaga o que o service worker guardou da sessão
 * anterior. Todo Sair termina numa delas (o menu, o app do técnico, a sessão encerrada pelo servidor, o portal),
 * então o aparelho não fica com páginas e dados de quem saiu.
 */
export function LimparCachesDaSessao({ app = false }: { /** Também as cópias do app do técnico (só na entrada do sistema) */ app?: boolean }) {
  useEffect(() => {
    limparCachesDaSessao().catch(() => undefined);
    if (app) esquecerCopiasDoAparelho().catch(() => undefined);
  }, [app]);
  return null;
}
