"use client";

import { ContasReceberVinculadas, type ContaVinculada } from "@/components/financeiro/contas-receber-vinculadas";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { Button } from "@/components/ui/button";
import { formatarMoeda, formatarData, LABELS_STATUS_MEDICAO } from "@/lib/utils";
import { ClipboardCheck, Plus, Receipt, ExternalLink } from "lucide-react";
import { NotasFiscais } from "@/components/fiscal/nfse-notas";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { MSG_OS_GARANTIA_NAO_COBRA } from "@/lib/garantia/regras";
import { useModulos } from "@/components/providers/modulos-provider";
import { BotaoFaturar, type FaturaExistente, type FaturamentoOrigem } from "@/components/faturamento/botao-faturar";
import { EtiquetaPedido, type PedidoDaLinha } from "@/components/pedido-cliente/etiqueta-pedido";
import { rotuloFatura } from "@/lib/faturamento/fatura-detalhe";
import { tudoFaturado } from "@/lib/faturamento/fatura";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

const COR_MEDICAO: Record<string, string> = {
  RASCUNHO: "bg-surface-linha text-ink-muted",
  AGUARDANDO_APROVACAO: "bg-acento-claro text-acento",
  AGUARDANDO_PC: "bg-atencao-claro text-atencao-texto",
  PC_RECEBIDO: "bg-ok-claro text-ok-texto",
  NF_EMITIDA: "bg-acento-claro text-acento",
  PAGO: "bg-ok-claro text-ok-texto",
  CANCELADA: "bg-atrasado-claro text-atrasado-texto",
};

interface MedicaoResumo { id: string; numero: string; status: string; valorTotal: unknown; criadoEm: string | Date; avulsa?: boolean | null }

/**
 * Aba Financeiro da OS. OS avulsa (sem contrato): "Faturar" — vira a fatura (medição avulsa já
 * liberada) e abre a emissão da NFS-e. OS de contrato: entra numa medição oficial ("Gerar medição").
 * A antiga "medição interna" (OsMedicao) saiu: nunca virava conta a receber.
 */
