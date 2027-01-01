"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { textoDoTotal } from "@/lib/alertas/resumo";
import { ListaNotificacoes } from "@/components/notificacoes/lista-notificacoes";
import { useNotificacoes } from "@/components/notificacoes/use-notificacoes";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";

type AbaDoSino = "todas" | "favoritas" | "pendencias";

/** A última aba usada neste aparelho (só no celular) */
const CHAVE_ABA = "frivo:aba-do-sino";
const noCelular = () => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 1023.98px)").matches;
/**
 * A aba que abre. No computador, Todas. No celular, um toque a menos: sem notificação por ler, as Pendências; com
 * notificação nova, a última aba usada (Pendências só se houver alguma).
 */
function abaInicial(naoLidas: number, pendencias: number): AbaDoSino {
  if (!noCelular() || pendencias <= 0) return "todas";
  if (naoLidas <= 0) return "pendencias";
  try { return localStorage.getItem(CHAVE_ABA) === "pendencias" ? "pendencias" : "todas"; } catch { return "todas"; }
}

/**
 * O que o sino abre: as abas Todas e Favoritas (um aviso por acontecimento) e Pendências (os totais do que espera ação),
 * com o caminho para a tela inteira de cada uma no rodapé.
 */
export function PainelNotificacoes({ pendencias, totalPendencias, naoLidasAntes = 0, onFechar, onNaoLidas }: {
  pendencias: React.ReactNode; totalPendencias: number; /** Quantas estavam por ler ao abrir */ naoLidasAntes?: number; onFechar: () => void; onNaoLidas: (n: number) => void;
}) {
  const [aba, setAba] = useState<AbaDoSino>(() => abaInicial(naoLidasAntes, totalPendencias));
  const escolherAba = (nova: AbaDoSino) => {
    setAba(nova);
    try { if (noCelular()) localStorage.setItem(CHAVE_ABA, nova); } catch { /* sem armazenamento: abre em Todas */ }
  };
  const { pagina, erro, marcar, marcarTodas, recarregar } = useNotificacoes(aba === "favoritas" ? "favoritas" : "todas");
  const naoLidas = pagina?.naoLidas;
  // O ponto do sino acompanha a marca na hora
  useEffect(() => { if (naoLidas !== undefined) onNaoLidas(naoLidas); }, [naoLidas]); // eslint-disable-line react-hooks/exhaustive-deps

  const abas: { id: AbaDoSino; rotulo: string; n: number }[] = [
    { id: "todas", rotulo: "Todas", n: pagina?.total ?? 0 },
    { id: "favoritas", rotulo: "Favoritas", n: pagina?.favoritas ?? 0 },
    { id: "pendencias", rotulo: "Pendências", n: totalPendencias },
  ];
  // Tirar a estrela na aba Favoritas tira a linha dali
  const itens = (pagina?.itens ?? []).filter((i) => aba !== "favoritas" || i.favorita);
  const rodape = aba === "pendencias" ? { href: "/pendencias", rotulo: "Ver pendências de hoje" } : { href: "/notificacoes", rotulo: "Ir para a central de notificações" };
  return (
    <>
      <div className="px-4 pt-3 flex items-center justify-between gap-3 shrink-0">
        <p className="font-display text-sm font-semibold text-ink">Notificações</p>
        {aba !== "pendencias" && !!naoLidas && (
          <button type="button" onClick={marcarTodas} className="text-xs font-medium text-acento hover:underline max-lg:min-h-11" data-marcar-todas>Marcar todas como lidas</button>
        )}
      </div>
      <div className="flex gap-1 px-2 max-[380px]:gap-0 max-[380px]:px-1 border-b border-surface-border shrink-0" role="tablist" aria-label="Notificações">
        {abas.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => escolherAba(a.id)} data-aba-sino={a.id}
            className={cn("px-2 max-[380px]:px-1.5 py-2.5 max-lg:min-h-11 text-sm border-b-2 -mb-px whitespace-nowrap", aba === a.id ? "border-acento text-acento font-semibold" : "border-transparent text-ink-muted hover:text-ink")}>
            {a.rotulo} <span className="tabular-nums">({textoDoTotal(a.n)})</span>
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto" role="tabpanel" aria-label={abas.find((a) => a.id === aba)!.rotulo}>
        {aba === "pendencias" ? pendencias : (
          <>
            {erro && (
              pagina
                // Já tem a lista na tela: o que falhou foi gravar (lida, favorita)
                ? <p className="px-4 py-3 text-sm text-atrasado" role="alert">{erro} <button type="button" onClick={() => void recarregar()} className="text-acento font-medium hover:underline">Tentar de novo</button></p>
                : <ErroAoCarregar compacto oque="as notificações" motivo={erro} onTentar={() => void recarregar()} />
            )}
            {!pagina ? (!erro && <p className="text-sm text-ink-muted text-center py-6">Carregando...</p>)
              : itens.length === 0 ? <PrimeiraVez compacto frase={aba === "favoritas" ? "Nenhuma notificação favorita." : "Nenhuma notificação."} data-sem-notificacoes />
              : <ListaNotificacoes itens={itens} onMarcar={marcar} onAbrir={onFechar} />}
          </>
        )}
      </div>
      <Link href={rodape.href} onClick={onFechar} data-sino-rodape={aba} {...(aba === "pendencias" ? { "data-sino-pendencias": "" } : {})}
        className="block px-4 py-3 text-sm font-medium text-acento text-center hover:bg-surface-alt border-t border-surface-border shrink-0 rounded-b-card">
        {rodape.rotulo}
      </Link>
    </>
  );
}
