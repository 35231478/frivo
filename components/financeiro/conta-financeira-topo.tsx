"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, FileText, Pencil, Wallet } from "lucide-react";
import { formatarMoeda } from "@/lib/utils";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { toast } from "@/components/ui/avisos";
import { EditorContaFinanceira, type ContaParaCartao } from "@/components/cadastros/editores/editor-conta-financeira";
import type { ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";

export interface ContaFinanceiraTopoProps {
  /** A conta aberta (o mesmo item da gaveta do cadastro) */
  conta: ItemCadastroTela & { saldo: number; boleto: unknown };
  /** Todas as contas da empresa (o seletor troca sem voltar à lista; e a conta que paga o cartão) */
  contas: ContaParaCartao[];
  periodo: PeriodoTela;
  podeEditar: boolean;
  hoje: string;
}

/**
 * O topo do detalhe da conta (docs/fluxo-extrato/proposta.md, Parte 6), como no Conta Azul: o título "Contas
 * financeiras / (nome)", o seletor de conta, Ações da conta ▾ (Editar conta e integração, Editar saldo inicial da
 * conta e, na conta que emite boleto, Configurar boletos), o mês e o Saldo atual no Frivo. As ações da conciliação e
 * a Análise por categorias entram com as partes delas (F10 e F7).
 */
export function ContaFinanceiraTopo({ conta, contas, periodo, podeEditar, hoje }: ContaFinanceiraTopoProps) {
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
  const [editando, setEditando] = useState<null | "conta" | "saldo">(null);

  function trocarConta(id: string) {
    const sp = new URLSearchParams(window.location.search);
    sp.delete("pagina");
    const q = sp.toString();
    router.push(`/financeiro/contas-financeiras/${encodeURIComponent(id)}${q ? `?${q}` : ""}`);
  }

  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink hover:bg-surface-alt transition-colors";
  return (
    <div className="space-y-3">
      <h1 className="page-title" data-titulo-conta>
        <Link href="/financeiro/contas-financeiras" className="hover:underline">Contas financeiras</Link>
        <span className="text-ink-subtle font-normal"> / {conta.nome}</span>
      </h1>

      <div className="card p-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="block text-sm font-medium text-ink mb-1">Conta</span>
              <span className="relative inline-flex">
                <select value={conta.id} onChange={(e) => trocarConta(e.target.value)} aria-label="Conta" data-seletor-conta
                  className="appearance-none h-10 pl-3 pr-9 min-w-[14rem] rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500">
                  {contas.map((c) => <option key={c.id} value={c.id}>{c.ativo ? c.nome : `${c.nome} (inativa)`}</option>)}
                </select>
                <ChevronDown className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
              </span>
            </label>
            {podeEditar && (
              <MenuAcoes rotulo="Ações da conta" largura="w-64" dadosGatilho={{ "data-acoes-conta": "menu" }} classeGatilho={`${botao} h-10`}
                gatilho={<>Ações da conta <ChevronDown className="w-4 h-4" /></>}>
                {(fechar) => (
                  <>
                    <ItemMenu id="editar-conta" icone={Pencil} onClick={() => { fechar(); setEditando("conta"); }}>Editar conta e integração</ItemMenu>
                    <ItemMenu id="editar-saldo-inicial" icone={Wallet} onClick={() => { fechar(); setEditando("saldo"); }}>Editar saldo inicial da conta</ItemMenu>
                    {!!conta.boleto && <ItemMenu id="configurar-boletos" icone={FileText} href={hrefSecaoConfig("banco-inter")}>Configurar boletos</ItemMenu>}
                  </>
                )}
              </MenuAcoes>
            )}
          </div>
          <BarraPeriodo periodo={periodo} navegar={navegar} somenteMes rotulo="Mês" />
        </div>
        <div className="flex justify-end">
          <p className="text-right" data-saldo-atual>
            <span className="block text-xs text-ink-muted">Saldo atual no Frivo</span>
            <strong className={`tabular-nums text-lg ${conta.saldo < 0 ? "text-atrasado" : "text-ink"}`}>{formatarMoeda(conta.saldo)}</strong>
          </p>
        </div>
      </div>

      {podeEditar && (
        <EditorContaFinanceira
          aberto={editando !== null} item={conta} foco={editando === "saldo" ? "saldo" : undefined}
          onFechar={() => setEditando(null)}
          onSalvo={() => { toast("Conta salva."); setEditando(null); router.refresh(); }}
          aoMudarFora={() => router.refresh()}
          contas={contas} hoje={hoje}
        />
      )}
    </div>
  );
}
