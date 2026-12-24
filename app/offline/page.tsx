"use client";

import { useEffect, useState } from "react";
import { FrivoMark } from "@/components/layout/frivo-logo";
import { WifiOff, RotateCw, Wrench } from "lucide-react";
import { temRascunhoGuardado } from "@/lib/orcamentos/rascunho-aparelho";

/** O app do técnico já foi guardado neste aparelho? (cópia da página no cache do service worker) */
async function temAppTecnico(): Promise<boolean> {
  try {
    if (typeof caches === "undefined" || !(await caches.has("frivo-tecnico"))) return false;
    return (await (await caches.open("frivo-tecnico")).keys()).length > 0;
  } catch {
    return false;
  }
}

export default function OfflinePage() {
  const [appTecnico, setAppTecnico] = useState(false);
  const [orcamentoGuardado, setOrcamentoGuardado] = useState(false);
  // O sinal voltou, ou a pessoa voltou para a tela com sinal: a página pedida abre sozinha
  useEffect(() => {
    setOrcamentoGuardado(temRascunhoGuardado());
    const abrir = () => window.location.reload();
    const naVista = () => { if (document.visibilityState === "visible" && navigator.onLine) abrir(); };
    window.addEventListener("online", abrir);
    document.addEventListener("visibilitychange", naVista);
    return () => { window.removeEventListener("online", abrir); document.removeEventListener("visibilitychange", naVista); };
  }, []);
  // O atalho do app instalado abre o sistema; sem sinal, quem usa o app do técnico vai direto para ele
  // (Meu dia e as OS do dia ficam no aparelho e funcionam sem internet)
  useEffect(() => {
    temAppTecnico().then((tem) => {
      setAppTecnico(tem);
      if (tem && !window.location.pathname.startsWith("/tecnico")) window.location.replace("/tecnico");
    });
  }, []);

  // Num monitor de parede ninguém clica em "Tentar de novo": volta sozinha quando a internet volta. O HEAD não passa pelo
  // service worker (só GET), que responderia com a cópia guardada
  useEffect(() => {
    const voltar = () => fetch("/manifest.json", { method: "HEAD", cache: "no-store" }).then(() => window.location.reload()).catch(() => {});
    const id = setInterval(voltar, 30_000);
    window.addEventListener("online", voltar);
    return () => { clearInterval(id); window.removeEventListener("online", voltar); };
  }, []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 bg-surface-page text-ink px-6 text-center">
      <FrivoMark size={72} />
      <div className="space-y-2">
        <WifiOff className="w-5 h-5 mx-auto text-ink-muted" aria-hidden />
        <h1 className="text-2xl font-bold text-ink">Sem conexão</h1>
        <p className="text-sm text-ink-muted max-w-sm">
          As telas já abertas continuam com os últimos dados. Esta abre quando o sinal voltar.
        </p>
        {orcamentoGuardado && <p className="text-sm text-ink max-w-sm" data-orcamento-guardado>O orçamento em edição está guardado neste aparelho.</p>}
      </div>
      <div className="flex flex-col sm:flex-row gap-3">
        {appTecnico && (
          <a href="/tecnico" className="inline-flex items-center justify-center gap-2 bg-acento hover:bg-acento-hover text-white px-5 py-3 rounded-lg text-sm font-semibold transition-colors touch-target">
            <Wrench className="w-4 h-4" /> Abrir o app do colaborador
          </a>
        )}
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center gap-2 bg-white border border-surface-border hover:bg-surface-page text-ink px-5 py-3 rounded-lg text-sm font-semibold transition-colors touch-target"
        >
          <RotateCw className="w-4 h-4" /> Tentar de novo
        </button>
      </div>
    </div>
  );
}
