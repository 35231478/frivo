import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { carregarPedido, pedidoParaTela } from "@/lib/compras/pedido-server";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { NovoPedidoAvulso } from "@/components/compras/novo-pedido-avulso";

export const metadata: Metadata = { title: "Novo pedido avulso" };

const AJUDA = "Pedido que não vem de OS nem de orçamento, como reposição de estoque ou ferramenta. Os produtos do cadastro trazem o valor da última compra como referência.";

/** PC avulso (sem OS/orçamento — ex.: reposição de estoque): Compras › Gerenciar, na tela e na API */
export default async function NovoPedidoAvulsoPage({ searchParams }: { searchParams: Promise<{ duplicar?: string }> }) {
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("compras");
  const u = session.user;
  if (!pode(u.permissoes, "compras", "gerenciar", u.role)) redirect("/sem-permissao");
  // CE-03: Duplicar abre o pedido novo com os itens do outro (o prazo não vem: é de cada compra)
  const { duplicar } = await searchParams;
  const origem = duplicar ? await carregarPedido(duplicar, u.empresaId) : null;
  const modelo = origem ? pedidoParaTela(origem, u) : undefined;
  return (
    // Em tela cheia, como as compras no Conta Azul (components/ui/tela-cheia.tsx). Combinado com a sessão de Compras:
    // só esta página; o editor do pedido (e os botões dele) e a página do pedido ficam como estão
    <TelaCheia titulo={modelo && modelo.origem.tipo !== "AVULSO" ? "Novo pedido" : "Novo pedido avulso"} dica={AJUDA} lista="/compras/pedidos" aoLadoDoTitulo={modelo ? `Cópia de ${modelo.numero}` : "Sem OS nem orçamento — por exemplo, reposição de estoque."}>
      <div className="card-padded">
        <ProtegerSaida><NovoPedidoAvulso modelo={modelo} /></ProtegerSaida>
      </div>
    </TelaCheia>
  );
}
