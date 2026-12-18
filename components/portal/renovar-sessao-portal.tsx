"use client";

import { useEffect } from "react";

/** Uma renovação por hora basta: o token vale 7 dias a partir da última */
const INTERVALO_MS = 60 * 60 * 1000;
const CHAVE = "frivo.portal.sessao-renovada-em";

/**
 * SEG-15: a sessão do portal cai depois de 7 dias SEM USO. As páginas leem a sessão no servidor, mas não podem regravar
 * o cookie; quem regrava (com mais 7 dias) é a rota de sessão do portal. Esta peça, nas telas do portal, pede essa
 * rota no máximo uma vez por hora. O servidor confere tudo de novo nela (acesso, senha, "Sair", os 30 dias do login).
 */
export function RenovarSessaoPortal() {
  useEffect(() => {
    try {
      const ultima = Number(window.sessionStorage.getItem(CHAVE));
      if (Number.isFinite(ultima) && Date.now() - ultima < INTERVALO_MS) return;
      window.sessionStorage.setItem(CHAVE, String(Date.now()));
    } catch {
      // sem sessionStorage (modo privado antigo): renova a cada tela, sem problema
    }
    fetch("/api/portal-auth/session", { cache: "no-store", credentials: "same-origin" }).catch(() => undefined);
  }, []);
  return null;
}
