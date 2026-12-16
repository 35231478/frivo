import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { PageHeader } from "@/components/ui/page-header";
import { NovoPedidoAvulso } from "@/components/compras/novo-pedido-avulso";

export const metadata: Metadata = { title: "Novo pedido avulso" };

const AJUDA = "Pedido que não vem de OS nem de orçamento, como reposição de estoque ou ferramenta. Os produtos do cadastro trazem o valor da última compra como referência.";

/** PC avulso (sem OS/orçamento — ex.: reposição de estoque): Compras › Gerenciar, na tela e na API */
export default async function NovoPedidoAvulsoPage() {
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("compras");
  const u = session!.user!;
  if (!pode(u.permissoes, "compras", "gerenciar", u.role)) redirect("/sem-permissao");
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <PageHeader title="Novo pedido avulso" description="Sem OS nem orçamento — por exemplo, reposição de estoque." dica={AJUDA} backHref="/compras/pedidos" />
      <div className="card-padded">
        <ProtegerSaida><NovoPedidoAvulso /></ProtegerSaida>
      </div>
    </div>
  );
}
