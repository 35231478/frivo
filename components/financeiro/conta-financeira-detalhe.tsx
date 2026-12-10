"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Landmark, PieChart, Pencil, Wallet } from "lucide-react";
import { formatarMoeda } from "@/lib/utils";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { EditorContaBancaria, type PassoConta } from "@/components/cadastros/editores/editor-conta-bancaria";
import type { ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";

/**
 * Detalhe da conta financeira (docs/fluxo-extrato/proposta.md, Parte 6), como no Conta Azul: "Contas financeiras / nome",
 * o seletor de conta (troca sem voltar à lista), Ações da conta ▾, Análise por categorias já na conta e, à direita, o
 * Saldo atual no Frivo. Embaixo, a aba Movimentações: o extrato travado na conta (`children`).
 */
export function ContaFinanceiraDetalhe({ conta, contas, saldo, hrefAnalise, podeEditar, children }: {
  /** A conta no formato do cadastro (a mesma da gaveta da lista) */
  conta: ItemCadastroTela;
  /** As contas ativas da empresa (o seletor), com a desta mesmo inativa */
  contas: { id: string; nome: string }[];
  saldo: number;
  hrefAnalise: string;
  podeEditar: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState<PassoConta | null>(null);
  const botao = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";

  return (
    <div className="space-y-3" data-conta-financeira={conta.id}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 bg-surface-alt rounded-lg"><Landmark className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title min-w-0 truncate">
            <Link href="/financeiro/contas-financeiras" className="text-ink-muted hover:text-ink">Contas financeiras</Link>
            <span className="text-ink-subtle"> / </span>{conta.nome}
          </h1>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <select value={conta.id} onChange={(e) => router.push(`/financeiro/contas-financeiras/${encodeURIComponent(e.target.value)}`)}
            className="input py-2 w-auto max-w-[220px]" aria-label="Trocar de conta" data-trocar-conta>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          {podeEditar && (
            <MenuAcoes rotulo="Ações da conta" largura="w-64" dadosGatilho={{ "data-acoes-conta": "menu" }} classeGatilho={botao}
              gatilho={<>Ações da conta <ChevronDown className="w-4 h-4" /></>}>
              {(fechar) => (
                <>
                  <ItemMenu id="editar-conta" icone={Pencil} onClick={() => { fechar(); setEditando(2); }}>Editar conta e integração</ItemMenu>
                  <ItemMenu id="editar-saldo-inicial" icone={Wallet} onClick={() => { fechar(); setEditando(3); }}>Editar saldo inicial da conta</ItemMenu>
                </>
              )}
            </MenuAcoes>
          )}
          <Link href={hrefAnalise} className={botao} data-analise-conta><PieChart className="w-4 h-4" /> Análise por categorias</Link>
        </div>
      </div>

      <div className="flex justify-end">
        <p className="text-right" data-saldo-atual>
          <span className="block text-xs text-ink-muted">Saldo atual no Frivo</span>
          <strong className="text-lg text-ink tabular-nums">{formatarMoeda(saldo)}</strong>
        </p>
      </div>

      <div className="border-b border-surface-border" role="tablist">
        <span role="tab" aria-selected="true" className="inline-block px-3 py-2 text-sm font-semibold text-primary-700 border-b-2 border-primary-500" data-aba="movimentacoes">Movimentações</span>
      </div>
      {children}

      <EditorContaBancaria item={conta} aberto={!!editando} passoInicial={editando ?? undefined}
        onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); router.refresh(); }} aoMudarFora={() => router.refresh()} />
    </div>
  );
}
