"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";
import { hrefComFiltros } from "@/lib/calendario/filtros";

/**
 * CAL-01: link de período ou de visão do calendário que leva os filtros escolhidos agora.
 * Os filtros mudam a URL sem recarregar a tela; o link lê a URL atual na hora de montar o destino.
 */
export function LinkPeriodo({ href, ...resto }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const sp = useSearchParams();
  return <Link href={hrefComFiltros(href, new URLSearchParams(sp.toString()))} {...resto} />;
}
