"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCheck, CopyCheck, ExternalLink } from "lucide-react";
import { formatarMoeda } from "@/lib/utils";
import { LABELS_STATUS_CONTA_PAGAR } from "@/lib/financeiro-status";
import { API_DESPESAS_DUPLICADAS, MSG_DUPLICADAS } from "@/lib/financeiro/despesas-duplicadas";
import type { GrupoNaTela } from "@/lib/financeiro/despesas-duplicadas-server";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { confirmar, toast } from "@/components/ui/avisos";

const dia = (iso: string) => iso.split("-").reverse().join("/");
const SEM_PERMISSAO = "Sem permissão para editar contas a pagar (Financeiro › Fluxo de caixa).";
const botao = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-2 text-sm font-medium text-ink hover:bg-surface-alt disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap";

/**
 * Cobrança C5: a conferência das despesas possivelmente duplicadas. Cada grupo mostra as contas parecidas (abrir
 * cada uma no painel da despesa, onde se cancela a que sobrou) e o "Não são duplicadas", que tira o grupo do sino.
 */
export function DespesasDuplicadas({ grupos }: { grupos: GrupoNaTela[] }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeMarcar = pode("financeiro", "fluxoCaixa");
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function naoSao(g: GrupoNaTela) {
    const ok = await confirmar({
      titulo: "Não são duplicadas?",
      mensagem: `As ${g.contas.length} contas saem do aviso. Uma conta nova igual traz o aviso de volta.`,
      confirmarTexto: "Não são duplicadas",
    });
    if (!ok) return;
    setOcupado(g.chave);
    try {
      const res = await fetch(API_DESPESAS_DUPLICADAS, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contas: g.contas.map((c) => c.id) }),
      });
      if (!res.ok) { toast((await res.json().catch(() => null))?.erro ?? MSG_DUPLICADAS.falhou, "erro"); return; }
      toast(MSG_DUPLICADAS.conferidas);
      router.refresh();
    } catch {
      toast(MSG_DUPLICADAS.falhou, "erro");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 min-w-0">
        <Link href="/financeiro/contas-pagar" className="p-2 bg-surface-alt rounded-lg text-ink-muted hover:text-ink shrink-0" aria-label="Voltar a Contas a pagar" data-voltar-contas-pagar><ArrowLeft className="w-5 h-5" /></Link>
        <div className="min-w-0">
          <h1 className="page-title">Despesas possivelmente duplicadas</h1>
          <p className="text-sm text-ink-muted">{MSG_DUPLICADAS.explicacao}</p>
        </div>
      </div>

      {grupos.length === 0 ? (
        <div className="card px-4 py-10 text-center text-sm text-ink-muted" data-duplicadas-vazio>
          <CopyCheck className="w-8 h-8 mx-auto mb-2 text-ink-faint" aria-hidden />
          {MSG_DUPLICADAS.vazio}
        </div>
      ) : (
        <ul className="space-y-3" data-grupos-duplicados>
          {grupos.map((g) => (
            <li key={g.chave} className="card overflow-hidden" data-grupo-duplicado={g.chave}>
              <div className="flex items-start sm:items-center justify-between gap-3 px-4 py-3 border-b border-surface-border flex-col sm:flex-row">
                <div className="min-w-0">
                  <p className="font-semibold text-ink sm:truncate" data-grupo-fornecedor>{g.fornecedor}</p>
                  <p className="text-sm text-ink-muted">
                    <span className="font-medium text-ink tabular-nums" data-grupo-valor>{formatarMoeda(g.valor)}</span>
                    {" · "}vencimento <span data-grupo-vencimento>{dia(g.vencimento)}</span>{" · "}{g.contas.length} contas
                  </p>
                </div>
                <button type="button" className={botao} onClick={() => naoSao(g)} disabled={!podeMarcar || ocupado === g.chave}
                  title={podeMarcar ? "Tirar este grupo do aviso" : SEM_PERMISSAO} data-nao-sao-duplicadas>
                  <CheckCheck className="w-4 h-4" /> {ocupado === g.chave ? "Marcando…" : "Não são duplicadas"}
                </button>
              </div>
              {g.todasPagas && <p className="px-4 py-2.5 text-sm text-atencao-texto bg-atencao-claro border-b border-surface-border" data-todas-pagas>{MSG_DUPLICADAS.todasPagas}</p>}
              <ul className="divide-y divide-surface-border">
                {g.contas.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 max-sm:flex-wrap max-sm:gap-y-1 px-4 py-2.5 text-sm" data-conta-duplicada={c.id}>
                    <span className="text-ink-muted tabular-nums whitespace-nowrap shrink-0">nº {c.numero}</span>
                    <span className="min-w-0 flex-1 max-sm:order-last max-sm:basis-full sm:truncate text-ink" title={c.descricao}>{c.descricao}</span>
                    <span className="text-ink-muted whitespace-nowrap" data-conta-status>{LABELS_STATUS_CONTA_PAGAR[c.status] ?? c.status}</span>
                    {c.conferida && <span className="text-xs text-ok whitespace-nowrap" data-conta-conferida>conferida</span>}
                    <Link href={c.href} className="inline-flex items-center gap-1 text-primary-600 hover:underline whitespace-nowrap shrink-0 max-sm:ml-auto max-sm:py-2" data-abrir-conta>
                      Abrir <ExternalLink className="w-3.5 h-3.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