export function OsFinanceiro({ osId, temContrato, concluida, fatura, faturamento, nadaACobrar, materiaisCampo = null, emGarantia = false, medicoes: iniciais, itensOrcamento, contasReceber = [], abrirNfse, onAbriuNfse, onAba, pedidoCliente = null, conferirAntes = null }: {
  /** "Faturar espera a conferência" e a pessoa confere: o botão que abre o painel Conferir, no lugar do Faturar que o servidor recusaria */
  conferirAntes?: { rotulo: string; abrir: () => void } | null;
  /** O pedido do cliente desta OS (a etiqueta ao lado do Faturar); null = o cliente não exige */
  pedidoCliente?: PedidoDaLinha | null;
  /** Lote 8: OS de garantia (não gera cobrança) */
  emGarantia?: boolean;
  osId: string; temContrato?: boolean; medicoes: MedicaoResumo[]; itensOrcamento: any[];
  /** Faturar só com a OS concluída */
  concluida?: boolean;
  /** A fatura/medição viva que já cobre esta OS (nunca fatura de novo) */
  fatura?: FaturaExistente | null;
  /** P5: total, faturado, saldo e as faturas da OS avulsa (pode ser faturada em partes) */
  faturamento?: FaturamentoOrigem | null;
  /** QA-04: concluída sem nada a cobrar (nenhum item executado nem adicional "Cobrar" com preço) */
  nadaACobrar?: boolean;
  /** PJ4.2: como o contrato cobra o material de campo (a parte dele não entra na medição da OS) */
  materiaisCampo?: string | null;
  /** Contas a receber da OS (medição ou orçamento ligado) — o outro lado do vínculo da conta */
  contasReceber?: ContaVinculada[];
  /** Botão "Emitir NFS-e" do cabeçalho: abre a emissão ao chegar na aba */
  abrirNfse?: boolean; onAbriuNfse?: () => void;
  /** Leva a outra aba da OS (ex.: Comercial, onde os itens são marcados como executados) */
  onAba?: (aba: string) => void;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  // Loja de Módulos: Financeiro desligado = a aba mostra o histórico (medições, contas), sem faturar nem gerar medição
  const temFinanceiro = useModulos().tem("financeiro");
  const semNadaACobrar = temFinanceiro && temContrato && !!nadaACobrar;
  // O material de campo que o contrato cobra por fora: diz onde ele é cobrado, em vez de "nada a cobrar"
  const materialPorFora = !(materiaisCampo === "A_PARTE" || materiaisCampo === "JUNTO_FATURA") || !itensOrcamento.some((i: any) => i.materialCampoId) ? null
    : materiaisCampo === "A_PARTE" ? "Nada a faturar nesta OS: o material de campo é cobrado à parte, na aba Produtos."
      : "Nada a faturar nesta OS: o material de campo entra na fatura do mês do contrato.";
  const [medicoes] = useState(iniciais);
  const { salvando: gerando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  const [erro, setErro] = useState("");

  // Orçamento de ponta a ponta (22/12): os itens pelo preço que o cliente aprovou (desconto e ISS do orçamento de
  // origem), como o "A faturar" cobra; sem o cálculo do servidor, a soma dos itens como estão na OS
  const [aprovados, setAprovados] = useState<{ orcado: number; executado: number } | null>(faturamento?.itensAprovados ?? null);
  useEffect(() => {
    if (temContrato || faturamento?.itensAprovados) return;
    let vivo = true;
    fetch(`/api/ordens/${osId}/valores-aprovados`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (vivo && d && typeof d.orcado === "number") setAprovados(d);
    }).catch(() => undefined);
    return () => { vivo = false; };
  }, [osId, temContrato, faturamento?.itensAprovados, itensOrcamento]);
  const totalOrcamento = aprovados?.orcado ?? itensOrcamento.reduce((acc: number, i: any) => acc + Number(i.valorTotal), 0);
  const totalExecutado = aprovados?.executado ?? itensOrcamento.filter((i: any) => i.executado).reduce((acc: number, i: any) => acc + Number(i.valorTotal), 0);
  const totalMedido = medicoes.filter((m) => m.status !== "CANCELADA").reduce((acc, m) => acc + Number(m.valorTotal), 0);
  // OS avulsa: o faturado é o da origem (inclui a fatura do orçamento que gerou a OS, faturado direto ou na aprovação)
  const totalFaturado = !temContrato && faturamento ? Math.max(totalMedido, faturamento.faturado) : totalMedido;
  const jaTemFatura = !temContrato && (!!fatura || (faturamento?.faturas.length ?? 0) > 0);
  // A fatura que o bloco do faturamento (no fim da aba) já lista não aparece uma segunda vez no alto, com outra situação
  const idsNoFaturamento = new Set(temContrato || !temFinanceiro ? [] : [fatura?.id, ...(faturamento?.faturas ?? []).map((f) => f.id)].filter(Boolean));
  const medicoesNaLista = medicoes.filter((m) => !idsNoFaturamento.has(m.id));
  // OS avulsa concluída sem nada a faturar (nenhum item executado): o "Faturar" não aparece — diz o porquê e
  // onde resolver, em vez de deixar só "ainda não foi faturada" sem saída
  const nadaAFaturar = !temContrato && !!concluida && !fatura && !!faturamento && faturamento.saldo <= 0
    && faturamento.faturas.length === 0 && pode("financeiro", "medicoes");

  async function gerarMedicao() {
    if (!comecar()) return;
    setErro("");
    try {
      const res = await fetch(`/api/ordens/${osId}/gerar-medicao`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(data.erro ?? "Não foi possível faturar. Tente de novo."); return; }
      vaiSair();
      router.push(`/financeiro/faturas/${data.id}`);
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  return (
    <div className="space-y-6">
      {erro && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}

      {/* Resumo */}
      {/* No celular, uma linha por valor: em três colunas, R$ 12.345,67 quebrava no meio do número */}
      <div className="grid sm:grid-cols-3 gap-2 sm:gap-3">
        <div className="bg-surface-page rounded-lg px-3 py-2 sm:p-3 flex items-baseline justify-between gap-3 sm:block sm:text-center">
          <p className="text-xs text-ink-muted">Orçamento total</p>
          <p className="text-base sm:text-lg font-bold text-ink tabular-nums break-words" data-total-orcamento-os>{formatarMoeda(totalOrcamento)}</p>
        </div>
        <div className="bg-ok-claro rounded-lg px-3 py-2 sm:p-3 flex items-baseline justify-between gap-3 sm:block sm:text-center">
          <p className="text-xs text-ok">Executado</p>
          <p className="text-base sm:text-lg font-bold text-ok-texto tabular-nums break-words" data-total-executado-os>{formatarMoeda(totalExecutado)}</p>
        </div>
        <div className="bg-acento-claro rounded-lg px-3 py-2 sm:p-3 flex items-baseline justify-between gap-3 sm:block sm:text-center">
          <p className="text-xs text-acento">{"Faturado"}</p>
          <p className="text-base sm:text-lg font-bold text-acento tabular-nums break-words" data-total-faturado-os>{formatarMoeda(totalFaturado)}</p>
        </div>
      </div>

      {temContrato && (
        <p className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2">
          OS de contrato: a <strong>mensalidade</strong> sai pelo contrato, em{" "}
          {temFinanceiro && pode("financeiro", "medicoes")
            ? <Link href="/financeiro/faturar" className="font-semibold underline underline-offset-2" data-ir-faturar-mes>Contas a receber &rsaquo; Faturar o mês</Link>
            : <>Contas a receber &rsaquo; Faturar o mês</>}. Aqui, só itens executados e adicionais &ldquo;Cobrar&rdquo;.
        </p>
      )}

      {/* Medições oficiais em que a OS entrou */}
      {medicoes.length === 0 && semNadaACobrar ? (
        // QA-04: a OS de contrato sem nada a cobrar (de R$ 0) não gera medição (a rota recusaria): diz isso no lugar
        // do "ainda não entrou em nenhuma medição", que prometia uma medição que não vem
        <p className="text-sm text-ink-muted text-center py-6" data-nada-a-cobrar-contrato>
          {materialPorFora ?? <>Nada a cobrar nesta OS: nenhum item executado nem serviço adicional &quot;Cobrar&quot; com preço. O atendimento fica coberto pelo contrato.</>}{" "}
          {onAba && !materialPorFora && (
            <button type="button" onClick={() => onAba("comercial")} className="font-semibold text-primary-600 hover:underline" data-ir-comercial>
              Ver os itens (aba Serviços)
            </button>
          )}
        </p>
      ) : medicoesNaLista.length === 0 && jaTemFatura ? null : medicoesNaLista.length === 0 ? (
        <p className="text-sm text-ink-muted text-center py-6">{temContrato ? "Esta OS ainda não entrou em nenhuma fatura." : "Esta OS ainda não foi faturada."}</p>
      ) : (
        <div className="space-y-3">
          {medicoesNaLista.map((m) => (
            <a key={m.id} href={`/financeiro/faturas/${m.id}`} className="flex items-center justify-between border border-surface-border rounded-lg p-4 hover:border-primary-300 transition-colors">
              <div className="flex items-center gap-2 min-w-0">
                <Receipt className="w-4 h-4 text-ink-muted shrink-0" />
                <span className="font-medium text-ink truncate">{rotuloFatura(m.numero)}</span>
                <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${COR_MEDICAO[m.status] ?? "bg-surface-linha text-ink-muted"}`}>
                  {LABELS_STATUS_MEDICAO?.[m.status as never] ?? m.status}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-sm font-bold text-ink">{formatarMoeda(Number(m.valorTotal))}</span>
                <ExternalLink className="w-3.5 h-3.5 text-ink-muted" />
              </div>
            </a>
          ))}
        </div>
      )}

      {contasReceber.length > 0 && (
        <div className="border-t border-surface-linha pt-5">
          <ContasReceberVinculadas contas={contasReceber} podeAbrir={temFinanceiro && pode("financeiro", "contasReceber")} />
        </div>
      )}

      {/* NFS-e: sai da medição da OS (a mesma trava de faturamento: uma medição viva por OS).
          Quem não vê medições nem o fiscal não vê as notas */}
      {(pode("financeiro", "fiscal") || pode("financeiro", "medicoes")) && (
        <div className="border-t border-surface-linha pt-5">
          <NotasFiscais osId={osId} origem="OS" avulsa={!temContrato} abrirEmissao={abrirNfse} onAbriu={onAbriuNfse} recarregarQuando={medicoes.map((m) => m.status).join()} />
        </div>
      )}

      {/* Ação única: itens executados + adicionais "Cobrar" viram UMA fatura/medição (trava no servidor) */}
      {!temFinanceiro ? (
        <p className="text-xs text-ink-muted" data-financeiro-desligado>O módulo Financeiro está desligado: a OS não gera fatura.</p>
      ) : semNadaACobrar ? null : temContrato && emGarantia && !fatura && !faturamento?.faturas.length ? (
        // Lote 8: a OS de garantia de contrato não entra na medição por serviço; a mensalidade não muda
        <p className="text-sm text-ink-muted" data-garantia-sem-cobranca>{MSG_OS_GARANTIA_NAO_COBRA} A mensalidade do contrato não muda.</p>
      ) : temContrato ? (
        <Button type="button" onClick={gerarMedicao} loading={gerando}>
          <Receipt className="w-4 h-4" /> Faturar (itens executados + adicionais)
        </Button>
      ) : fatura || faturamento?.faturas.length || (concluida && pode("financeiro", "medicoes")) ? (
        <div className="border-t border-surface-linha pt-5">
          {emGarantia && !fatura && !faturamento?.faturas.length ? (
            // Lote 8: a OS de garantia não gera cobrança (o custo está no topo da OS)
            <p className="text-sm text-ink-muted" data-garantia-sem-cobranca>{MSG_OS_GARANTIA_NAO_COBRA} O custo está no topo da OS.</p>
          ) : nadaAFaturar && !itensOrcamento.length && onAba ? (
            // A OS concluída sem item nenhum (a primeira da empresa, quase sempre): falta lançar o serviço, não marcar
            <PrimeiraVez compacto frase="Nenhum serviço nem produto nesta OS." acao={<Button type="button" onClick={() => onAba("comercial")} data-lancar-servico><Plus className="w-4 h-4" aria-hidden /> Adicionar serviço</Button>} />
          ) : nadaAFaturar ? (
            <p className="text-sm text-ink-muted" data-nada-a-faturar>
              Nada a faturar ainda: nenhum item desta OS está marcado como executado.{" "}
              {onAba ? (
                <button type="button" onClick={() => onAba("comercial")} className="font-semibold text-primary-600 hover:underline" data-ir-comercial>
                  Marcar os itens executados (aba Serviços)
                </button>
              ) : "Marque os itens executados na aba Serviços."}
            </p>
          ) : (
            <div className="space-y-2">
              {/* Sem o pedido do cliente, o Faturar recusa com o motivo: a etiqueta mostra e resolve com 1 clique */}
              {pedidoCliente?.aguardando && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-atencao-texto" data-faturar-aguardando-pedido>
                  <EtiquetaPedido situacao={pedidoCliente} alvo={{ osIds: [osId] }} /> A fatura e a NFS-e esperam o pedido do cliente.
                </p>
              )}
              {/* Já faturado por inteiro: conferir não muda a cobrança (o botão do topo continua) */}
              {conferirAntes && !(faturamento && tudoFaturado(faturamento)) && (
                <Button type="button" onClick={conferirAntes.abrir} data-conferir-antes><ClipboardCheck className="w-4 h-4" aria-hidden /> {conferirAntes.rotulo}</Button>
              )}
              <BotaoFaturar url={`/api/ordens/${osId}/faturar`} origem="OS" fatura={fatura ?? null} faturamento={faturamento ?? null}
                podeFaturar={!conferirAntes && !!concluida && pode("financeiro", "medicoes")} podeVer={pode("financeiro", "visualizar")} />
            </div>
          )}
        </div>
      ) : pode("financeiro", "medicoes") && (
        <p className="text-xs text-ink-muted" data-faturar-depois>Conclua a OS antes de faturar.</p>
      )}
    </div>
  );
}
