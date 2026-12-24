"use client";

import { useState } from "react";
import { ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, Calculator, ChevronDown, ClipboardList, FileSignature, Package, Plus, ShoppingBag, ShoppingCart, Truck, UserPlus, Wrench } from "lucide-react";
import dynamic from "next/dynamic";
import type { ContaTransferencia } from "@/components/financeiro/transferencia-gaveta";
import { toast } from "@/components/ui/avisos";
import { chaveHojeBR } from "@/lib/fuso";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { HREF_NOVO, type ItemDoPainel, type ItemNovo } from "@/lib/dashboard/visao-geral";
import { itensNovoPermitidos, textoAtalho } from "@/lib/atalhos/novo";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";

/** O Novo está em todas as telas: a gaveta só baixa quando alguém pede a transferência */
const TransferenciaGaveta = dynamic(() => import("@/components/financeiro/transferencia-gaveta").then((m) => m.TransferenciaGaveta), { ssr: false });

const ITENS: Record<ItemNovo, { rotulo: string; href: string; icone: typeof Plus }> = {
  os: { rotulo: "Ordem de serviço", href: HREF_NOVO.os, icone: ClipboardList },
  orcamento: { rotulo: "Orçamento", href: HREF_NOVO.orcamento, icone: Calculator },
  venda: { rotulo: "Venda", href: HREF_NOVO.venda, icone: ShoppingBag },
  cliente: { rotulo: "Cliente", href: HREF_NOVO.cliente, icone: UserPlus },
  contrato: { rotulo: "Contrato", href: HREF_NOVO.contrato, icone: FileSignature },
  fornecedor: { rotulo: "Fornecedor", href: HREF_NOVO.fornecedor, icone: Truck },
  produto: { rotulo: "Produto", href: HREF_NOVO.produto, icone: Package },
  servico: { rotulo: "Serviço", href: HREF_NOVO.servico, icone: Wrench },
  compra: { rotulo: "Compra de produto", href: HREF_NOVO.compra, icone: ShoppingCart },
  receber: { rotulo: "Conta a receber", href: HREF_NOVO.receber, icone: ArrowDownCircle },
  pagar: { rotulo: "Conta a pagar", href: HREF_NOVO.pagar, icone: ArrowUpCircle },
};

/** O "Novo" da barra de cima, em todas as telas (o "+ Novo registro" do Conta Azul): só o que o perfil pode criar */
export function NovoDoTopo() {
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  // A transferência entra no fim, com a mesma permissão da tela dela
  const itens: ItemDoPainel[] = [...itensNovoPermitidos(pode, tem), ...(tem("financeiro") && pode("financeiro", "fluxoCaixa") ? ["transferencia" as const] : [])];
  return <NovoRegistro itens={itens} />;
}

/** O botão primário "Novo" com o menu; cada item mostra o atalho de teclado (Alt+letra). No celular, só o + */
export function NovoRegistro({ itens }: { itens: ItemDoPainel[] }) {
  // A transferência abre aqui mesmo: as contas (com o saldo) só são lidas quando alguém pede
  const [contas, setContas] = useState<ContaTransferencia[] | null>(null);
  async function transferir() {
    try {
      const r = await fetch("/api/financeiro/transferencias");
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d?.contas)) { toast(d?.erro ?? "Não foi possível abrir a transferência. Tente de novo.", "erro"); return; }
      setContas(d.contas as ContaTransferencia[]);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }
  if (!itens.length) return null;
  return (<>
    <MenuAcoes rotulo="Novo" largura="min-w-48" dadosGatilho={{ "data-acao": "novo-painel" }}
      classeGatilho="inline-flex items-center gap-1.5 h-9 px-3.5 max-sm:w-9 max-sm:px-0 max-sm:justify-center shrink-0 rounded-lg bg-acento text-white text-sm font-medium hover:bg-acento-hover"
      gatilho={<><Plus className="w-4 h-4" aria-hidden /> <span className="max-sm:sr-only">Novo</span> <ChevronDown className="w-4 h-4 max-sm:hidden" aria-hidden /></>}>
      {(fechar) => itens.map((id) => (id === "transferencia" ? (
        <ItemMenu key={id} id="novo-transferencia" icone={ArrowLeftRight} onClick={() => { fechar(); void transferir(); }}>Transferência</ItemMenu>
      ) : (
        <ItemMenu key={id} id={`novo-${id}`} icone={ITENS[id].icone} href={ITENS[id].href} onClick={fechar} dados={{ "data-atalho": textoAtalho(id) }}>
          <span className="flex-1">{ITENS[id].rotulo}</span>
          <kbd className="hidden md:inline-block ml-4 text-[10px] font-medium text-ink-subtle border border-surface-border rounded px-1.5 py-0.5" aria-label={`Atalho: ${textoAtalho(id)}`}>{textoAtalho(id)}</kbd>
        </ItemMenu>
      )))}
    </MenuAcoes>
    {contas && (
      <TransferenciaGaveta aberto onFechar={() => setContas(null)} contas={contas} hoje={chaveHojeBR()} />
    )}
  </>
  );
}
