"use client";

import { useSyncExternalStore } from "react";

const nada = () => () => {};

/**
 * O endereço do site (https://…) para montar o link completo que vai na mensagem ao cliente. No servidor e na
 * hidratação é vazio, e o React troca pelo do navegador logo depois: o link nunca fica sem o domínio (o React não
 * corrige atributo divergente na hidratação, e era o que deixava "/relatorio/os/…" sem domínio no e-mail).
 */
export function useOrigem(): string {
  return useSyncExternalStore(nada, () => window.location.origin, () => "");
}
