"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import type { EventoDoAcesso } from "@/lib/portal/historico-acesso";

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/**
 * O histórico do acesso (#607, item e): recolhido na aba Portal; abre com as ações mais novas. `versao` muda a cada
 * acesso gravado na aba, e a lista aberta se refaz. Sem <button>: a ficha em consulta desliga os botões da aba (fieldset)
 * e o histórico é leitura, vale também nela.
 */
export function PortalHistorico({ clienteId, versao }: { clienteId: string; versao: number }) {
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<{ eventos: EventoDoAcesso[]; mais: boolean } | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  const ler = async (antes?: string) => {
    const r = await fetch(`/api/clientes/${clienteId}/portal-acessos/historico${antes ? `?antes=${encodeURIComponent(antes)}` : ""}`);
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as { eventos: EventoDoAcesso[]; mais: boolean };
  };

  useEffect(() => {
    if (!aberto) return;
    let cancelado = false;
    setFalhou(false);
    ler().then((d) => { if (!cancelado) setLista(d); }).catch(() => { if (!cancelado) setFalhou(true); });
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, clienteId, versao, tentativa]);

  async function verMais() {
    const ultimo = lista?.eventos.at(-1)?.id;
    if (!ultimo) return;
    setBuscando(true);
    try { const d = await ler(ultimo); setLista((l) => ({ eventos: [...(l?.eventos ?? []), ...d.eventos], mais: d.mais })); }
    catch { setFalhou(true); } finally { setBuscando(false); }
  }

  return (
    <details open={aberto} className="border border-surface-border rounded-lg" data-historico-acesso>
      <summary onClick={(e) => { e.preventDefault(); setAberto((v) => !v); }} className="flex w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden min-h-[44px] items-center justify-between gap-2 px-3 text-left text-sm font-semibold text-ink">
        Histórico do acesso <ChevronDown aria-hidden className={cn("w-4 h-4 shrink-0 text-ink-muted transition-transform", aberto && "rotate-180")} />
      </summary>
      {aberto && (
        <div className="border-t border-surface-border px-3 py-2">
          {falhou ? <ErroAoCarregar oque="o histórico" onTentar={() => setTentativa((n) => n + 1)} />
            : !lista ? <p className="flex items-center gap-2 py-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>
            : !lista.eventos.length ? <PrimeiraVez compacto frase="Nenhum registro." />
            : (
              <ul className="divide-y divide-surface-border">
                {lista.eventos.map((e) => (
                  <li key={e.id} className="py-2 text-xs text-ink-muted" data-evento-acesso>
                    <p className="text-sm text-ink"><span className="font-medium">{e.texto}</span>{e.contato && ` · ${e.contato}`}</p>
                    {e.detalhe && <p className="[overflow-wrap:anywhere]">{e.detalhe}</p>}
                    <p>{quando(e.em)} · {e.quem}</p>
                  </li>
                ))}
              </ul>
            )}
          {!falhou && lista?.mais && (
            <a href="#historico" role="button" aria-disabled={buscando} onClick={(e) => { e.preventDefault(); if (!buscando) verMais(); }} data-historico-mais
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-primary-600 hover:underline">{buscando ? "Carregando…" : "Ver mais"}</a>
          )}
        </div>
      )}
    </details>
  );
}
