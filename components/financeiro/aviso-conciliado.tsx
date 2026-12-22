"use client";

import Link from "next/link";
import { Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatarData, formatarMoeda } from "@/lib/utils";

/** A linha do banco ligada, como o servidor manda no 409 `codigo: "CONCILIADO"` (lib/financeiro/conciliacao-guarda.ts) */
export interface LinhaBancoConciliada { itemId: string; dia: string; valor: number; descricao: string; conta: string; contaId: string }
export interface BloqueioConciliado { erro: string; linhasBanco: LinhaBancoConciliada[]; podeDesfazer: boolean }

/** O que o toast do estorno acrescenta quando a conciliação foi desfeita junto */
export const MSG_LINHA_VOLTOU = " A linha do banco voltou para as pendentes da conciliação.";

/** O corpo de uma resposta de erro é o bloqueio da conciliação? */
export function lerBloqueioConciliado(d: unknown): BloqueioConciliado | null {
  const o = d as { codigo?: unknown; erro?: unknown; linhasBanco?: unknown; podeDesfazer?: unknown } | null;
  if (!o || o.codigo !== "CONCILIADO" || typeof o.erro !== "string") return null;
  return { erro: o.erro, linhasBanco: Array.isArray(o.linhasBanco) ? (o.linhasBanco as LinhaBancoConciliada[]) : [], podeDesfazer: o.podeDesfazer === true };
}

/** Onde a linha do banco está: a conta financeira, no mês dela, na aba Movimentações */
const linkDaLinha = (l: LinhaBancoConciliada) => `/financeiro/contas-financeiras/${encodeURIComponent(l.contaId)}?aba=movimentacoes&mes=${l.dia.slice(0, 7)}`;

/**
 * O aviso de "conciliado com o extrato do banco" (como no Conta Azul: o conciliado só muda depois de desfazer a
 * conciliação). Mostra as linhas do banco ligadas e, quando dá, "Desfazer conciliação e {acao}" — numa transação só,
 * a linha do banco volta para as pendentes e a operação segue.
 */
export function AvisoConciliado({ bloqueio, acao, onDesfazer, ocupado }: {
  bloqueio: BloqueioConciliado;
  /** "estornar", "cancelar"… (o rótulo do botão) */
  acao: string;
  /** Sem esta função (ou sem permissão), só o aviso com o caminho pela Conciliação bancária */
  onDesfazer?: () => void;
  ocupado?: boolean;
}) {
  const pode = bloqueio.podeDesfazer && !!onDesfazer;
  return (
    <div className="rounded-lg border border-atencao/40 bg-atencao-claro px-3 py-2.5 space-y-2 text-sm text-atencao-texto" role="alert" data-aviso-conciliado>
      <p className="flex items-start gap-2">
        <Landmark className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
        <span>Conciliado com o extrato do banco. Para {acao}, desfaça a conciliação antes.</span>
      </p>
      {bloqueio.linhasBanco.length > 0 && (
        <ul className="space-y-1" data-linhas-banco>
          {bloqueio.linhasBanco.map((l) => (
            <li key={l.itemId} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded border border-atencao/30 bg-white/70 px-2 py-1 text-ink">
              <span className="min-w-0">
                <span className="font-medium">{formatarData(new Date(`${l.dia}T12:00:00Z`))}</span>
                <span className="text-ink-muted"> · {l.conta} · </span>
                <span className="break-words">{l.descricao}</span>
              </span>
              <span className="flex items-baseline gap-3">
                <span className="tabular-nums font-semibold">{formatarMoeda(Math.abs(l.valor))}</span>
                <Link href={linkDaLinha(l)} className="text-xs text-primary-700 underline" data-ver-conciliacao>Ver no extrato</Link>
              </span>
            </li>
          ))}
        </ul>
      )}
      {pode ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span className="text-xs">A linha do banco volta para as pendentes da conciliação.</span>
          <Button variant="danger" size="sm" loading={ocupado} onClick={onDesfazer} data-desfazer-conciliacao>
            Desfazer conciliação e {acao}
          </Button>
        </div>
      ) : (
        <p className="text-xs" data-sem-desfazer>Desfazer a conciliação fica na conta financeira, com a permissão Financeiro › Conciliar extrato.</p>
      )}
    </div>
  );
}
