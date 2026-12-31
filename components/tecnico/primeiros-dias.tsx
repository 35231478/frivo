"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useTecnico } from "@/components/tecnico/contexto";
import { CARTAO } from "@/components/tecnico/grade";
import { appInstalado, estadoDoAparelho, type EstadoPush } from "@/lib/push";
import { Dica } from "@/components/ui/dica";
import { passoPrimeirosDias, PORQUE_PASSO, TEXTO_PASSO, type PassoPrimeirosDias } from "@/lib/tecnico/primeiros-dias";
import { comoLiberar, ondeAbriu } from "@/lib/tecnico/liberar-permissao";
import { temObrigatorio } from "@/lib/push/regras-app";

/*
 * P-02 (varredura g1-30): o cartão "Primeiros dias" saiu do Meu dia. Instalar e ativar as notificações ficam no
 * primeiro acesso (o guia e Perfil › Primeiro acesso) e, a qualquer hora, em Perfil › Avisos (abaixo e
 * components/push/notificacoes-aparelho).
 */

/**
 * Perfil › Avisos: exigido pela empresa (rótulo) e o passo a passo do que falta neste aparelho (como instalar no
 * iPhone, onde liberar). Sem nada a explicar, não aparece.
 */
export function PorqueDosAvisos() {
  const { config } = useTecnico();
  const exigido = !!config?.pushRegras && temObrigatorio(config.pushRegras);
  const [passo, setPasso] = useState<PassoPrimeirosDias | null>(null);
  useEffect(() => {
    let vivo = true;
    void estadoDoAparelho().catch(() => ({ situacao: "desligado" } as EstadoPush)).then((e) => {
      if (!vivo) return;
      const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
      // Aqui vale sempre (sem a janela dos primeiros dias e sem "Agora não"): é a tela de quem foi ver como
      setPasso(passoPrimeirosDias({ guardado: null, agora: Date.now(), instalado: appInstalado(), iphone, push: e.situacao, exigido: true }));
    });
    return () => { vivo = false; };
  }, []);
  if (!exigido && !passo) return null;
  return (
    <section className={cn(CARTAO, "p-4 space-y-1")} data-avisos-porque={passo ?? "exigido"}>
      {exigido && <p className="text-sm font-semibold text-ink" data-avisos-exigido>Exigido pela empresa</p>}
      {passo && (
        <p className="text-sm text-ink-muted" data-avisos-passo>
          {passo === "bloqueado" ? comoLiberar("notificacoes", ondeAbriu()) : TEXTO_PASSO[passo]}
          {PORQUE_PASSO[passo] && <>{" "}<Dica rotulo="Por quê" texto={PORQUE_PASSO[passo]!} /></>}
        </p>
      )}
    </section>
  );
}
