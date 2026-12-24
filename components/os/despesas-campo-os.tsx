"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, ReceiptText } from "lucide-react";
import { formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { PAGAMENTO_ESCRITORIO, type StatusDespesa } from "@/lib/tecnico/despesas";
import { SEM_COMPROVANTE } from "@/lib/execucao/despesa-escritorio";
import type { DespesaEscritorio } from "@/lib/execucao/despesas";
import { textoLitros } from "@/lib/execucao/veiculo-despesa";
import { AdicionarDespesa, type AtividadeDaDespesa } from "@/components/os/ficha/adicionar-despesa";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const TOM: Record<StatusDespesa, TomStatus> = { PENDENTE: "atencao", APROVADA: "ok", RECUSADA: "atrasado" };
const ROTULO: Record<StatusDespesa, string> = { PENDENTE: "A aprovar", APROVADA: "Aprovada", RECUSADA: "Recusada" };

/**
 * A aba DESPESAS da OS (como no Field): a lista das despesas de campo desta OS e "Adicionar despesa"; sem nenhuma, o
 * vazio do Field (o 0, "Nenhuma despesa adicionada." e o texto curto). O custo da OS soma só as aprovadas.
 * "Adicionar despesa" abre a janela do Field (components/os/ficha/adicionar-despesa.tsx): o escritório lança em nome do
 * colaborador e a despesa entra "a aprovar", como a do app. Sem permissão de editar a OS, ou com a OS cancelada, o
 * botão fica desabilitado com o motivo.
 */
/**
 * O que a despesa virou no financeiro (nativo): paga pelo colaborador e aprovada → conta a pagar de reembolso, criada
 * sozinha na aprovação (lib/execucao/despesas.ts → ligarAoReembolso); paga pela empresa (decisão de 12/12) → conta a
 * pagar JÁ PAGA na conta ou no cartão que pagou, também criada na aprovação. O custo da OS e a conta são o mesmo registro.
 */
export function noFinanceiro(d: Pick<DespesaEscritorio, "status" | "pagamento" | "reembolso" | "contaPagar"> & { contaQuePagou?: string | null }): string {
  if (d.status === "RECUSADA") return "Recusada: não entra no custo nem no financeiro.";
  if (d.status === "PENDENTE") return d.pagamento === "PROPRIO" ? "Ao aprovar, vira conta a pagar de reembolso ao colaborador." : "Ao aprovar, vira conta a pagar já paga na conta ou no cartão da empresa.";
  const situacao = (st: string) => (st === "PAGO_TOTAL" ? "paga" : st === "CANCELADO" ? "cancelada" : "a pagar");
  if (d.pagamento === "EMPRESA") {
    return d.contaPagar ? `Conta a pagar ${d.contaPagar.numero} · ${situacao(d.contaPagar.status)}${d.contaQuePagou ? ` em ${d.contaQuePagou}` : ""}.` : "Paga pela empresa: aprovada antes da conta automática (só no custo da OS).";
  }
  const conta = d.reembolso ?? d.contaPagar;
  if (conta) return `Reembolso na conta a pagar ${conta.numero} · ${situacao(conta.status)}.`;
  return "Aprovada: reembolso sem conta ligada.";
}

/** Por que "Adicionar despesa" está desabilitado (null = pode lançar) */
export function motivoSemAdicionarDespesa(o: { podeEditar: boolean; cancelada: boolean; atividades: number }): string | null {
  if (!o.podeEditar) return "Lançar despesa pede a permissão de editar ordens de serviço.";
  if (o.cancelada) return "A OS está cancelada: reabra antes de lançar despesa.";
  if (!o.atividades) return "Crie uma atividade na OS antes: a despesa fica ligada a ela.";
  return null;
}
/**
 * VO-14: o "Abrir no financeiro" da aba Despesas. O filtro `os` do financeiro é o campo "Nº da OS" (busca pelo número);
 * antes ia o id interno da OS e a lista abria vazia. Vai em "Todas", como a aba (que mostra a aprovar, aprovadas e recusadas).
 */
export function hrefDespesasDaOs(numero: string): string {
  return `/financeiro/despesas-campo?${new URLSearchParams({ os: numero, situacao: "TODAS" }).toString()}`;
}

export function DespesasCampoOs({ osId, osNumero, atividades = [], podeEditar = false, cancelada = false, onContagem }: {
  osId: string; osNumero?: string; atividades?: AtividadeDaDespesa[]; podeEditar?: boolean; cancelada?: boolean;
  /** O número de despesas, para o selo da aba acompanhar (a lançada aqui conta na hora) */
  onContagem?: (n: number) => void;
}) {
  const [lista, setLista] = useState<DespesaEscritorio[] | null>(null);
  const [aberta, setAberta] = useState(false);
  const [versao, setVersao] = useState(0);
  const [falhou, setFalhou] = useState(false);
  const contagem = useRef(onContagem);
  contagem.current = onContagem;
  const motivo = motivoSemAdicionarDespesa({ podeEditar, cancelada, atividades: atividades.length });
  useEffect(() => {
    let vivo = true;
    fetch(`/api/ordens/${osId}/despesas-campo`, { cache: "no-store" })
      .then(async (r) => (r.ok ? (await r.json())?.despesas : null))
      .then((l) => {
        if (!vivo) return;
        setLista(Array.isArray(l) ? l : []); setFalhou(!Array.isArray(l));
        if (Array.isArray(l)) contagem.current?.(l.length);
      }, () => { if (vivo) { setLista([]); setFalhou(true); } });
    return () => { vivo = false; };
  }, [osId, versao]);
  if (lista === null) return <p className="text-sm text-ink-muted py-6 text-center" aria-busy="true">Carregando as despesas…</p>;
  const botao = motivo ? (
    <span title={motivo} className="inline-flex">
      <button type="button" disabled aria-disabled="true" aria-label={`Adicionar despesa: ${motivo}`} data-adicionar-despesa
        className="btn-secondary inline-flex items-center gap-1.5 px-3 opacity-60 cursor-not-allowed">
        Adicionar despesa <Plus className="w-4 h-4" aria-hidden />
      </button>
    </span>
  ) : (
    <button type="button" onClick={() => setAberta(true)} data-adicionar-despesa className="btn-primary inline-flex items-center gap-1.5 px-3">
      Adicionar despesa <Plus className="w-4 h-4" aria-hidden />
    </button>
  );
  const janela = aberta && <AdicionarDespesa osId={osId} atividades={atividades} onFechar={() => setAberta(false)} onLancada={() => setVersao((v) => v + 1)} />;
  if (falhou && !lista.length) return <section className="rounded-card bg-white border border-surface-border"><ErroAoCarregar oque="as despesas" onTentar={() => setVersao((v) => v + 1)} /></section>;
  if (!lista.length) return (
    <section className="rounded-card bg-white border border-surface-border p-4" data-despesas-vazio>
      <PrimeiraVez zero frase="Nenhuma despesa adicionada." texto="As despesas lançadas nesta OS aparecem aqui." acao={botao} />
      {janela}
    </section>
  );
  const custo = Math.round(lista.filter((d) => d.status === "APROVADA").reduce((t, d) => t + d.valor, 0) * 100) / 100;
  return (
    <section className="rounded-card bg-white border border-surface-border p-4 space-y-3" data-secao-despesas-campo>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-ink inline-flex items-center gap-2">
          <ReceiptText className="w-4 h-4 text-ink-muted" /> Despesas de campo
          <Dica rotulo="Despesas de campo" texto="Lançadas pelo técnico no app ou pelo escritório, aqui. O custo da OS soma só as aprovadas." />
        </h3>
        <span className="text-sm text-ink-muted ml-auto">Custo aprovado <span className="font-bold text-ink tabular-nums" data-custo-despesas>{formatarMoeda(custo)}</span></span>
        {botao}
      </div>
      <ul className="divide-y divide-surface-linha">
        {lista.map((d) => (
          <li key={d.id} className="py-2 flex flex-wrap items-center gap-2 text-sm" data-despesa-os={d.status}>
            <span className="font-medium text-ink">{d.categoriaNome}</span>
            <span className="text-ink-muted">{d.colaborador} · {d.data.split("-").reverse().join("/")} · {PAGAMENTO_ESCRITORIO[d.pagamento]}{d.litros != null ? ` · ${textoLitros(d.litros)}` : ""}{d.veiculo ? ` · ${d.veiculo.placa}` : ""}</span>
            <StatusPill tom={TOM[d.status]} tamanho="sm">{ROTULO[d.status]}</StatusPill>
            {d.temFoto === false && <span className="rounded-full border border-surface-border bg-surface-page px-2 py-0.5 text-xs text-ink-muted" data-sem-comprovante>{SEM_COMPROVANTE}</span>}
            <span className="ml-auto font-semibold text-ink tabular-nums">{formatarMoeda(d.valor)}</span>
            <span className="basis-full text-xs text-ink-muted" data-despesa-financeiro>{noFinanceiro(d)}</span>
            {d.descricao && <span className="basis-full text-xs text-ink whitespace-pre-line break-words line-clamp-3" title={d.descricao} data-despesa-observacao>{d.descricao}</span>}
          </li>
        ))}
      </ul>
      <Link href={hrefDespesasDaOs(osNumero ?? osId)} className="text-sm text-acento hover:underline" data-abrir-despesas-os>Abrir no financeiro</Link>
      {janela}
    </section>
  );
}
