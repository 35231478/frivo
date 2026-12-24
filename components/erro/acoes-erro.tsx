"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, RotateCw } from "lucide-react";
import { BotaoErro } from "@/components/erro/tela-erro";
import { Dica } from "@/components/ui/dica";
import { conferirConexao } from "@/lib/ui/conexao";

/** "Voltar": só aparece quando há para onde voltar (aba aberta direto no link não tem). */
export function BotaoVoltar() {
  const router = useRouter();
  const [temHistorico, setTemHistorico] = useState(false);
  useEffect(() => setTemHistorico(window.history.length > 1), []);
  if (!temHistorico) return null;
  return (
    <BotaoErro secundario onClick={() => router.back()} data-acao-erro="voltar">
      <ArrowLeft className="w-4 h-4" aria-hidden /> Voltar
    </BotaoErro>
  );
}

/** As esperas entre as tentativas sozinhas: um tropeço do servidor se resolve logo; erro que insiste não fica martelando */
export const ESPERAS_TENTAR_MS = [30_000, 60_000, 120_000, 300_000];
const tentativas = { caminho: "", vezes: 0, em: 0 };
/** A próxima espera desta página (outra página, ou meia hora depois, recomeça da primeira) */
export function proximaEspera(caminho: string, agora = Date.now()): number {
  if (tentativas.caminho !== caminho || agora - tentativas.em > 30 * 60_000) Object.assign(tentativas, { caminho, vezes: 0 });
  tentativas.em = agora;
  return ESPERAS_TENTAR_MS[Math.min(tentativas.vezes++, ESPERAS_TENTAR_MS.length - 1)];
}

/**
 * "Tentar de novo" de um error boundary: busca os dados de novo no servidor (router.refresh) e
 * remonta o trecho que falhou (reset) — só o reset não basta quando o erro veio do servidor.
 * Também tenta sozinho, com a aba à vista: num monitor de parede ninguém está lá para clicar.
 */
export function BotaoTentarDeNovo({ reset }: { reset: () => void }) {
  const router = useRouter();
  const tentar = useRef(() => {});
  tentar.current = () => startTransition(() => { router.refresh(); reset(); });
  useEffect(() => {
    let vivo = true, id: ReturnType<typeof setTimeout>;
    const marcar = () => {
      id = setTimeout(async () => {
        if (!vivo) return;
        if (document.visibilityState === "visible" && await conferirConexao() && vivo) tentar.current();
        if (vivo) marcar();
      }, proximaEspera(window.location.pathname));
    };
    marcar();
    return () => { vivo = false; clearTimeout(id); };
  }, []);
  return (
    <BotaoErro onClick={() => tentar.current()} data-acao-erro="tentar">
      <RotateCw className="w-4 h-4" aria-hidden /> Tentar de novo
    </BotaoErro>
  );
}

/** O ⓘ com o código do erro (o `digest` do Next), para a pessoa informar ao suporte. */
export function DicaCodigoErro({ digest }: { digest?: string }) {
  if (!digest) return null;
  return <Dica rotulo="Código do erro" texto={`Se o problema continuar, informe ao suporte o código ${digest}.`} />;
}

/** O erro vai para o console do navegador (para quem investiga), nunca para a tela. */
export function useRegistrarErro(error: Error) {
  useEffect(() => { console.error(error); }, [error]);
}
