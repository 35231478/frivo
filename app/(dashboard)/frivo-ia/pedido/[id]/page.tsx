import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { horaBR } from "@/lib/fuso";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { cartaoDaPessoa, estadoDoCartao } from "@/lib/whatsapp/comando/link-server";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { PageHeader } from "@/components/ui/page-header";
import { PedidoDoWhatsapp } from "@/components/ia/pedido-do-whatsapp";

export const metadata: Metadata = { title: "Pedido pelo WhatsApp" };
export const dynamic = "force-dynamic";

/**
 * O cartão que o WhatsApp mandou por link (lib/whatsapp/comando/link-server): exige login, só abre para a pessoa e a
 * empresa do pedido, vale uma vez e vence. Para qualquer outra pessoa, a página não existe.
 */
export default async function PedidoDoWhatsappPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirSessao();
  const ctx = await contextoDaSessao();
  const { id } = await params;
  const cartao = ctx && await cartaoDaPessoa(id, ctx);
  const estado = cartao && await estadoDoCartao(cartao, ctx);
  if (!estado) notFound();
  return (
    <div className="space-y-4" data-pagina-pedido-whatsapp>
      <NomeNaTrilha id={id} nome={estado.situacao === "encerrado" ? estado.titulo : estado.proposta.titulo} />
      <PageHeader backHref="/frivo-ia" title="Pedido pelo WhatsApp" description={estado.situacao === "aberto" ? `Vale até ${horaBR(new Date(estado.vence))} e confirma uma vez.` : undefined} />
      <PedidoDoWhatsapp id={id} estado={estado} />
    </div>
  );
}
