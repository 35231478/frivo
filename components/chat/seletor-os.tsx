"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { estadoDaOpcao, linhasDoChipOs, ROTULO_ESTADO_OS, ROTULO_SEM_OS, type EstadoOsChat, type OsDoDia } from "@/lib/chat/regras";

/**
 * D2: o ponto do estado — cheio em andamento, vazado na pausada; a fazer e concluída, sem ponto. As cores são as do
 * resto do app (A18): verde em andamento, cinza parada. `escuro`: sobre o chip escolhido.
 */
function PontoOs({ estado, escuro, className }: { estado: EstadoOsChat; escuro?: boolean; className?: string }) {
  if (estado !== "EM_ANDAMENTO" && estado !== "PAUSADA") return null;
  return <span className={cn("inline-block w-2 h-2 shrink-0 rounded-full", estado === "EM_ANDAMENTO" ? (escuro ? "bg-success-300" : "bg-success-600") : cn("border-2", escuro ? "border-white/75" : "border-ink-subtle"), className)} aria-hidden data-ponto-os={estado} />;
}

/**
 * CHAT-1 — a OS da mensagem, em 1 toque, acima do campo de texto (escritório e app): as OS da pessoa no dia, "Sem OS" e,
 * quando a tela oferece, "Outra OS" (busca). Começa já na OS padrão; a pessoa troca. A29: cada chip em duas linhas, na
 * ordem em andamento › pausadas › a fazer. D2: o selo embaixo diz o estado real da OS escolhida.
 */
export function SeletorOs({ opcoes, valor, onValor, buscar }: {
  opcoes: OsDoDia[];
  valor: string | null;
  onValor: (osId: string | null, os?: OsDoDia | null) => void;
  /** Busca de outra OS (nº ou cliente); sem ela, não há "Outra OS" */
  buscar?: (q: string) => Promise<OsDoDia[]>;
}) {
  const [buscando, setBuscando] = useState(false);
  const [q, setQ] = useState("");
  const [achadas, setAchadas] = useState<OsDoDia[]>([]);
  // Varredura do chat: o resultado da última pesquisa (nenhuma OS / sem conexão), para a tela dizer
  const [resultado, setResultado] = useState<"" | "vazio" | "erro">("");
  const [extra, setExtra] = useState<OsDoDia | null>(null);
  useEffect(() => {
    if (!buscando || !buscar || q.trim().length < 2) { setAchadas([]); setResultado(""); return; }
    const t = setTimeout(() => void buscar(q.trim())
      .then((l) => { setAchadas(l); setResultado(l.length ? "" : "vazio"); })
      .catch(() => { setAchadas([]); setResultado("erro"); }), 300);
    return () => clearTimeout(t);
  }, [q, buscando, buscar]);

  const lista = extra && !opcoes.some((o) => o.osId === extra.osId) ? [...opcoes, extra] : opcoes;
  const chip = (ativo: boolean) => cn("shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold max-w-[14rem] truncate touch-target",
    ativo ? "bg-primary-600 text-white border-primary-600" : "bg-white text-ink-muted border-surface-border hover:border-primary-300");
  // A29: o chip da OS em duas linhas (número e local; embaixo, menor, o tipo e o cliente)
  const chipOs = (ativo: boolean) => cn("shrink-0 rounded-2xl border px-2.5 py-1 text-left max-w-[15rem] touch-target",
    ativo ? "bg-primary-600 text-white border-primary-600" : "bg-white text-ink border-surface-border hover:border-primary-300");
  // D2: o selo diz o estado REAL da OS escolhida (a pausada não é "em andamento")
  const escolhida = valor ? lista.find((o) => o.osId === valor) : undefined;
  const estadoEscolhida = escolhida ? estadoDaOpcao(escolhida) : null;
  // A29: a escolhida fica à vista na fileira (aberto de dentro de uma OS que não é a 1ª). Só a fileira rola: nada de
  // scrollIntoView, que rolaria também a conversa e a página
  const fileira = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = fileira.current;
    const el = f?.querySelector<HTMLElement>(`[data-os-opcao="${valor ?? "sem-os"}"]`);
    if (!f || !el) return;
    const esq = el.offsetLeft; // a fileira é `relative`: o deslocamento já é dentro dela
    if (esq < f.scrollLeft || esq + el.offsetWidth > f.scrollLeft + f.clientWidth) f.scrollLeft = Math.max(0, esq - 8);
  }, [valor, lista.length]);

  return (
    <div className="space-y-1.5" data-seletor-os>
      <div ref={fileira} className="relative flex items-stretch gap-1.5 overflow-x-auto pb-0.5" role="radiogroup" aria-label="OS da mensagem">
        {lista.map((o) => {
          const { linha1, linha2 } = linhasDoChipOs(o);
          const estado = estadoDaOpcao(o);
          const ativo = valor === o.osId;
          return (
            <button key={o.osId} type="button" role="radio" aria-checked={ativo} onClick={() => onValor(o.osId, o)} className={chipOs(ativo)}
              data-os-opcao={o.osId} data-em-andamento={o.emAndamento || undefined} data-estado-os={estado}
              aria-label={[linha1, linha2, ROTULO_ESTADO_OS[estado].toLowerCase()].filter(Boolean).join(" · ")}>
              <span className="flex items-center gap-1 min-w-0">
                <PontoOs estado={estado} escuro={ativo} />
                <span className="truncate text-xs font-semibold" data-chip-linha1>{linha1}</span>
              </span>
              {linha2 && <span className={cn("block truncate text-xs leading-tight", ativo ? "text-white/85" : "text-ink-muted")} data-chip-linha2>{linha2}</span>}
            </button>
          );
        })}
        <button type="button" role="radio" aria-checked={valor === null} onClick={() => onValor(null, null)} className={chip(valor === null)} data-os-opcao="sem-os">
          {ROTULO_SEM_OS}
        </button>
        {buscar && !buscando && (
          <button type="button" onClick={() => setBuscando(true)} className={cn(chip(false), "inline-flex items-center gap-1")} data-outra-os>
            <Search className="w-3 h-3" aria-hidden /> Outra OS
          </button>
        )}
      </div>
      {estadoEscolhida && estadoEscolhida !== "A_FAZER" && (
        <p className="flex items-center gap-1 px-1 text-xs text-ink-subtle" data-legenda-em-andamento data-selo-estado-os={estadoEscolhida}>
          <PontoOs estado={estadoEscolhida} /> {ROTULO_ESTADO_OS[estadoEscolhida]}
        </p>
      )}
      {buscando && (
        <div className="space-y-1" data-busca-os>
          <label className="relative block">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nº da OS ou cliente" aria-label="Pesquisar outra OS"
              className="w-full rounded-full border border-surface-border pl-3 pr-8 py-1.5 text-sm" data-busca-os-texto />
            <button type="button" onClick={() => { setBuscando(false); setQ(""); }} aria-label="Fechar a pesquisa" className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-subtle"><X className="w-4 h-4" /></button>
          </label>
          {resultado && (
            <p className="px-1 text-xs text-ink-muted" data-busca-os-resultado={resultado}>
              {resultado === "vazio" ? "Nenhuma OS encontrada." : "Não foi possível pesquisar. Tente de novo."}
            </p>
          )}
          {achadas.length > 0 && (
            <div className="flex gap-1.5 flex-wrap">
              {achadas.map((o) => (
                <button key={o.osId} type="button" onClick={() => { setExtra(o); onValor(o.osId, o); setBuscando(false); setQ(""); }} className={chip(false)} data-os-achada={o.osId}>
                  {linhasDoChipOs(o).linha1}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
