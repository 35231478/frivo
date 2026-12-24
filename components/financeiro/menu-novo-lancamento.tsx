"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, ChevronDown, Plus, TrendingDown, TrendingUp } from "lucide-react";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { letraComAlt, teclaDaTela } from "@/lib/atalhos/novo";

export const HREF_NOVA_RECEITA = "/financeiro/contas-receber/nova";
export const HREF_NOVA_DESPESA = "/financeiro/contas-pagar/nova";

/**
 * O Nova ▾ do extrato e do fluxo de caixa, como no Conta Azul: Receita, Despesa e Transferência, com os atalhos
 * Alt+R, Alt+D e Alt+T. A transferência abre a gaveta da tela (`onTransferencia`). O perfil somente leitura
 * (Contador) não lança: sem o menu e sem os atalhos.
 */
export function MenuNovoLancamento({ podeReceber, onTransferencia }: { podeReceber: boolean; onTransferencia: () => void }) {
  const router = useRouter();
  const { somenteLeitura } = usePermissoes();
  useEffect(() => {
    if (somenteLeitura) return;
    const onKey = (e: KeyboardEvent) => {
      // Num campo de texto (a busca da tela) ou com uma janela aberta, a tecla é deles: o mesmo do atalho geral
      const k = letraComAlt(e);
      if (!k || teclaDaTela(e, document)) return;
      if (k === "r" && podeReceber) { e.preventDefault(); router.push(HREF_NOVA_RECEITA); }
      if (k === "d") { e.preventDefault(); router.push(HREF_NOVA_DESPESA); }
      if (k === "t") { e.preventDefault(); onTransferencia(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, podeReceber, onTransferencia, somenteLeitura]);

  if (somenteLeitura) return null;
  return (
    <MenuAcoes rotulo="Nova" semIcones largura="min-w-56" dadosGatilho={{ "data-nova": "menu" }}
      classeGatilho="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm"
      gatilho={<><Plus className="w-4 h-4" /> Nova <ChevronDown className="w-4 h-4" /></>}>
      {(fechar) => (
        <>
          {podeReceber && <ItemMenu id="nova-receita" icone={TrendingUp} href={HREF_NOVA_RECEITA}><span className="flex-1">Receita</span><kbd className="max-lg:hidden text-[11px] text-ink-subtle">Alt+R</kbd></ItemMenu>}
          <ItemMenu id="nova-despesa" icone={TrendingDown} href={HREF_NOVA_DESPESA}><span className="flex-1">Despesa</span><kbd className="max-lg:hidden text-[11px] text-ink-subtle">Alt+D</kbd></ItemMenu>
          <ItemMenu id="nova-transferencia" icone={ArrowLeftRight} onClick={() => { fechar(); onTransferencia(); }}><span className="flex-1">Transferência</span><kbd className="max-lg:hidden text-[11px] text-ink-subtle">Alt+T</kbd></ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
}
