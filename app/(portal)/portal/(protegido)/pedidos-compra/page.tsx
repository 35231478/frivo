import type { Metadata } from "next";
import { requirePortalSession } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { PedidoCompraPortal } from "@/components/portal/pedido-compra-portal";
import { acessoPedidoNoPortal, pedidosEnviadosPeloPortal, pendentesDoCliente } from "@/lib/pedido-cliente/portal-server";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { temModulo } from "@/lib/modulos/servidor";

export const metadata: Metadata = { title: "Portal — Pedido de compra" };
export const dynamic = "force-dynamic";

/**
 * PC-2 — "Pedido de compra" (o nome que o cliente usa): o que aguarda o pedido e o envio do pedido. Só o comprador
 * (a permissão "Enviar pedido de compra" ou o "Contato de compras" da ficha) de um cliente que exige o pedido.
 */
export default async function PortalPedidosCompra() {
  const { user } = await requirePortalSession();
  const acesso = await acessoPedidoNoPortal(user);
  if (!acesso.pode) return <SemAcesso />;
  const [todos, enviados, comOrcamentos] = await Promise.all([pendentesDoCliente(user.empresaId, user.clienteId), pedidosEnviadosPeloPortal(user.empresaId, user.clienteId), temModulo(user.empresaId, "orcamentos")]);
  // Loja de Módulos: com Orçamentos desligado, a proposta sai da lista (como no lembrete); a OS continua
  const itens = todos.filter((i) => comOrcamentos || i.tipo !== "orcamento");

  return (
    <div className="space-y-6">
      <PortalTitulo titulo="Pedido de compra" descricao="Anexe o pedido de compra dos serviços prestados. Após a conferência, o faturamento segue." />
      <PedidoCompraPortal
        itens={itens.map((i) => ({ ...i, concluidoEm: i.concluidoEm?.toISOString() ?? null, ultimoLembrete: undefined }))}
        enviados={enviados.map((p) => ({ id: p.id, numero: p.numero, data: p.data.toISOString(), valor: p.valor, situacao: p.situacao, motivoRecusa: p.motivoRecusa, enviadoEm: p.enviadoEm.toISOString(), itens: p.itens, chaves: p.chaves, anexoNome: p.anexoNome }))}
      />
    </div>
  );
}
