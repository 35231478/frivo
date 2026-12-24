import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { CICLO_PEDIDO, LABEL_STATUS_PEDIDO as L, podeVerPedido, veValoresDoPedido } from "@/lib/compras/pedido";
import { marcarNfVista } from "@/lib/compras/conciliacao-server";
import { carregarPedido, pedidoNoEscopo, pedidoParaTela } from "@/lib/compras/pedido-server";
import { PageHeader } from "@/components/ui/page-header";
import { PedidoPainel } from "@/components/compras/pedido-painel";
import { prisma } from "@/lib/prisma";
import { pedidoEncerrado } from "@/lib/compras/pedido";
import { podeCotarPedido } from "@/lib/compras/cotacao";
import { cotacoesDoPedido } from "@/lib/compras/cotacao-server";
import { CotacoesPedido } from "@/components/compras/cotacoes-pedido";

export const metadata: Metadata = { title: "Pedido de compra" };

// O ciclo vem da própria lista de status (o cancelado é a saída do ciclo, não um passo)
const CICLO = new Intl.ListFormat("pt-BR").format(CICLO_PEDIDO.filter((s) => s !== "CANCELADO").map((s) => L[s]));
const AJUDA = `O ciclo do pedido: ${CICLO}, ou ${L.CANCELADO}. Quando a NF de compra chegar, importe em Estoque › Notas fiscais de compra e ligue a nota a este pedido.`;

export default async function PedidoCompraDetalhe({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ receber?: string }> }) {
  const { id } = await params;
  // Receber na linha da lista de Compras: a janela já abre
  const abrirReceber = (await searchParams)?.receber === "1";
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("compras");
  const u = session.user;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) notFound();
  // Mesma regra da API: Compras, comprador designado ou quem vê a OS/orçamento de origem
  const acesso = await pedidoNoEscopo(u, pedido);
  if (!podeVerPedido(u, acesso)) redirect("/sem-permissao");
  // Quem pediu abriu o pedido depois que a NF chegou: apaga o aviso do sino
  await marcarNfVista(pedido, u.id, u.empresaId);
  // Frente F, item 3: as cotações (quem vê os valores do pedido vê a comparação; pedir e escolher, quem cota)
  const podeCotar = podeCotarPedido(u, pedido);
  const [cotacoes, fornecedores, empresa] = await Promise.all([
    veValoresDoPedido(u, acesso) ? cotacoesDoPedido(u.empresaId, pedido.id) : null,
    podeCotar ? prisma.fornecedor.findMany({ where: { empresaId: u.empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, telefone: true, email: true } }) : [],
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { nome: true, nomeFantasia: true } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title={`Pedido ${pedido.numero}`} description={`Solicitado por ${pedido.solicitante.nome}`} dica={AJUDA} backHref={pode(u.permissoes, "compras", "visualizar", u.role) ? "/compras/pedidos" : "/dashboard"} />
      <div className="card-padded">
        {/* A cotação escolhida troca o fornecedor e os preços do pedido: a chave muda e o painel recarrega com eles */}
        <PedidoPainel key={cotacoes?.cotacoes.find((c) => c.situacao === "ESCOLHIDA")?.id ?? "sem-escolha"} inicial={pedidoParaTela(pedido, u, acesso)} semNumero abrirReceber={abrirReceber} />
      </div>
      {cotacoes && <CotacoesPedido
        pedidoId={pedido.id} numero={pedido.numero} empresa={empresa?.nomeFantasia || empresa?.nome || ""}
        prazo={pedido.prazoNecessario?.toISOString() ?? null} inicial={cotacoes} podeCotar={podeCotar}
        encerrado={pedidoEncerrado(pedido.status)} fornecedores={fornecedores}
      />}
    </div>
  );
}
