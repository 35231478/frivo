import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { CICLO_PEDIDO, LABEL_STATUS_PEDIDO as L, podeVerPedido } from "@/lib/compras/pedido";
import { marcarNfVista } from "@/lib/compras/conciliacao-server";
import { carregarPedido, pedidoParaTela } from "@/lib/compras/pedido-server";
import { PageHeader } from "@/components/ui/page-header";
import { PedidoPainel } from "@/components/compras/pedido-painel";

export const metadata: Metadata = { title: "Pedido de compra" };

// O ciclo vem da própria lista de status (o cancelado é a saída do ciclo, não um passo)
const CICLO = new Intl.ListFormat("pt-BR").format(CICLO_PEDIDO.filter((s) => s !== "CANCELADO").map((s) => L[s]));
const AJUDA = `O ciclo do pedido: ${CICLO}, ou ${L.CANCELADO}. Baixar ou enviar o pedido ao fornecedor leva a "${L.COTANDO}"; ligar a NF-e de compra leva a "${L.PARCIAL}" ou "${L.CONCLUIDO}", conforme os itens recebidos. Até concluir ou cancelar, dá para ajustar itens, fornecedor, prazo e comprador, e cada passo guarda quem fez e quando. Quando a NF-e chegar, importe em Estoque › Notas de compra e ligue a nota a este pedido: é o que vira entrada no estoque e conta a pagar.`;

export default async function PedidoCompraDetalhe({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("compras");
  const u = session!.user!;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) notFound();
  // Mesma regra da API: Compras, comprador designado ou quem vê a OS/orçamento de origem
  if (!podeVerPedido(u, pedido)) redirect("/sem-permissao");
  // Quem pediu abriu o pedido depois que a NF chegou: apaga o aviso do sino
  await marcarNfVista(pedido, u.id, u.empresaId);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <PageHeader title={`Pedido ${pedido.numero}`} description={`Solicitado por ${pedido.solicitante.nome}`} dica={AJUDA} backHref={pode(u.permissoes, "compras", "visualizar", u.role) ? "/compras/pedidos" : "/dashboard"} />
      <div className="card-padded">
        <PedidoPainel inicial={pedidoParaTela(pedido, u)} semNumero />
      </div>
    </div>
  );
}
