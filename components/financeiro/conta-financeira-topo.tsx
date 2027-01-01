"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Archive, BarChart3, ChevronDown, FileText, FileUp, Pencil, Settings2, Wallet } from "lucide-react";
import { formatarMoeda } from "@/lib/utils";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { Dica } from "@/components/ui/dica";
import { AcertarSaldo } from "@/components/financeiro/acertar-saldo";
import { toast } from "@/components/ui/avisos";
import { EditorContaFinanceira, type ContaParaCartao } from "@/components/cadastros/editores/editor-conta-financeira";
import type { ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";
import { useJanelasConciliacao } from "@/components/financeiro/conciliacao/janelas";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";

export interface ContaFinanceiraTopoProps {
  /** A conta aberta (o mesmo item da gaveta do cadastro) */
  conta: ItemCadastroTela & { saldo: number; saldoInicial: number | null; saldoInicialEm: string | null; boleto: unknown };
  /** Todas as contas da empresa (o seletor troca sem voltar à lista; e a conta que paga o cartão) */
  contas: ContaParaCartao[];
  periodo: PeriodoTela;
  podeEditar: boolean;
  hoje: string;
  /**
   * A conciliação bancária da conta (Parte 7): a última importação ("08/12/2026 às 18h20"), o dia do último
   * lançamento importado e o valor pendente de conciliação do mês. null = a conta nunca importou extrato.
   */
  conciliacao?: {
    ultimaImportacao: string; ultimoLancamento: string | null; valorPendente: number;
    /** PR4: o último saldo que o banco informou no OFX, com o do Frivo no mesmo dia; null = nenhum arquivo trouxe */
    saldoBanco?: { dia: string; banco: number; frivo: number; diferenca: number } | null;
  } | null;
}

/**
 * O topo do detalhe da conta (docs/fluxo-extrato/proposta.md, Parte 6), como no Conta Azul: o título "Contas
 * financeiras / (nome)", o seletor de conta, Ações da conta ▾ (Editar conta e integração, Editar saldo da
 * conta, Importar extrato (.OFX), Configurar conciliação automática, Ver lançamentos arquivados e, na conta que emite boleto,
 * Configurar boletos), Análise por categorias (a do Fluxo de caixa, já nesta conta e neste mês), o mês, a última
 * importação, o Saldo atual no Frivo e o Valor pendente de conciliação.
 */
const brDia = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

export function ContaFinanceiraTopo({ conta, contas, periodo, podeEditar, hoje, conciliacao = null }: ContaFinanceiraTopoProps) {
  // As janelas da conciliação (importar, configurar, arquivados) gravam: fora do perfil somente leitura (Contador)
  const janelasDaConta = useJanelasConciliacao();
  const { pode, somenteLeitura } = usePermissoes();
  const janelas = somenteLeitura ? null : janelasDaConta;
  // Conciliação PR5: importar o extrato pede Financeiro › Conciliar extrato
  const podeConc = pode("financeiro", "conciliar");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  // o mês muda a URL; quem lembra os filtros da conta é a lista de Movimentações (chave "conta-financeira")
  function navegar(mudancas: Record<string, string | null>) {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(mudancas)) { if (v === null || v === "") p.delete(k); else p.set(k, v); }
    p.delete("pagina");
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }
  const [editandoSaldo, setEditandoSaldo] = useState(false);
  const [acertando, setAcertando] = useState(false);
  // O mesmo período da tela (mes, ref, de/ate) e esta conta
  const hrefAnalise = (() => {
    const q = new URLSearchParams();
    for (const k of ["periodo", "mes", "ref", "de", "ate"]) { const v = sp.get(k); if (v) q.set(k, v); }
    q.set("contas", conta.id);
    return `/financeiro/fluxo-caixa/categorias?${q.toString()}`;
  })();

  function trocarConta(id: string) {
    const sp = new URLSearchParams(window.location.search);
    sp.delete("pagina");
    const q = sp.toString();
    router.push(`/financeiro/contas-financeiras/${encodeURIComponent(id)}${q ? `?${q}` : ""}`);
  }

  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink hover:bg-surface-alt transition-colors";
  return (
    <div className="space-y-3">
      <h1 className="page-title flex items-center gap-2 min-w-0" data-titulo-conta>
        <Link href="/financeiro/contas-financeiras" className="hover:underline shrink-0">Contas financeiras</Link>
        <span className="text-ink-subtle font-normal shrink-0">-</span>
        <span className="text-ink-subtle font-normal truncate" title={conta.nome}>{conta.nome}</span>
      </h1>

      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2 max-md:w-full max-md:flex-nowrap">
            <label className="block max-md:flex-1 max-md:min-w-0">
              <span className="block text-[13px] leading-4 text-ink mb-1 max-md:sr-only">Conta</span>
              <span className="relative inline-flex max-md:w-full">
                <select value={conta.id} onChange={(e) => trocarConta(e.target.value)} aria-label="Conta" data-seletor-conta
                  className="appearance-none h-10 pl-3 pr-9 min-w-[14rem] max-md:min-w-0 max-md:w-full rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500">
                  {contas.map((c) => <option key={c.id} value={c.id}>{c.ativo ? c.nome : `${c.nome} (inativa)`}</option>)}
                </select>
                <ChevronDown className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
              </span>
            </label>
            {(podeEditar || janelas) && (
              <MenuAcoes rotulo="Ações da conta" semIcones largura="min-w-64" dadosGatilho={{ "data-acoes-conta": "menu" }} classeGatilho={`${botao} h-10`}
                gatilho={<><span>Ações<span className="max-md:sr-only"> da conta</span></span> <ChevronDown className="w-4 h-4" aria-hidden /></>}>
                {(fechar) => (
                  <>
                    {/* A página com os cartões Informações da conta e Saldo inicial, cada um com o seu botão, como no Conta Azul (linha 719) */}
                    {podeEditar && <ItemMenu id="editar-conta" icone={Pencil} href={`/financeiro/contas-financeiras/${encodeURIComponent(conta.id)}/editar`}>Editar conta e integração</ItemMenu>}
                    {podeEditar && <ItemMenu id="editar-saldo" icone={Wallet} onClick={() => { fechar(); setAcertando(true); }}>Editar saldo da conta</ItemMenu>}
                    {janelas && (
                      <>
                        <ItemMenu id="importar-extrato" icone={FileUp} onClick={() => { fechar(); janelas.abrir("importar"); }}
                          desabilitado={!conta.ativo || !podeConc} motivo={!podeConc ? SEM_PERMISSAO_CONCILIAR : conta.ativo ? null : "Conta inativa: reative para importar."}>Importar extrato (.OFX)</ItemMenu>
                        <ItemMenu id="configurar-conciliacao" icone={Settings2} onClick={() => { fechar(); janelas.abrir("configurar"); }}>Configurar conciliação automática</ItemMenu>
                        <ItemMenu id="ver-arquivados" icone={Archive} onClick={() => { fechar(); janelas.abrir("arquivados"); }}>Ver lançamentos arquivados</ItemMenu>
                      </>
                    )}
                    <ItemMenu id="analise-categorias" icone={BarChart3} href={hrefAnalise} className="md:hidden">Análise por categorias</ItemMenu>
                    {podeEditar && !!conta.boleto && <ItemMenu id="configurar-boletos" icone={FileText} href={hrefSecaoConfig("banco-inter")}>Configurar boletos</ItemMenu>}
                  </>
                )}
              </MenuAcoes>
            )}
            {/* Como no Conta Azul: ao lado de Ações da conta; abre a análise do Fluxo de caixa filtrada nesta conta e no mês */}
            <Link href={hrefAnalise} className={`${botao} h-10 ${podeEditar || janelas ? "max-md:hidden" : ""}`} data-analise-categorias>
              <BarChart3 className="w-4 h-4" aria-hidden /> Análise por categorias
            </Link>
          </div>
          <BarraPeriodo periodo={periodo} navegar={navegar} somenteMes rotulo="Mês" className="max-md:[&>[data-periodo-rotulo-tela]]:sr-only" />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="text-sm text-ink-muted space-y-0.5" data-ultima-importacao>
            {conciliacao && (
              <>
                <p className="flex items-center gap-1">Última importação: <b className="text-ink">{conciliacao.ultimaImportacao}</b><Dica texto="Quando o último extrato (.OFX) desta conta entrou no Frivo." rotulo="Última importação" /></p>
                {conciliacao.ultimoLancamento && <p className="flex items-center gap-1">Último lançamento importado: <b className="text-ink">{conciliacao.ultimoLancamento}</b><Dica texto="A data da linha mais nova do extrato importado. O próximo arquivo pode começar dela." rotulo="Último lançamento importado" /></p>}
              </>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-6 max-md:w-full max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-3 max-md:[&>*]:text-left max-md:[&_.justify-end]:justify-start">
            <p className="text-right" data-saldo-atual>
              <span className="block text-xs text-ink-muted">Saldo atual no Frivo</span>
              <strong className={`tabular-nums text-lg ${conta.saldo < 0 ? "text-atrasado" : "text-ink"}`}>{formatarMoeda(conta.saldo)}</strong>
            </p>
            {conciliacao?.saldoBanco && (
              // No celular, o Valor pendente fica embaixo do Saldo atual, ao lado deste, e não numa linha só dele
              <div className="text-right max-md:row-span-2" data-saldo-banco>
                <span className="block text-xs text-ink-muted">Saldo no banco em {brDia(conciliacao.saldoBanco.dia)}</span>
                <strong className="tabular-nums text-lg text-ink">{formatarMoeda(conciliacao.saldoBanco.banco)}</strong>
                <span className="lg:flex lg:items-baseline lg:justify-end lg:gap-2">
                <span className={`block text-xs ${Math.round(conciliacao.saldoBanco.diferenca * 100) === 0 ? "text-ok-texto" : "text-atrasado"}`} data-diferenca-banco>
                  {Math.round(conciliacao.saldoBanco.diferenca * 100) === 0 ? "Bate com o Frivo" : `Frivo no dia: ${formatarMoeda(conciliacao.saldoBanco.frivo)}`}
                </span>
                {janelas && (
                  <button type="button" onClick={() => janelas.abrir("saldos")} className="alvo-44 text-xs font-medium text-primary-600 hover:underline" data-ver-saldo-dia>Saldo por dia</button>
                )}
                </span>
              </div>
            )}
            {conciliacao && (
              <p className="text-right" data-valor-pendente>
                <span className="flex items-center justify-end gap-1 text-xs text-ink-muted">Valor pendente de conciliação<Dica texto="A soma das linhas do banco do mês que ainda não foram conciliadas." rotulo="Valor pendente de conciliação" lado="esquerda" /></span>
                <strong className="tabular-nums text-lg text-ink">{formatarMoeda(conciliacao.valorPendente)}</strong>
              </p>
            )}
          </div>
        </div>
      </div>

      {podeEditar && (
        <AcertarSaldo aberto={acertando} conta={conta} onFechar={() => setAcertando(false)}
          aoInformarInicial={() => { setAcertando(false); setEditandoSaldo(true); }}
          onSalvo={() => { setAcertando(false); router.refresh(); }} />
      )}
      {podeEditar && (
        <EditorContaFinanceira
          aberto={editandoSaldo} item={conta} foco="saldo"
          onFechar={() => setEditandoSaldo(false)}
          onSalvo={() => { toast("Conta salva."); setEditandoSaldo(false); router.refresh(); }}
          aoMudarFora={() => router.refresh()}
          contas={contas} hoje={hoje}
        />
      )}
    </div>
  );
}
