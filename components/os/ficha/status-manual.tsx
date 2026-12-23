"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, RotateCcw, X } from "lucide-react";
import { formatarDataHora, LABELS_STATUS_OS } from "@/lib/utils";
import { ROTULO_ESTAGIO, type EstagioOs } from "@/lib/os/status";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { toast } from "@/components/ui/avisos";

/**
 * O STATUS À MÃO, fora do caminho (ficha da OS, parte 1): o ajuste manual abre pelo menu "Mais" e o aviso aparece
 * só quando o ajuste DIVERGE dos fatos (pede uma decisão). Grava com PUT {status} e PUT {voltarAutomatico}; o
 * servidor confere a permissão.
 */

/** Status que dá para ESCOLHER à mão (Cancelada é o "Cancelar a OS", com confirmação própria). */
const STATUS_MANUAIS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA", "CONCLUIDA"];

/** Quem/quando do último ajuste manual (o histórico é a fonte). */
function ultimoAjuste(os: any) {
  const h = (os.historico ?? []).find((x: any) => x.acao === "Status ajustado manualmente");
  return h ? `${h.usuario?.nome ?? "alguém"} em ${formatarDataHora(h.criadoEm)}` : null;
}

async function enviar(osId: string, corpo: Record<string, unknown>, erroPadrao: string) {
  try {
    const r = await fetch(`/api/ordens/${osId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast(d.erro ?? erroPadrao, "erro"); return null; }
    return d;
  } catch { toast("Sem conexão. Tente de novo.", "erro"); return null; }
}

export function AvisoStatusManual({ os, automatico, onAtualizado, podeEditar }: { os: any; automatico: EstagioOs; onAtualizado: (os: any) => void; podeEditar: boolean }) {
  const [enviando, setEnviando] = useState(false);
  const router = useRouter();
  const quem = ultimoAjuste(os);
  async function voltar() {
    setEnviando(true);
    const d = await enviar(os.id, { voltarAutomatico: true }, "Não foi possível voltar ao automático. Tente de novo.");
    setEnviando(false);
    if (!d) return;
    onAtualizado({ ...d, statusManual: false });
    toast("Status voltou ao automático.", "sucesso");
    router.refresh();
  }
  return (
    <div data-aviso-manual className="flex max-sm:flex-wrap items-start gap-2 text-sm text-atencao-texto bg-atencao-claro rounded-lg px-3 py-2.5">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <p className="flex-1 max-sm:basis-[calc(100%-1.5rem)]">
        Status ajustado à mão para <strong>{LABELS_STATUS_OS[os.status]}</strong>{quem ? ` por ${quem}` : ""}. Pelos fatos, a OS está <strong>{ROTULO_ESTAGIO[automatico]}</strong>.
      </p>
      {podeEditar && (
        <button type="button" onClick={voltar} disabled={enviando} data-voltar-automatico
          className="shrink-0 max-sm:ml-6 max-sm:min-h-11 inline-flex items-center gap-1 text-xs font-semibold text-atencao-texto underline underline-offset-2 disabled:opacity-60">
          <RotateCcw className="w-3.5 h-3.5" /> Voltar ao automático
        </button>
      )}
    </div>
  );
}

/** O painel do ajuste à mão (aberto pelo "Mais"): escolher o status, aplicar ou voltar ao automático. */
export function PainelAjusteStatus({ os, manual, onAtualizado, onFechar }: { os: any; manual: boolean; onAtualizado: (os: any) => void; onFechar: () => void }) {
  const { pode } = usePermissoes();
  const router = useRouter();
  const [valor, setValor] = useState(os.status);
  const [enviando, setEnviando] = useState(false);
  const opcoes = STATUS_MANUAIS.filter((v) => v === os.status || v !== "CONCLUIDA" || pode("ordens", "concluir"));

  async function aplicar() {
    if (valor === os.status) { onFechar(); return; }
    setEnviando(true);
    const d = await enviar(os.id, { status: valor }, "Não foi possível ajustar o status. Tente de novo.");
    setEnviando(false);
    if (!d) return;
    onAtualizado(d);
    onFechar();
    toast(d.statusManual ? "Status ajustado manualmente — o automático fica pausado nesta OS." : "É o que os fatos dizem: a OS segue no automático.", "info");
    router.refresh();
  }
  async function voltarAuto() {
    setEnviando(true);
    const d = await enviar(os.id, { voltarAutomatico: true }, "Não foi possível voltar ao automático. Tente de novo.");
    setEnviando(false);
    if (!d) return;
    onAtualizado(d);
    onFechar();
    toast("Status voltou ao automático.", "sucesso");
    router.refresh();
  }

  return (
    <div data-painel-ajuste className="flex items-center gap-2 flex-wrap text-xs bg-white border border-surface-border rounded-card shadow-card px-4 py-3">
      <span className="text-ink-muted">Ajuste manual (exceção, fica no histórico):</span>
      <select aria-label="Status manual" value={valor} onChange={(e) => setValor(e.target.value)} className="bg-white border border-surface-border rounded-lg px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-acento focus:ring-4 focus:ring-acento/15">
        {opcoes.map((v) => <option key={v} value={v}>{LABELS_STATUS_OS[v]}</option>)}
      </select>
      <button type="button" onClick={aplicar} disabled={enviando} data-aplicar-ajuste className="btn-primary px-3 py-1.5 text-xs">Aplicar</button>
      {manual && (
        <button type="button" onClick={voltarAuto} disabled={enviando} data-painel-voltar-automatico className="btn-secondary px-3 py-1.5 text-xs">Voltar ao automático</button>
      )}
      <button type="button" onClick={onFechar} aria-label="Fechar ajuste" className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page"><X className="w-3.5 h-3.5" /></button>
    </div>
  );
}
