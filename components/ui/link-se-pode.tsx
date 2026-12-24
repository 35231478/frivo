"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { abreTela } from "@/lib/navegacao/abre-tela";

type Props = Omit<ComponentProps<typeof Link>, "href"> & {
  href: string;
  /** O que fica no lugar para quem não abre a tela. Sem dizer, o mesmo texto sem link; `null` some com o botão */
  semAcesso?: ReactNode;
};

/** A posição e o tamanho do texto continuam; a cor de link, o sublinhado e o efeito do mouse saem */
const semCaraDeLink = (classes?: string) =>
  classes?.split(/\s+/).filter((c) => !/^((\w+-)*hover:|underline|text-(acento|primary))/.test(c)).join(" ") || undefined;

/**
 * Link para um registro de OUTRA área (a OS da despesa, o contrato da conta, a obra do equipamento): quem não abre a
 * tela de destino vê só o texto, em vez de um link que leva a "sem permissão".
 */
export function LinkSePode({ href, semAcesso, children, ...resto }: Props) {
  const { permissoes, role, somenteLeitura } = usePermissoes();
  // Fora do painel (sem o provider) não há perfil para conferir: o link fica como é
  if (!permissoes || abreTela(href, { permissoes, role, somenteLeitura })) return <Link href={href} {...resto}>{children}</Link>;
  return semAcesso !== undefined ? <>{semAcesso}</> : <span data-sem-link="" className={semCaraDeLink(resto.className)} title={resto.title}>{children}</span>;
}
