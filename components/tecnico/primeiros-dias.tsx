"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { CARTAO } from "@/components/tecnico/grade";
import { appInstalado, ativarNesteAparelho, estadoDoAparelho, type EstadoPush } from "@/lib/push";
import { Dica } from "@/components/ui/dica";
import { CHAVE_PRIMEIROS_DIAS, passoPrimeirosDias, PORQUE_PASSO, TEXTO_PASSO, type GuardadoPrimeirosDias, type PassoPrimeirosDias } from "@/lib/tecnico/primeiros-dias";
import { temObrigatorio } from "@/lib/push/regras-app";

interface EventoInstalar extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

/**
 * D8 — o cartão "Instale o app e ative as notificações" no Meu dia, nos primeiros dias neste aparelho (regra em
 * lib/tecnico/primeiros-dias). Um cartão só, com o passo que falta; some quando feito ou dispensado ("Agora não").
 */
export function CartaoPrimeirosDias() {
  const { motor, config } = useTecnico();
  const exigido = !!config?.pushRegras && temObrigatorio(config.pushRegras);
  const [guardado, setGuardado] = useState<GuardadoPrimeirosDias | null>(null);
  const [push, setPush] = useState<EstadoPush | null>(null);
  const [instalado, setInstalado] = useState(false);
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void (async () => {
      // O 1º Meu dia aberto neste aparelho marca o começo dos "primeiros dias"
      let g = await motor.banco.ler<GuardadoPrimeirosDias>(CHAVE_PRIMEIROS_DIAS).catch(() => null);
      if (!g) { g = { desde: Date.now() }; await motor.banco.gravar(CHAVE_PRIMEIROS_DIAS, g).catch(() => {}); }
      const e = await estadoDoAparelho().catch(() => ({ situacao: "desligado" } as EstadoPush));
      if (!vivo) return;
      setGuardado(g); setPush(e); setInstalado(appInstalado());
    })();
    const aoPrompt = (e: Event) => { e.preventDefault(); setEvento(e as EventoInstalar); };
    const aoInstalar = () => setInstalado(true);
    window.addEventListener("beforeinstallprompt", aoPrompt);
    window.addEventListener("appinstalled", aoInstalar);
    return () => { vivo = false; window.removeEventListener("beforeinstallprompt", aoPrompt); window.removeEventListener("appinstalled", aoInstalar); };
  }, [motor]);

  const iphone = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
  const passo: PassoPrimeirosDias | null = push ? passoPrimeirosDias({ guardado, agora: Date.now(), instalado, iphone, push: push.situacao, exigido }) : null;
  if (!passo) return null;

  async function dispensar() {
    const g = { ...(guardado ?? { desde: Date.now() }), dispensado: true };
    setGuardado(g);
    await motor?.banco.gravar(CHAVE_PRIMEIROS_DIAS, g).catch(() => {});
  }
  async function instalar() {
    if (!evento) return;
    await evento.prompt();
    const r = await evento.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    setEvento(null);
    if (r.outcome === "accepted") setInstalado(true);
  }
  async function ativar() {
    if (push?.situacao !== "inativo") return;
    setOcupado(true);
    const erro = await ativarNesteAparelho(push.chave).catch(() => "Não foi possível ativar. Tente de novo.");
    setOcupado(false);
    if (erro) { toast(erro, "erro"); setPush(await estadoDoAparelho().catch(() => push)); return; }
    toast("Notificações ativadas neste aparelho.");
    setPush(await estadoDoAparelho().catch(() => ({ situacao: "ativo", chave: push.chave, endpoint: "" } as EstadoPush)));
  }

  // Uma linha só (docs/padrao-visual-app-tecnico.md, regra 7): o rótulo curto e o botão. O porquê (exigido pela
  // empresa, como instalar no iPhone, onde liberar) fica na tela Perfil › Avisos.
  const BOTAO = "shrink-0 min-h-[44px] rounded-card px-4 text-sm font-bold inline-flex items-center justify-center";
  return (
    <section className={cn(CARTAO, "flex items-center gap-2 pl-4 pr-1 py-1 min-h-[56px]")}
      aria-label={exigido ? "Notificações exigidas pela empresa" : "Primeiros passos no app"} data-primeiros-dias={passo} data-exigido={exigido || undefined}>
      <span className="min-w-0 flex-1 text-sm font-semibold text-ink truncate" data-passo-primeiros-dias>{ROTULO_PASSO[passo]}</span>
      {passo === "instalar" && evento ? (
        <button type="button" onClick={instalar} data-instalar-app className={cn(BOTAO, "bg-acento text-white")}>Instalar</button>
      ) : passo === "ativar" ? (
        <button type="button" onClick={ativar} disabled={ocupado} data-ativar-notificacoes className={cn(BOTAO, "bg-acento text-white disabled:opacity-60")}>Ativar</button>
      ) : (
        // Instalar no iPhone, instalar sem o pedido do navegador, ou bloqueadas: o passo a passo fica em Avisos
        <button type="button" onClick={() => irPara({ ver: "perfil", sec: "avisos" })} data-ver-avisos className={cn(BOTAO, "border border-surface-border bg-white text-ink")}>Ver como</button>
      )}
      {!exigido && (
        <button type="button" onClick={() => void dispensar()} data-dispensar-primeiros-dias aria-label="Agora não"
          className="shrink-0 min-w-[44px] min-h-[44px] rounded-lg inline-flex items-center justify-center text-ink-muted active:bg-surface-alt"><X className="w-5 h-5" aria-hidden /></button>
      )}
    </section>
  );
}

/** O rótulo curto da faixa (sem frase): o que falta neste aparelho */
export const ROTULO_PASSO: Record<PassoPrimeirosDias, string> = {
  "instalar-iphone": "App não instalado",
  instalar: "App não instalado",
  ativar: "Notificações desligadas",
  bloqueado: "Notificações bloqueadas",
};

/**
 * O porquê da faixa, na tela Perfil › Avisos: exigido pela empresa (rótulo) e o passo a passo do que falta neste
 * aparelho (como instalar no iPhone, onde liberar). Sem nada a explicar, não aparece.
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
          {TEXTO_PASSO[passo]}
          {PORQUE_PASSO[passo] && <>{" "}<Dica rotulo="Por quê" texto={PORQUE_PASSO[passo]!} /></>}
        </p>
      )}
    </section>
  );
}
