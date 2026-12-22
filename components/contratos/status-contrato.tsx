"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronDown, FileCheck, Loader2, PauseCircle, PenLine, PlayCircle, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { AvisosImpacto } from "@/components/ui/inativar-registro";
import { limparAcaoDaUrl } from "@/lib/contratos/acoes-linha";
import { COR_STATUS_CONTRATO, LABELS_STATUS_CONTRATO, cn } from "@/lib/utils";

/** Uma linha do histórico de status do contrato (a troca de vendedor também mora aqui, com o status igual) */
export type HistoricoStatusItem = { id: string; statusAnterior: string; statusNovo: string; motivo: string | null; createdAt: string | Date; usuario?: { id: string; nome: string } | null };

// Opções de mudança de status (ícone, cor e descrição).
const STATUS_OPCOES: { valor: string; label: string; descricao: string; icone: React.ComponentType<{ className?: string }>; cor: string }[] = [
  { valor: "ATIVO", label: "Ativo", descricao: "Contrato vigente e em execução", icone: CheckCircle2, cor: "text-success-600" },
  // CT-07: o contrato ainda não assinado; ao ativar, nascem as cobranças e a comissão do fechamento
  { valor: "AGUARDANDO_ASSINATURA", label: "Aguardando assinatura", descricao: "Sem cobranças até ser assinado e ativado", icone: PenLine, cor: "text-acento" },
  { valor: "SUSPENSO", label: "Suspenso", descricao: "Suspenso temporariamente", icone: PauseCircle, cor: "text-atencao-texto" },
  { valor: "EM_RENOVACAO", label: "Em renovação", descricao: "Em processo de renovação", icone: RefreshCw, cor: "text-acento" },
  { valor: "ENCERRADO", label: "Encerrado", descricao: "Encerrado naturalmente ao fim da vigência", icone: FileCheck, cor: "text-ink-muted" },
  { valor: "CANCELADO", label: "Cancelado", descricao: "Cancelado antes do prazo", icone: XCircle, cor: "text-atrasado" },
];

/** A pílula do status, só informação (quem não pode mudar, e a edição) */
export function PilulaStatusContrato({ status }: { status: string }) {
  return (
    <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full", COR_STATUS_CONTRATO[status] ?? "bg-surface-linha text-ink-muted")} data-status-contrato={status}>
      {LABELS_STATUS_CONTRATO[status] ?? status}
    </span>
  );
}

/**
 * Anotações 02/12 — a troca de status do contrato é uma AÇÃO da visualização (/contratos/[id]), como o
 * Inativar/Reativar da ficha do cliente: a pílula vira menu (Ativo, Suspenso, Em renovação, Encerrado e, com
 * Contratos › Excluir, Cancelado); antes de confirmar, o impacto (OS agendadas e previsões que caem) e o motivo.
 * Quem não pode editar vê só a pílula. O PATCH /api/contratos/[id]/status confere as mesmas permissões. Mudou: a
 * página recarrega do servidor (o histórico de status e o que a troca cancelou).
 */
