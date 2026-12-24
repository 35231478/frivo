"use client";

import { useEffect, useState } from "react";
import { PackageCheck, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { textoQuantidade } from "@/lib/tecnico/materiais";
import { ABAS_OS, ehAbaOs, previstosALancar, produtoDoPrevisto, type AbaOs } from "@/lib/tecnico/abas-os";
import type { MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import type { ExecucaoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

const chaveAba = (atividadeId: string) => `tec:aba-os:${atividadeId}`;

/** A aba aberta da OS: volta a mesma ao sair do equipamento e voltar (fica na sessão do navegador, por atividade). */
export function useAbaOs(atividadeId: string): [AbaOs, (a: AbaOs) => void] {
  const [aba, setAba] = useState<AbaOs>(() => {
    try { const v = sessionStorage.getItem(chaveAba(atividadeId)); return ehAbaOs(v) ? v : "equipamentos"; } catch { return "equipamentos"; }
  });
  useEffect(() => { try { sessionStorage.setItem(chaveAba(atividadeId), aba); } catch { /* sem armazenamento: só não lembra */ } }, [atividadeId, aba]);
  return [aba, setAba];
}

/** As abas da OS, com o contador de cada uma. Setas do teclado trocam de aba (padrão de abas acessíveis). */
export function AbasOs({ ativa, contadores, onTrocar, abas = ABAS_OS }: { ativa: AbaOs; contadores: Record<AbaOs, string>; onTrocar: (a: AbaOs) => void; /** T2 (13): as do tipo de OS (abasDaOs) */ abas?: readonly { id: AbaOs; rotulo: string }[] }) {
  function teclado(e: React.KeyboardEvent) {
    const i = abas.findIndex((a) => a.id === ativa);
    const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const prox = abas[(i + passo + abas.length) % abas.length].id;
    onTrocar(prox);
    document.getElementById(`aba-os-${prox}`)?.focus();
  }
  // Abas de texto com o contador ao lado, a aberta sublinhada (direção A: discretas, a lista é o principal); na tela
  // estreita o contador desce para baixo do nome em vez de a barra rolar e esconder a última aba
  return (
    <div role="tablist" aria-label="Partes da OS" onKeyDown={teclado} data-abas-os
      className="flex border-b border-surface-border">
      {abas.map((a) => {
        const sel = a.id === ativa;
        return (
          <button key={a.id} type="button" role="tab" id={`aba-os-${a.id}`} aria-selected={sel} aria-controls={`painel-os-${a.id}`} tabIndex={sel ? 0 : -1}
            onClick={() => onTrocar(a.id)} data-aba={a.id}
            className={cn("flex-auto min-w-0 min-h-[44px] -mb-px border-b-2 px-1 py-2 flex flex-wrap items-baseline content-center justify-center gap-x-1 text-center leading-tight touch-target",
              sel ? "border-ink text-ink" : "border-transparent text-ink-muted active:text-ink")}>
            <span className={cn("text-sm whitespace-nowrap", sel ? "font-semibold" : "font-medium")}>{a.rotulo}</span>
            <span className={cn("text-sm tabular-nums", sel ? "font-semibold text-ink-muted" : "font-medium text-ink-subtle")} data-contador-aba={a.id}
              {...(a.id === "equipamentos" ? { "data-atendidos": "" } : {})}>{contadores[a.id]}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Varredura g2-24: o cabeçalho de seção das abas da OS (Materiais, Fotos, Extras e a lista antes de chegar), um jeito
 * só — o título no mesmo tamanho, sem ícone de enfeite, a contagem ao lado e o (i) à direita.
 */
export function CabecalhoSecao({ titulo, contagem, dica, ...dados }: {
  titulo: string; /** Ao lado do título, em cinza ("2") */ contagem?: React.ReactNode; /** O porquê, no (i) */ dica?: string;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <div className="flex items-center gap-2 min-h-[28px]" data-cabecalho-secao {...dados}>
      <h2 className="text-base font-bold text-ink">{titulo}</h2>
      {contagem != null && contagem !== "" && <span className="text-sm font-semibold text-ink-muted tabular-nums">{contagem}</span>}
      {dica && <span className="ml-auto inline-flex"><Dica rotulo={titulo} texto={dica} lado="esquerda" /></span>}
    </div>
  );
}

/** O painel de uma aba: os outros ficam no DOM, escondidos (o que está aberto num modal não se perde ao trocar). */
export function PainelOs({ id, ativa, children }: { id: AbaOs; ativa: AbaOs; children: React.ReactNode }) {
  return (
    <div role="tabpanel" id={`painel-os-${id}`} aria-labelledby={`aba-os-${id}`} hidden={id !== ativa} data-painel={id} className="space-y-3">
      {children}
    </div>
  );
}

/** Busca dos equipamentos da OS (aparece nas OS grandes) */
export function BuscaEquipamentos({ valor, onMudar }: { valor: string; onMudar: (v: string) => void }) {
  return (
    <div className="relative" data-busca-equipamentos>
      <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" aria-hidden />
      <input type="search" value={valor} onChange={(e) => onMudar(e.target.value)} placeholder="Nome, TAG ou local" aria-label="Pesquisar equipamento"
        enterKeyHint="search" className="w-full rounded-card border border-surface-border bg-white pl-10 pr-12 min-h-[48px] text-base" />
      {valor && (
        <button type="button" onClick={() => onMudar("")} aria-label="Limpar busca" data-limpar-busca
          className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center text-ink-muted touch-target">
          <X className="w-5 h-5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/**
 * "Usei o previsto": lança, num toque (com uma confirmação que mostra a lista), os materiais previstos da OS que
 * ainda não foram lançados. Depois cada um se corrige na lista, como qualquer lançamento. Funciona sem sinal.
 */
export function UseiOPrevisto({ x, previstos, registrar }: { x: ExecucaoTela; previstos: readonly MaterialPrevisto[] | undefined; registrar: (ops: NovaOperacao[]) => Promise<void> }) {
  const [gravando, setGravando] = useState(false);
  const faltam = previstosALancar(previstos, x.materiais, x.doEscritorio);
  if (x.bloqueada || !faltam.length) return null;
  async function lancar() {
    const lista = faltam.map((m) => `${m.descricao} · ${textoQuantidade(m.quantidade, m.unidade)}`).join("\n");
    const ok = await confirmar({ titulo: faltam.length === 1 ? "Lançar o material previsto?" : `Lançar os ${faltam.length} materiais previstos?`, mensagem: lista, confirmarTexto: "Lançar" });
    if (!ok) return;
    setGravando(true);
    try {
      await registrar(faltam.map((m) => {
        const produtoId = produtoDoPrevisto(m);
        return {
          tipo: "material" as const, atividadeId: x.atividade.id,
          dados: { clientId: novoClientId(), quantidade: m.quantidade, equipamentoId: null, produtoId, descricao: m.descricao.slice(0, 160), unidade: m.unidade.slice(0, 12) },
        };
      }));
      toast(faltam.length === 1 ? "Material lançado." : `${faltam.length} materiais lançados.`);
    } finally { setGravando(false); }
  }
  return (
    <button type="button" onClick={lancar} disabled={gravando} data-usei-previsto={faltam.length}
      className="w-full rounded-card border border-primary-200 bg-primary-50 text-primary-700 min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 touch-target">
      <PackageCheck className="w-5 h-5" aria-hidden /> Usei o previsto ({faltam.length})
    </button>
  );
}
