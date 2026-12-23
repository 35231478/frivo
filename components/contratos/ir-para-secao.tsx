"use client";

import { useEffect } from "react";

/**
 * Os endereços antigos com `?aba=` (o relatório de manutenções, o "Escolher a ART") abrem o contrato já na parte certa da
 * página única: rola até a seção. As de dentro do Atendimento vêm com ele já aberto (quem abre é o servidor).
 */
export function IrParaSecao({ secao }: { secao: string | null }) {
  useEffect(() => {
    if (!secao) return;
    const alvo = [...document.querySelectorAll<HTMLElement>("[data-secao]")].find((el) => el.dataset.secao === secao);
    alvo?.scrollIntoView?.({ block: "start" });
  }, [secao]);
  return null;
}
