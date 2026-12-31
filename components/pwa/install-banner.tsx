"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Smartphone, X } from "lucide-react";
import { solicitarPermissaoEPush } from "@/lib/push";
import { precisaInstalarNoIphone } from "@/lib/push/tipos";
import { pedidoDeInstalacao, type EventoInstalar } from "@/lib/pwa/instalacao";

const CHAVE_DISMISS = "frivo-install-dismiss";
const DIAS_7 = 7 * 24 * 60 * 60 * 1000;

const BOTAO = "inline-flex items-center gap-1.5 bg-acento hover:bg-acento-hover text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap";

/**
 * Banner discreto no topo (mobile, app ainda não instalado) que aciona o prompt
 * nativo de instalação do PWA. Dispensa fica oculta por 7 dias.
 * O iPhone não tem esse prompt: a faixa leva ao passo a passo (/instalar).
 */
export function InstallBanner() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [visivel, setVisivel] = useState(false);
  const [iphone, setIphone] = useState(false);

  useEffect(() => {
    // Já instalado (standalone) → nunca mostra
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    if (standalone) return;

    // Dispensado há menos de 7 dias → não mostra
    const dismiss = Number(localStorage.getItem(CHAVE_DISMISS) || 0);
    if (dismiss && Date.now() - dismiss < DIAS_7) return;

    if (precisaInstalarNoIphone(navigator.userAgent, standalone)) { setIphone(true); setVisivel(true); return; }

    function onPrompt(e: Event) {
      e.preventDefault();
      setEvento(e as EventoInstalar);
      setVisivel(true);
    }
    // O pedido que chegou ainda no login (lib/pwa/instalacao): a troca de tela para o painel não recarrega a página
    const guardado = pedidoDeInstalacao();
    if (guardado) { setEvento(guardado); setVisivel(true); }
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setVisivel(false));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  async function instalar() {
    if (!evento) return;
    await evento.prompt();
    const escolha = await evento.userChoice;
    if (escolha.outcome === "accepted") {
      // Solicita permissão de notificações (no-op enquanto não houver chave VAPID)
      solicitarPermissaoEPush().catch(() => {});
    }
    setVisivel(false);
    setEvento(null);
  }

  function dispensar() {
    localStorage.setItem(CHAVE_DISMISS, String(Date.now()));
    setVisivel(false);
  }

  if (!visivel) return null;

  return (
    <div className="lg:hidden print:hidden flex items-center gap-3 bg-acento-claro text-ink border-b border-surface-border px-4 py-2.5">
      <span className="text-sm flex-1 inline-flex items-center gap-2"><Smartphone className="w-4 h-4 text-acento shrink-0" aria-hidden /> Instale o Frivo no seu celular</span>
      {iphone ? (
        <Link href="/instalar" className={BOTAO} data-como-instalar>Como instalar</Link>
      ) : (
        <button type="button" onClick={instalar} className={BOTAO}>
          <Download className="w-3.5 h-3.5" /> Instalar
        </button>
      )}
      <button
        type="button"
        onClick={dispensar}
        className="text-ink-muted hover:text-ink text-xs font-medium px-2 py-1.5"
      >
        Agora não
      </button>
      <button type="button" onClick={dispensar} aria-label="Fechar" className="text-ink-muted hover:text-ink">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
