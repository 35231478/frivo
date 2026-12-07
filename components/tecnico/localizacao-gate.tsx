"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dica } from "@/components/ui/dica";

export type EstadoLoc = "verificando" | "ok" | "negada" | "sem-suporte";

/**
 * "Exigir localização ativa": enquanto não há posição do GPS, o app fica travado. Observa a posição
 * (watchPosition) para destravar assim que a localização volta. Desligada, devolve "ok" (sem travar).
 */
/**
 * B12 (auditoria 05/12): o estado depois de um erro do GPS. Só a permissão NEGADA trava de novo: depois da primeira
 * posição, a falta de sinal do GPS (casa de máquinas, subsolo: TIMEOUT) não tira o técnico do serviço — antes, a tela
 * inteira trocava para "Procurando sua localização…" no meio do trabalho, e o que estava aberto e digitado se perdia.
 */
export function estadoAposErroGps(negada: boolean, jaTevePosicao: boolean): EstadoLoc {
  if (negada) return "negada";
  return jaTevePosicao ? "ok" : "verificando";
}

export function useLocalizacaoObrigatoria(ativa: boolean): { estado: EstadoLoc; tentar: () => void } {
  const [estado, setEstado] = useState<EstadoLoc>(ativa ? "verificando" : "ok");
  const [tentativa, setTentativa] = useState(0);
  const tentar = useCallback(() => setTentativa((n) => n + 1), []);
  const jaTeve = useRef(false);

  useEffect(() => {
    if (!ativa) { setEstado("ok"); return; }
    if (typeof navigator === "undefined" || !navigator.geolocation) { setEstado("sem-suporte"); return; }
    if (!jaTeve.current) setEstado("verificando");
    const id = navigator.geolocation.watchPosition(
      () => { jaTeve.current = true; setEstado("ok"); },
      (err) => setEstado(estadoAposErroGps(err.code === err.PERMISSION_DENIED, jaTeve.current)),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [ativa, tentativa]);

  return { estado, tentar };
}

/** Varredura g1-25: depois de negar, o navegador não pergunta de novo — o (i) diz onde liberar */
export const COMO_LIBERAR_LOCALIZACAO = "No Android: toque no cadeado da barra de endereço › Permissões › Localização › Permitir. No iPhone: Ajustes › Privacidade › Serviços de Localização › Safari › Permitir. Depois toque em Tentar de novo.";

/** Os rótulos da trava: os mesmos do passo Localização do primeiro acesso ("Bloqueada", "Tentar de novo") */
export function textoTravaLocalizacao(estado: EstadoLoc): { titulo: string; botao: string | null; texto: string | null } {
  if (estado === "sem-suporte") return { titulo: "Localização indisponível", botao: null, texto: "Este aparelho não informa a localização. Use um celular com GPS." };
  if (estado === "negada") return { titulo: "Localização bloqueada", botao: "Tentar de novo", texto: null };
  return { titulo: "Procurando sua localização…", botao: "Permitir localização", texto: null };
}

/**
 * Tela de bloqueio quando "exigir localização" está ligado e não há GPS. `children`: N3 — as saídas da trava
 * (Sincronização e Sair, components/tecnico/sair), no fim da coluna. Varredura g1-25/g1-27: sem o ícone de enfeite e
 * sem parágrafo; negada, "Localização bloqueada" com o caminho para liberar no (i) e "Tentar de novo".
 */
export function BloqueioLocalizacao({ estado, onTentar, children }: { estado: EstadoLoc; onTentar: () => void; children?: React.ReactNode }) {
  const t = textoTravaLocalizacao(estado);
  return (
    <div className="flex flex-col items-center text-center gap-3 py-16 px-4" data-bloqueio-localizacao data-estado={estado}>
      <h2 className="text-lg font-bold text-ink inline-flex items-center gap-1.5" data-titulo-trava-localizacao>
        {t.titulo}
        {estado === "negada" && <Dica rotulo="Como liberar a localização" texto={COMO_LIBERAR_LOCALIZACAO} />}
      </h2>
      {t.texto && <p className="text-sm text-ink-muted max-w-sm" data-texto-trava-localizacao>{t.texto}</p>}
      {t.botao && (
        <button type="button" onClick={onTentar} className="mt-1 w-full max-w-sm rounded-card bg-acento text-white min-h-[48px] py-3 text-base font-bold touch-target" data-tentar-localizacao>
          {t.botao}
        </button>
      )}
      {children}
    </div>
  );
}
