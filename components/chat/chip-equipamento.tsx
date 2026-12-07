"use client";

/**
 * A27 — o equipamento da foto num CHIP, embaixo da foto: o atual pela sala ("Diretoria · Split 9.000"). Tocar abre o
 * seletor de equipamento do app (busca, QR, sugestões, por bloco). Vinculado pelas regras (o único da OS, o da
 * atividade em andamento, o do QR): o selo "Automático", com o porquê no (i). Depois de trocar, "Desfazer" volta ao
 * que estava. O mesmo na caixa de escrever e no balão (corrigir depois de enviar).
 */
import { useState } from "react";
import { ChevronDown, Thermometer } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { SeletorEquipamento } from "@/components/equipamento/seletor-equipamento";
import { ROTULO_SEM_EQUIPAMENTO, type EquipamentoFotoTela } from "@/lib/chat/equipamento-foto";

export const ROTULO_ESCOLHER_EQUIPAMENTO = "Escolher equipamento";
export const ROTULO_AUTOMATICO = "Automático";

export function ChipEquipamento({ opcoes, valor, automatico, dica, escolha, onEscolha, sugestoes, urlFoto, resolverQr, titulo = "Equipamento da foto", desabilitado, compacto }: {
  opcoes: readonly EquipamentoFotoTela[];
  /** O que vale agora (null = "Sem equipamento"; undefined = ninguém escolheu e as regras não acharam) */
  valor: string | null | undefined;
  /** Vinculado pelas regras: o selo "Automático" */
  automatico?: boolean;
  /** O porquê (o (i) ao lado) */
  dica?: string | null;
  /** A escolha de quem envia (o que "Desfazer" devolve) */
  escolha: string | null | undefined;
  onEscolha: (id: string | null | undefined) => void;
  sugestoes?: React.ComponentProps<typeof SeletorEquipamento>["sugestoes"];
  urlFoto?: (id: string) => string;
  resolverQr?: (valor: string) => string | null;
  titulo?: string;
  desabilitado?: boolean;
  /** No balão: menor */
  compacto?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  // A escolha de antes da troca (o "Desfazer"); null = nada a desfazer
  const [antes, setAntes] = useState<{ escolha: string | null | undefined } | null>(null);
  const atual = valor ? opcoes.find((o) => o.id === valor) : undefined;
  const rotulo = atual ? atual.titulo : valor === null ? ROTULO_SEM_EQUIPAMENTO : ROTULO_ESCOLHER_EQUIPAMENTO;

  function escolher(id: string | null) {
    if (id === valor) return;
    setAntes({ escolha });
    onEscolha(id);
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5 min-w-0" data-chip-equipamento={valor ?? (valor === null ? "sem" : "")}>
      <button type="button" onClick={() => setAberto(true)} disabled={desabilitado} aria-haspopup="dialog" aria-label={`${titulo}: ${rotulo}`} data-abrir-seletor-equipamento
        className={cn("inline-flex items-center gap-1 rounded-full border max-w-full min-w-0 touch-target disabled:cursor-default disabled:opacity-100",
          compacto ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs font-semibold",
          valor === undefined ? "border-atencao bg-white text-ink" : "border-surface-border bg-surface-alt text-ink")}>
        <Thermometer className="w-3 h-3 shrink-0" aria-hidden />
        <span className="truncate" data-rotulo-chip>{rotulo}</span>
        {!desabilitado && <ChevronDown className="w-3 h-3 shrink-0 text-ink-muted" aria-hidden />}
      </button>
      {automatico && valor && <span className="shrink-0 rounded-full bg-surface-alt px-2 py-0.5 text-[11px] font-semibold text-ink-muted" data-selo-automatico>{ROTULO_AUTOMATICO}</span>}
      {dica && <Dica texto={dica} rotulo={titulo} className="shrink-0" />}
      {antes && !desabilitado && (
        <button type="button" onClick={() => { onEscolha(antes.escolha); setAntes(null); }} className="shrink-0 text-xs font-semibold text-primary-700 touch-target px-1" data-desfazer-equipamento>
          Desfazer
        </button>
      )}
      {aberto && (
        <SeletorEquipamento titulo={titulo} opcoes={opcoes} valor={valor} sugestoes={sugestoes} urlFoto={urlFoto} resolverQr={resolverQr}
          onEscolher={escolher} onFechar={() => setAberto(false)} />
      )}
    </div>
  );
}
