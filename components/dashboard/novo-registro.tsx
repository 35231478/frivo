"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, Calculator, Camera, ChevronDown, ClipboardList, FileSignature, Loader2, Package, Plus, ShoppingBag, ShoppingCart, Siren, ThermometerSnowflake, Truck, UserCog, UserPlus, Wrench } from "lucide-react";
import dynamic from "next/dynamic";
import type { ContaTransferencia } from "@/components/financeiro/transferencia-gaveta";
import { toast } from "@/components/ui/avisos";
import { chaveHojeBR } from "@/lib/fuso";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { HREF_NOVO, type ItemDoPainel, type ItemNovo } from "@/lib/dashboard/visao-geral";
import { itensNovoPermitidos, letraComAlt, podeTransferir, teclaDaTela, TECLA_TRANSFERENCIA, textoAtalho } from "@/lib/atalhos/novo";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ACEITA_CONTA_POR_FOTO, useContaPorFoto } from "@/components/layout/use-conta-por-foto";
import { useModulos } from "@/components/providers/modulos-provider";

/** O Novo está em todas as telas: a gaveta só baixa quando alguém pede a transferência */
const TransferenciaGaveta = dynamic(() => import("@/components/financeiro/transferencia-gaveta").then((m) => m.TransferenciaGaveta), { ssr: false });

const ITENS: Record<ItemNovo, { rotulo: string; href: string; icone: typeof Plus }> = {
  os: { rotulo: "Ordem de serviço", href: HREF_NOVO.os, icone: ClipboardList },
  orcamento: { rotulo: "Orçamento", href: HREF_NOVO.orcamento, icone: Calculator },
  venda: { rotulo: "Venda", href: HREF_NOVO.venda, icone: ShoppingBag },
  cliente: { rotulo: "Cliente", href: HREF_NOVO.cliente, icone: UserPlus },
  equipamento: { rotulo: "Equipamento", href: HREF_NOVO.equipamento, icone: ThermometerSnowflake },
  contrato: { rotulo: "Contrato", href: HREF_NOVO.contrato, icone: FileSignature },
  colaborador: { rotulo: "Colaborador", href: HREF_NOVO.colaborador, icone: UserCog },
  fornecedor: { rotulo: "Fornecedor", href: HREF_NOVO.fornecedor, icone: Truck },
  produto: { rotulo: "Produto", href: HREF_NOVO.produto, icone: Package },
  servico: { rotulo: "Serviço", href: HREF_NOVO.servico, icone: Wrench },
  compra: { rotulo: "Compra de produto", href: HREF_NOVO.compra, icone: ShoppingCart },
  receber: { rotulo: "Receita", href: HREF_NOVO.receber, icone: ArrowDownCircle },
  pagar: { rotulo: "Despesa", href: HREF_NOVO.pagar, icone: ArrowUpCircle },
};

/** A nova OS já com a prioridade Urgente: no celular, o encaixe do dia custa dois toques a menos */
export const HREF_OS_URGENTE = `${HREF_NOVO.os}?prioridade=URGENTE`;

/** O "Novo" da barra de cima, em todas as telas (o "+ Novo registro" do Conta Azul): só o que o perfil pode criar */
export function NovoDoTopo() {
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  // A transferência entra no fim, com a mesma permissão da tela dela
  const itens: ItemDoPainel[] = [...itensNovoPermitidos(pode, tem), ...(podeTransferir(pode, tem) ? ["transferencia" as const] : [])];
  return <NovoRegistro itens={itens} />;
}

const Atalho = ({ texto }: { texto: string }) => (
  <kbd className="hidden md:inline-block ml-4 text-[10px] font-medium text-ink-subtle border border-surface-border rounded px-1.5 py-0.5" aria-label={`Atalho: ${texto}`}>{texto}</kbd>
);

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
  // No celular, a Conta por foto fica também aqui: o campo de arquivo mora fora do menu, que fecha no toque
  const { disponivel: porFoto, lendo, ler } = useContaPorFoto(itens.includes("pagar"));
  const campoFoto = useRef<HTMLInputElement>(null);
  // Alt+T, como no Conta Azul. No extrato e no fluxo de caixa a tecla é do Nova da tela, que abre a gaveta dele
  const abrirTransferencia = useRef(transferir);
  abrirTransferencia.current = transferir;
  const comTransferencia = itens.includes("transferencia");
  useEffect(() => {
    if (!comTransferencia) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (letraComAlt(e) !== TECLA_TRANSFERENCIA || teclaDaTela(e, document) || document.querySelector('[data-nova="menu"]')) return;
      e.preventDefault();
      void abrirTransferencia.current();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [comTransferencia]);
  if (!itens.length) return null;
  return (<>
    <MenuAcoes rotulo="Novo" largura="min-w-48" dadosGatilho={{ "data-acao": "novo-painel" }}
      classeGatilho="inline-flex items-center gap-1.5 h-9 px-3.5 max-lg:min-h-11 max-sm:w-11 max-sm:px-0 max-sm:justify-center shrink-0 rounded-lg bg-acento text-white text-sm font-medium hover:bg-acento-hover"
      gatilho={<>{lendo ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Plus className="w-4 h-4" aria-hidden />} <span className="max-sm:sr-only">Novo</span> <ChevronDown className="w-4 h-4 max-sm:hidden" aria-hidden /></>}>
      {(fechar) => <>
      {porFoto && (
        <ItemMenu id="novo-conta-por-foto" icone={Camera} className="lg:hidden" onClick={() => { campoFoto.current?.click(); fechar(); }}>Conta por foto</ItemMenu>
      )}
      {itens.map((id) => (id === "transferencia" ? (
        <ItemMenu key={id} id="novo-transferencia" icone={ArrowLeftRight} onClick={() => { fechar(); void transferir(); }}>
          <span className="flex-1">Transferência</span>
          <Atalho texto={`Alt+${TECLA_TRANSFERENCIA.toUpperCase()}`} />
        </ItemMenu>
      ) : (
        <Fragment key={id}>
        <ItemMenu id={`novo-${id}`} icone={ITENS[id].icone} href={ITENS[id].href} onClick={fechar} dados={{ "data-atalho": textoAtalho(id) }}>
          <span className="flex-1">{ITENS[id].rotulo}</span>
          <Atalho texto={textoAtalho(id)} />
        </ItemMenu>
        {id === "os" && <ItemMenu id="novo-os-urgente" icone={Siren} className="lg:hidden" href={HREF_OS_URGENTE} onClick={fechar}>OS urgente</ItemMenu>}
        </Fragment>
      )))}
      </>}
    </MenuAcoes>
    {porFoto && (
      <input ref={campoFoto} type="file" accept={ACEITA_CONTA_POR_FOTO} className="sr-only" tabIndex={-1} aria-hidden disabled={lendo} data-foto-topo
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void ler(f); }} />
    )}
    {contas && (
      <TransferenciaGaveta aberto onFechar={() => setContas(null)} contas={contas} hoje={chaveHojeBR()} />
    )}
  </>
  );
}
