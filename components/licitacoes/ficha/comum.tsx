"use client";

import type { ReactNode } from "react";
import { FileSearch } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import type { FichaLicitacao } from "@/lib/licitacoes/ficha-servidor";

/** A ficha como a rota devolve (com o que a pessoa vê de contratos e documentos) */
export type Ficha = FichaLicitacao & { veContratos: boolean; veObras: boolean; veDocumentos: boolean };

/** O que a casca passa para cada aba */
export interface PropsAba {
  f: Ficha;
  podeEditar: boolean;
  /** Uma ação da ficha (POST /ficha): grava, avisa e recarrega; devolve a resposta ou null (o erro já foi avisado ou vem nos campos) */
  acao: (corpo: Record<string, unknown>, msg?: string | null, op?: { campos?: (c: Record<string, string>) => void }) => Promise<Record<string, unknown> | null>;
  recarregar: () => Promise<void>;
}

/** POST /api/licitacoes/[id]/ficha: toast de erro (ou os campos), toast da mensagem ao gravar */
export async function enviarAcao(id: string, corpo: Record<string, unknown>, msg: string | null | undefined, campos?: (c: Record<string, string>) => void): Promise<Record<string, unknown> | null> {
  const r = await fetch(`/api/licitacoes/${id}/ficha`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r) { toast("Sem conexão: nada foi salvo. Tente de novo.", "erro"); return null; }
  if (!r.ok) {
    if (campos && d?.campos) campos({ geral: d.erro ?? "Não foi possível salvar. Tente de novo.", ...d.campos });
    else toast(d?.erro ?? "Não foi possível salvar. Tente de novo.", "erro");
    return null;
  }
  if (msg) toast(msg);
  return (d ?? {}) as Record<string, unknown>;
}

/** Número digitado (vírgula decimal, milhar com ponto) para mandar como texto: a rota valida */
export const soNumero = (v: string) => v.replace(/[^\d.,]/g, "");
export const num = (n: number | null | undefined, casas = 2) => (n == null ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas }));
/** Valor em dinheiro para campo editável: sempre com centavos (82 vira "82,00") */
export const dinheiro = (n: number | null | undefined, casas = 2) => (n == null ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: Math.max(2, casas) }));
export const pct = (n: number | null | undefined) => (n == null ? "—" : `${(n * 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

/** De onde saiu (a página do edital e o trecho): todo achado e o que ele criou mostram a origem */
export function Origem({ pagina, trecho, licitacaoId }: { pagina: number | null; trecho: string | null; licitacaoId: string }) {
  if (pagina == null && !trecho) return null;
  return (
    <span className="flex items-start gap-1 text-xs text-ink-muted" data-origem>
      <FileSearch className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0">
        {pagina != null && (
          <a href={`/api/licitacoes/${licitacaoId}/arquivo?inline=1#page=${pagina}`} target="_blank" rel="noreferrer" className="font-medium text-acento hover:underline" data-origem-pagina={pagina}>
            Página {pagina}
          </a>
        )}
        {trecho && <span className="italic">{pagina != null ? " · " : ""}“{trecho}”</span>}
      </span>
    </span>
  );
}

/** Um bloco da aba: título curto, ações à direita */
export function Bloco({ titulo, acoes, children, dado }: { titulo: string; acoes?: ReactNode; children: ReactNode; dado?: string }) {
  return (
    <section className="rounded-lg border border-surface-border bg-surface-card p-4 space-y-3" data-bloco={dado}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{titulo}</h2>
        {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
      {children}
    </section>
  );
}

/** Linha de dado (rótulo em cima) */
export function Dado({ rotulo, children, dado }: { rotulo: string; children: ReactNode; dado?: string }) {
  return (
    <div data-dado={dado}>
      <dt className="text-xs text-ink-muted">{rotulo}</dt>
      <dd className="text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}
