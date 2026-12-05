"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MapPin, Loader2, Ban } from "lucide-react";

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

/**
 * Tela de bloqueio quando "exigir localização" está ligado e não há GPS. `children`: N3 — as saídas da trava
 * (Sincronização e Sair, components/tecnico/sair), no fim da coluna.
 */
export function BloqueioLocalizacao({ estado, onTentar, children }: { estado: EstadoLoc; onTentar: () => void; children?: React.ReactNode }) {
  const negada = estado === "negada" || estado === "sem-suporte";
  return (
    <div className="flex flex-col items-center text-center gap-3 py-16 px-4" data-bloqueio-localizacao data-estado={estado}>
      <span className={negada ? "rounded-full bg-atrasado-claro text-atrasado p-4" : "rounded-full bg-primary-50 text-primary-700 p-4"}>
        {estado === "verificando" ? <Loader2 className="w-8 h-8 animate-spin" /> : negada ? <Ban className="w-8 h-8" /> : <MapPin className="w-8 h-8" />}
      </span>
      <h2 className="text-lg font-bold text-ink">
        {estado === "verificando" ? "Procurando sua localização…" : "Localização necessária"}
      </h2>
      <p className="text-sm text-ink-muted max-w-sm">
        {estado === "sem-suporte"
          ? "Este aparelho não informa a localização. Use um celular com GPS para abrir o app."
          : estado === "negada"
            ? "A empresa exige localização para usar o app. Permita o acesso no navegador e tente de novo."
            : "Mantenha o GPS ligado. Assim que a localização for obtida, o app libera sozinho."}
      </p>
      {estado !== "sem-suporte" && (
        <button type="button" onClick={onTentar} className="mt-1 rounded-card bg-primary-600 text-white px-5 py-3 text-sm font-semibold touch-target">
          Permitir localização
        </button>
      )}
      {children}
    </div>
  );
}