export function MudarStatusContrato({ contratoId, status: statusInicial, podeMudar, podeCancelar, atalhoPausar = false, abrirConfirmacaoDe = null }: {
  contratoId: string;
  status: string;
  /** Contratos › editar */
  podeMudar: boolean;
  /** Contratos › excluir (Cancelado tem permissão própria) */
  podeCancelar: boolean;
  /** Item 5 (como no Field): o atalho Pausar no ativo e Retomar no suspenso (a mesma confirmação, com o motivo) */
  atalhoPausar?: boolean;
  /** Frente F, item 4: o "Encerrar" da linha da lista abre a ficha já na confirmação deste status (`?acao=encerrar`) */
  abrirConfirmacaoDe?: string | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(statusInicial);
  const [menuAberto, setMenuAberto] = useState(false);
  const [alvo, setAlvo] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  // O que a troca faria agora (saída de Ativo: OS agendadas e previsões canceladas), antes de confirmar
  const [impacto, setImpacto] = useState<{ avisos: string[] } | "carregando" | null>(null);
  const [salvando, setSalvando] = useState(false);
  // Aberta pela lista: a mesma confirmação do menu (com o impacto e o motivo); o status atual não se confirma de novo
  useEffect(() => {
    if (!abrirConfirmacaoDe) return;
    limparAcaoDaUrl();
    if (podeMudar && abrirConfirmacaoDe !== statusInicial) abrirConfirmacao(abrirConfirmacaoDe);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirConfirmacaoDe]);

  if (!podeMudar) return <PilulaStatusContrato status={status} />;

  function abrirConfirmacao(novo: string) {
    setMenuAberto(false);
    setMotivo("");
    setAlvo(novo);
    setImpacto("carregando");
    fetch(`/api/contratos/${contratoId}/impacto?status=${encodeURIComponent(novo)}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); setImpacto(r.ok && d ? { avisos: d.avisos ?? [] } : { avisos: [] }); })
      .catch(() => setImpacto({ avisos: [] }));
  }

  async function confirmar() {
    if (!alvo) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/contratos/${contratoId}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: alvo, motivo: motivo || undefined }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d?.erro ?? "Não foi possível mudar a situação.", "erro"); setAlvo(null); return; }
      setStatus(alvo);
      router.refresh();
      toast(`Status alterado para “${LABELS_STATUS_CONTRATO[alvo] ?? alvo}”.`);
      setAlvo(null);
    } catch { toast("Erro de conexão: a situação não mudou.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <>
      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuAberto((o) => !o)}
          title="Mudar situação do contrato"
          data-mudar-status-contrato
          className={cn("inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full transition-opacity hover:opacity-80", COR_STATUS_CONTRATO[status] ?? "bg-surface-linha text-ink-muted")}
        >
          {LABELS_STATUS_CONTRATO[status] ?? status} <ChevronDown className="w-3 h-3" />
        </button>
        {menuAberto && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuAberto(false)} />
            <div className="absolute left-0 mt-2 z-50 w-72 bg-white border border-surface-border rounded-card shadow-card-hover p-1.5">
              {/* Cancelar tem permissão própria (Contratos › Excluir): sem ela, a opção não aparece */}
              {STATUS_OPCOES.filter((o) => o.valor !== "CANCELADO" || podeCancelar).map((o) => {
                const atual = o.valor === status;
                return (
                  <button
                    key={o.valor} type="button" disabled={atual}
                    onClick={() => abrirConfirmacao(o.valor)}
                    className={cn("w-full flex items-start gap-2.5 p-2 rounded-lg text-left transition-colors", atual ? "opacity-50 cursor-default" : "hover:bg-surface-alt")}
                  >
                    <o.icone className={cn("w-4 h-4 mt-0.5 shrink-0", o.cor)} />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-ink">{o.label}{atual && " (atual)"}</span>
                      <span className="block text-xs text-ink-muted">{o.descricao}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
      {/* CT-07: o contrato aguardando assinatura tem o atalho do passo seguinte (a mesma confirmação, para Ativo) */}
      {status === "AGUARDANDO_ASSINATURA" && (
        <button type="button" onClick={() => abrirConfirmacao("ATIVO")} data-assinado-ativar
          className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border border-success-600/30 text-success-600 hover:bg-success-50">
          <CheckCircle2 className="w-3 h-3" aria-hidden /> Assinado: ativar
        </button>
      )}
      {atalhoPausar && status === "ATIVO" && (
        <button type="button" onClick={() => abrirConfirmacao("SUSPENSO")} data-pausar-contrato title="Suspender o contrato temporariamente"
          className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border border-atencao/30 text-atencao-texto hover:bg-atencao-claro">
          <PauseCircle className="w-3 h-3" aria-hidden /> Suspender
        </button>
      )}
      {atalhoPausar && status === "SUSPENSO" && (
        <button type="button" onClick={() => abrirConfirmacao("ATIVO")} data-retomar-contrato title="Voltar o contrato para Ativo"
          className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border border-success-600/30 text-success-600 hover:bg-success-50">
          <PlayCircle className="w-3 h-3" aria-hidden /> Retomar
        </button>
      )}

      {/* Confirmação da mudança de status (Modal da casa: Esc, X, foco e voltar do aparelho; gravando, não fecha) */}
      <Modal aberto={!!alvo} onFechar={() => { if (!salvando) setAlvo(null); }} tamanho="sm"
        titulo={alvo ? `Mudar status para “${LABELS_STATUS_CONTRATO[alvo] ?? alvo}”?` : ""}>
        {alvo && (
          <div className="space-y-4" data-confirmar-status-contrato={alvo}>
            <p className="text-sm text-ink-muted">{STATUS_OPCOES.find((o) => o.valor === alvo)?.descricao}</p>
            {impacto === "carregando"
              ? <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Verificando o que muda…</p>
              : <AvisosImpacto avisos={impacto?.avisos} />}
            <div>
              <label className="text-xs font-semibold text-ink">Motivo (opcional)</label>
              <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder="Ex: distrato solicitado pelo cliente, pausa por inadimplência…" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setAlvo(null)} disabled={salvando}>Cancelar</Button>
              <Button type="button" variant="primary" loading={salvando} disabled={impacto === "carregando"} onClick={confirmar}>Confirmar</Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
