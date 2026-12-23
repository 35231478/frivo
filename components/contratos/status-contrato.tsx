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
import { Dica } from "@/components/ui/dica";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { InputData } from "@/components/ui/input-data";
import type { SugestaoEncerramento } from "@/lib/contratos/encerramento";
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
  const [status, setStatus] = useState(statusInicial);
  const [menuAberto, setMenuAberto] = useState(false);
  const [alvo, setAlvo] = useState<string | null>(null);
  // Aberta pela lista: a mesma confirmação do menu (com o impacto e o motivo); o status atual não se confirma de novo
  useEffect(() => {
    if (!abrirConfirmacaoDe) return;
    limparAcaoDaUrl();
    if (podeMudar && abrirConfirmacaoDe !== statusInicial) abrirConfirmacao(abrirConfirmacaoDe);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirConfirmacaoDe]);
  // Esc fecha o menu, como nos outros menus
  useEffect(() => {
    if (!menuAberto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); setMenuAberto(false); } };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [menuAberto]);

  if (!podeMudar) return <PilulaStatusContrato status={status} />;

  function abrirConfirmacao(novo: string) { setMenuAberto(false); setAlvo(novo); }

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

      {alvo && <JanelaStatusContrato key={alvo} contratoId={contratoId} alvo={alvo} onFechar={() => setAlvo(null)} onMudou={setStatus} />}
    </>
  );
}

/* ───────── D5: o proporcional e a multa sugeridos ao Encerrar ───────── */

type CobrarAoEncerrar = { prop: boolean; valorProp: number | null; multa: boolean; valorMulta: number | null; vencMulta: string };
const SEM_COBRAR: CobrarAoEncerrar = { prop: false, valorProp: null, multa: false, valorMulta: null, vencMulta: "" };

/** A sugestão vem marcada e preenchida; a pessoa desmarca ou edita antes de confirmar */
function cobrarDaSugestao(s: SugestaoEncerramento | null | undefined): CobrarAoEncerrar {
  if (!s) return SEM_COBRAR;
  return {
    prop: !!s.proporcional, valorProp: s.proporcional?.proporcional ?? null,
    multa: !!s.multa, valorMulta: s.multa?.valor ?? null, vencMulta: s.multa?.vencimento ?? "",
  };
}

/** Marcado tem de ter valor maior que zero (e a multa, vencimento) */
function cobrarValido(c: CobrarAoEncerrar) {
  if (c.prop && !(c.valorProp && c.valorProp > 0)) return false;
  if (c.multa && (!(c.valorMulta && c.valorMulta > 0) || !c.vencMulta)) return false;
  return true;
}

