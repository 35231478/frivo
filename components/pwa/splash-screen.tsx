"use client";

import { useEffect, useState } from "react";
import { FrivoMark } from "@/components/layout/frivo-logo";

/**
 * Splash screen mostrada no boot do app instalado (standalone). Cobre a tela com
 * o fundo da identidade e a logo, e some assim que a aplicação hidrata.
 */
export function SplashScreen() {
  const [visivel, setVisivel] = useState(true);

  useEffect(() => {
    // Só faz sentido quando aberto como app instalado
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    if (!standalone) {
      setVisivel(false);
      return;
    }
    const t = setTimeout(() => setVisivel(false), 900);
    return () => clearTimeout(t);
  }, []);

  if (!visivel) return null;

  return (
    // splash-app: só aparece no app instalado, já no HTML do servidor (app/globals.css). Antes, no navegador comum, a
    // camada cobria a tela até a página hidratar: com a internet lenta, o conteúdo ficava escondido por segundos
    <div className="splash-app fixed inset-0 z-[100] flex-col items-center justify-center gap-4 bg-surface-page anim-splash-out">
      <FrivoMark size={88} />
      <div className="flex flex-col items-center leading-none">
        {/* Sem o "by Termofrio": o app instalado é de qualquer empresa */}
        <span className="font-display text-3xl font-bold tracking-tight lowercase text-ink">frivo</span>
      </div>
    </div>
  );
}
