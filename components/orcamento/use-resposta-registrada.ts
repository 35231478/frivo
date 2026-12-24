"use client";

import { useCallback, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Depois da resposta do cliente no link (aprovar, recusar ou pedir ajuste), a página se atualiza e o formulário sai.
 * No celular a pessoa continuava no fim do documento, sem ver a confirmação, que fica no alto. Aqui o botão segue
 * ocupado até a página nova chegar (na internet lenta ele voltava a ficar livre no meio do caminho) e, quando o
 * formulário sai, a página vai ao alto.
 */
export function useRespostaRegistrada(): { atualizando: boolean; mostrar: () => void } {
  const router = useRouter();
  const [atualizando, iniciar] = useTransition();
  const respondida = useRef(false);
  useEffect(() => () => { if (respondida.current) window.scrollTo(0, 0); }, []);
  const mostrar = useCallback(() => {
    respondida.current = true;
    iniciar(() => router.refresh());
  }, [router]);
  return { atualizando, mostrar };
}
