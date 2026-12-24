"use client";

import { useCallback, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/** A pessoa acabou de responder nesta aba: o aviso do resultado, quando aparecer, recebe o foco */
let acabouDeResponder = false;

/**
 * A resposta do cliente nos links públicos (aprovar, recusar, confirmar, assinar). Com a internet lenta, a página ainda
 * leva alguns segundos para mostrar o resultado depois que o servidor gravou. O botão destravava nesse intervalo, com o
 * formulário igual ao de antes, e a pessoa tocava de novo.
 *
 * `atualizar`: lê a página de novo. `mostrarResultado`: o mesmo, e o aviso do resultado recebe o foco ao aparecer.
 * `atualizando` fica verdadeiro até a página nova estar na tela (o botão segue travado).
 */
export function useAtualizarPagina() {
  const router = useRouter();
  const [atualizando, iniciar] = useTransition();
  const atualizar = useCallback(() => iniciar(() => router.refresh()), [router]);
  const mostrarResultado = useCallback(() => { acabouDeResponder = true; atualizar(); }, [atualizar]);
  return { atualizando, atualizar, mostrarResultado };
}

/**
 * O aviso do resultado ("Orçamento aprovado.") fica no topo, e quem respondeu está no fim de uma página longa: o
 * formulário sumia sem dizer nada, também para o leitor de tela. Só depois de responder, o aviso vem para a tela e
 * recebe o foco (lido em voz alta). Quem abre o link já respondido não é levado a lugar nenhum.
 */
export function ResultadoDaResposta({ className, children, ...marcas }: { className?: string; children: React.ReactNode } & { [marca: `data-${string}`]: string | boolean | undefined }) {
  const caixa = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!acabouDeResponder) return;
    acabouDeResponder = false;
    caixa.current?.scrollIntoView?.({ block: "center" });
    caixa.current?.focus({ preventScroll: true });
  }, []);
  return <div ref={caixa} tabIndex={-1} className={cn("focus:outline-none", className)} {...marcas}>{children}</div>;
}