function corpoDoCobrar(alvo: string, impacto: { sugestao?: SugestaoEncerramento } | "carregando" | null, c: CobrarAoEncerrar) {
  if (alvo !== "ENCERRADO" || !impacto || impacto === "carregando" || !impacto.sugestao) return {};
  const s = impacto.sugestao;
  return {
    ...(c.prop && s.proporcional ? { proporcional: { contaId: s.proporcional.contaId, valor: c.valorProp } } : {}),
    ...(c.multa && s.multa ? { multa: { valor: c.valorMulta, vencimento: c.vencMulta } } : {}),
  };
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function CobrarAoEncerrarCampos({ sugestao, valor, onChange }: { sugestao: SugestaoEncerramento; valor: CobrarAoEncerrar; onChange: (v: CobrarAoEncerrar) => void }) {
  const { proporcional: p, multa: m } = sugestao;
  if (!p && !m) return null;
  const caixa = "mt-0.5 w-4 h-4 rounded border-surface-border text-primary-600 focus:ring-primary-500";
  return (
    <div className="rounded-lg border border-surface-border p-3 space-y-3" data-cobrar-ao-encerrar>
      <p className="text-xs font-semibold text-ink">Ao encerrar, cobrar (sugestão: confira os valores)</p>
      {p && (
        <div className="space-y-1.5" data-sugestao-proporcional>
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
            <input type="checkbox" className={caixa} checked={valor.prop} onChange={(e) => onChange({ ...valor, prop: e.target.checked })} />
            <span>
              Proporcional de {MESES[p.refMes - 1]}: {p.dias} de {p.diasNoMes} dias
              <Dica rotulo="Conta do proporcional" texto={`${p.conta}. Só esta cobrança muda; as seguintes saem.`} className="ml-1" />
            </span>
          </label>
          {valor.prop && (
            <InputDinheiro valor={valor.valorProp} onChange={(v) => onChange({ ...valor, valorProp: v })} aria-label="Valor proporcional" className="ml-6 max-w-[11rem]" />
          )}
        </div>
      )}
      {m && (
        <div className="space-y-1.5" data-sugestao-multa>
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
            <input type="checkbox" className={caixa} checked={valor.multa} onChange={(e) => onChange({ ...valor, multa: e.target.checked })} />
            <span>
              Multa de rescisão
              <Dica rotulo="Conta da multa" texto={`${m.conta}. Vira uma conta a receber avulsa do cliente.`} className="ml-1" />
            </span>
          </label>
          {valor.multa && (
            <div className="ml-6 flex flex-wrap gap-2">
              <InputDinheiro valor={valor.valorMulta} onChange={(v) => onChange({ ...valor, valorMulta: v })} aria-label="Valor da multa" className="max-w-[11rem]" />
              <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                Vencimento
                <InputData value={valor.vencMulta} onChange={(v) => onChange({ ...valor, vencMulta: v })} aria-label="Vencimento da multa" className="w-36" />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A confirmação da mudança de status, comum ao menu da pílula e ao "Outras ações" do contrato (Encerrar, Cancelar): o
 * que a troca faria agora (OS agendadas e previsões canceladas) e o motivo. Quem grava é PATCH /api/contratos/[id]/status.
 */
export function JanelaStatusContrato({ contratoId, alvo, onFechar, onMudou, titulo, confirmar: textoConfirmar = "Confirmar" }: {
  contratoId: string; alvo: string; onFechar: () => void; onMudou?: (status: string) => void; titulo?: string; confirmar?: string;
}) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  // O que a troca faria agora (saída de Ativo: OS agendadas e previsões canceladas), antes de confirmar
  const [impacto, setImpacto] = useState<{ avisos: string[]; sugestao?: SugestaoEncerramento } | "carregando" | null>("carregando");
  // D5: ao Encerrar, o proporcional e a multa sugeridos (editáveis); só viram cobrança no Confirmar
  const [cobrar, setCobrar] = useState<CobrarAoEncerrar>(SEM_COBRAR);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/contratos/${contratoId}/impacto?status=${encodeURIComponent(alvo)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        setImpacto(r.ok && d ? { avisos: d.avisos ?? [], sugestao: d.sugestao } : { avisos: [] });
        setCobrar(cobrarDaSugestao(r.ok ? d?.sugestao : null));
      })
      .catch(() => { if (vivo) setImpacto({ avisos: [] }); });
    return () => { vivo = false; };
  }, [contratoId, alvo]);

  async function confirmar() {
    setSalvando(true);
    try {
      const res = await fetch(`/api/contratos/${contratoId}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: alvo, motivo: motivo || undefined, ...corpoDoCobrar(alvo, impacto, cobrar) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d?.erro ?? "Não foi possível mudar a situação.", "erro"); onFechar(); return; }
      onMudou?.(alvo);
      router.refresh();
      toast(d?.multa ? `Contrato encerrado. Multa lançada: ${d.multa.numero}.` : `Situação alterada para “${LABELS_STATUS_CONTRATO[alvo] ?? alvo}”.`);
      onFechar();
    } catch { toast("Erro de conexão: a situação não mudou.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={() => { if (!salvando) onFechar(); }} tamanho="sm" titulo={titulo ?? `Mudar a situação para “${LABELS_STATUS_CONTRATO[alvo] ?? alvo}”?`}>
      <div className="space-y-4" data-confirmar-status-contrato={alvo}>
        <p className="text-sm text-ink-muted">{STATUS_OPCOES.find((o) => o.valor === alvo)?.descricao}</p>
        {impacto === "carregando"
          ? <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Verificando o que muda…</p>
          : <AvisosImpacto avisos={impacto?.avisos} />}
        {alvo === "ENCERRADO" && impacto !== "carregando" && impacto?.sugestao && (
          <CobrarAoEncerrarCampos sugestao={impacto.sugestao} valor={cobrar} onChange={setCobrar} />
        )}
        <div>
          <label className="text-xs font-semibold text-ink">Motivo (opcional)</label>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder="Ex: distrato solicitado pelo cliente, pausa por inadimplência…" />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>Voltar</Button>
          <Button type="button" variant="primary" loading={salvando} disabled={impacto === "carregando" || !cobrarValido(cobrar)} onClick={confirmar}>{textoConfirmar}</Button>
        </div>
      </div>
    </Modal>
  );
}
