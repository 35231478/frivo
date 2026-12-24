"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Maximize, Minimize } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ParamsUrl } from "@/lib/listagem";
import { Dica } from "@/components/ui/dica";
import { COM_LOCAL, hrefLista, SEM_LOCAL } from "@/lib/relatorios-operacional/abas";
import type { PainelMapa } from "@/lib/relatorios-operacional/mapa-server";

const MapaCalor = dynamic(() => import("./mapa-calor").then((m) => m.MapaCalor), {
  ssr: false, loading: () => <div className="h-full w-full flex items-center justify-center text-sm text-ink-muted">Carregando o mapa…</div>,
});

const atividades = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "atividade" : "atividades"}`;
const MAIORES = 10;

export function AbaMapa({ painel, sp }: { painel: PainelMapa; sp: ParamsUrl }) {
  const area = useRef<HTMLDivElement>(null);
  const [cheia, setCheia] = useState(false);
  const [tamanho, setTamanho] = useState(0);
  const lista = (local: string) => hrefLista("mapa", sp, { lista: "periodo", local });
  useEffect(() => {
    const aoMudar = () => { setCheia(document.fullscreenElement === area.current); setTamanho((n) => n + 1); };
    // Sem o recurso do navegador (iPhone), a tela cheia é da página: o Esc fecha igual
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.fullscreenElement) mudar(false); };
    document.addEventListener("fullscreenchange", aoMudar);
    document.addEventListener("keydown", aoTeclar);
    return () => { document.removeEventListener("fullscreenchange", aoMudar); document.removeEventListener("keydown", aoTeclar); };
  }, []);
  const mudar = (v: boolean) => { setCheia(v); setTamanho((n) => n + 1); };
  const alternar = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (cheia) mudar(false);
    else if (area.current?.requestFullscreen) area.current.requestFullscreen().catch(() => mudar(true));
    else mudar(true);
  };
  const maior = Math.max(1, ...painel.locais.map((l) => l.quantas));
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] gap-3 items-start">
      <section className="card overflow-hidden min-w-0" data-bloco="mapa">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 border-b border-surface-border text-sm">
          <h2 className="font-semibold text-ink flex items-center gap-1">Atividades por local<Dica texto="Todas as atividades do período, menos as pendentes, no endereço do local de atendimento." rotulo="Atividades por local" /></h2>
          <Link href={lista(COM_LOCAL)} prefetch={false} className="text-acento tabular-nums hover:underline" data-no-mapa={painel.noMapa}>{atividades(painel.noMapa)} no mapa</Link>
          {painel.semEndereco > 0 && <Link href={lista(SEM_LOCAL)} prefetch={false} className="text-acento tabular-nums hover:underline" data-sem-endereco={painel.semEndereco}>{painel.semEndereco.toLocaleString("pt-BR")} sem endereço no mapa</Link>}
        </div>
        <div ref={area} className={cn("isolate bg-white", cheia ? "fixed inset-0 z-[60] h-[100dvh]" : "relative h-[55vh] min-h-[20rem] lg:h-[calc(100vh-20rem)]")} data-area-mapa>
          <MapaCalor locais={painel.locais} hrefDe={lista} tamanho={tamanho} />
          <button type="button" onClick={alternar} aria-pressed={cheia} data-mapa-tela-cheia
            className="absolute top-2.5 right-2.5 z-[1000] inline-flex items-center gap-1.5 rounded-lg bg-white/95 border border-surface-border px-2.5 py-1.5 text-xs font-semibold text-ink shadow-sm hover:bg-white">
            {cheia ? <Minimize className="w-4 h-4" aria-hidden /> : <Maximize className="w-4 h-4" aria-hidden />} {cheia ? "Sair da tela cheia" : "Tela cheia"}
          </button>
        </div>
      </section>
      <section className="card overflow-hidden" data-bloco="locais">
        <h2 className="px-4 py-3 border-b border-surface-border text-sm font-semibold text-ink">Locais com mais atividades</h2>
        {painel.locais.length === 0 ? <p className="py-10 px-4 text-center text-sm text-ink-muted" data-lista-vazia>Nenhuma atividade no mapa no período.</p> : (
          <ul>
            {painel.locais.slice(0, MAIORES).map((l) => (
              <li key={l.id} className="border-b border-surface-linha last:border-0" data-local={l.id}>
                <Link href={lista(l.id)} prefetch={false} aria-label={`${l.cliente}, ${l.local}: ${atividades(l.quantas)}. Abrir a lista`} className="block px-4 py-2 hover:bg-surface-alt">
                  <span className="flex justify-between gap-2 text-sm"><span className="font-medium text-ink truncate">{l.cliente}</span><span className="tabular-nums font-semibold text-ink" data-valor>{l.quantas.toLocaleString("pt-BR")}</span></span>
                  <span className="block text-xs text-ink-muted truncate">{[l.local, l.cidade].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1 block h-1.5 rounded-sm bg-surface-alt overflow-hidden"><span className="block h-full bg-acento rounded-sm" style={{ width: `${(l.quantas / maior) * 100}%` }} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
