"use client";
/**
 * As telas do app que são baixadas só quando abrem (varredura g1-09), com saída para o PRIMEIRO DIA (23/12): até o app
 * instalado guardar todos os arquivos (perto de 800, minutos no 3G), uma tela ainda não aberta não abria sem sinal — o
 * erro trocava a página inteira ou prendia o técnico em "Não foi possível carregar", mesmo depois de o sinal voltar.
 *  - `adiantar`: baixa a tela antes de alguém abrir (enquanto há sinal);
 *  - sem conseguir baixar, a tela diz o que falta e tenta sozinha: quando o sinal volta e de tempos em tempos;
 *  - 24/12: se o arquivo saiu do ar com a versão nova, o app abre de novo na mesma tela (lib/tecnico/versao-nova.ts).
 */
import { useEffect, useState, type ComponentType } from "react";
import { CloudOff, Loader2 } from "lucide-react";
import { reabrirNaVersaoNova } from "@/lib/tecnico/versao-nova";

export const TENTAR_TELA_MS = 10_000;
export const MSG_TELA_SEM_SINAL = "Esta tela ainda não está no celular. Abre sozinha quando o sinal voltar.";

export function CarregandoVista() {
  return <div className="flex justify-center py-16" data-vista-carregando aria-busy><Loader2 className="w-6 h-6 animate-spin text-ink-subtle" aria-hidden /></div>;
}

function TelaSemSinal() {
  return (
    <div role="status" className="flex flex-col items-center gap-3 px-4 py-16 text-center" data-tela-sem-sinal>
      <CloudOff className="w-8 h-8 text-ink-subtle" aria-hidden />
      <p className="max-w-sm text-base text-ink-muted">{MSG_TELA_SEM_SINAL}</p>
    </div>
  );
}

export type SituacaoDaTela = "carregando" | "pronta" | "falhou";
export interface TelaSobDemanda<P extends object> {
  Tela: ComponentType<P>;
  /** Baixa a tela sem abrir; não lança (sem sinal, ela tenta de novo ao abrir) */
  adiantar: () => Promise<boolean>;
  /** A situação da tela, tentando de novo sozinha enquanto `ligada` */
  useSituacao: (ligada: boolean) => SituacaoDaTela;
}

export function telaSobDemanda<P extends object>(carregar: () => Promise<ComponentType<P>>): TelaSobDemanda<P> {
  let pronta: ComponentType<P> | null = null;
  let emCurso: Promise<boolean> | null = null;
  let falha: unknown = null;
  const adiantar = (): Promise<boolean> => {
    if (pronta) return Promise.resolve(true);
    emCurso ??= carregar().then((c) => { pronta = c; return true; }, (e) => { falha = e; return false; }).finally(() => { emCurso = null; });
    return emCurso;
  };
  const useSituacao = (ligada: boolean): SituacaoDaTela => {
    const [s, setS] = useState<SituacaoDaTela>(pronta ? "pronta" : "carregando");
    useEffect(() => {
      if (!ligada || s === "pronta") return;
      let vivo = true;
      const tentar = () => void adiantar().then((ok) => { if (!vivo) return; setS(ok ? "pronta" : "falhou"); if (!ok) void reabrirNaVersaoNova(falha); });
      tentar();
      window.addEventListener("online", tentar);
      const t = window.setInterval(tentar, TENTAR_TELA_MS);
      return () => { vivo = false; window.removeEventListener("online", tentar); window.clearInterval(t); };
    }, [ligada, s]);
    return s;
  };
  function Tela(p: P) {
    const s = useSituacao(true);
    const C = pronta;
    return C ? <C {...p} /> : s === "falhou" ? <TelaSemSinal /> : <CarregandoVista />;
  }
  return { Tela, adiantar, useSituacao };
}

/**
 * No primeiro acesso, o app instalado ainda está guardando os arquivos (nenhum service worker no controle da página):
 * as telas do técnico vêm antes, uma por vez. Depois dele no controle, elas já estão no aparelho: nada a fazer.
 */
export function useAdiantarTelas(telas: readonly Pick<TelaSobDemanda<object>, "adiantar">[], ligado: boolean) {
  useEffect(() => {
    if (!ligado || !navigator.serviceWorker || navigator.serviceWorker.controller) return;
    let vivo = true;
    const buscar = async () => { for (const t of telas) { if (!vivo) return; await t.adiantar(); } };
    void buscar();
    const aoVoltar = () => void buscar();
    window.addEventListener("online", aoVoltar);
    return () => { vivo = false; window.removeEventListener("online", aoVoltar); };
  }, [telas, ligado]);
}
