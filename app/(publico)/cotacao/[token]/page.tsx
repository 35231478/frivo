import { notFound } from "next/navigation";
import { cotacaoPublica } from "@/lib/compras/cotacao-server";
import { DocumentoCancelado } from "@/components/public/documento-cancelado";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { LinkVencido } from "@/components/public/link-vencido";
import { cotacaoVencidaNoLink } from "@/lib/publico/validade-server";
import { RespostaCotacaoPublica } from "@/components/compras/resposta-cotacao-publica";
import { paginaDoLink } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cotação", robots: { index: false, follow: false } };

/**
 * Frente F, item 3: a COTAÇÃO para o fornecedor responder, sem login (link com o token da cotação dele). Mostra a
 * empresa, o pedido e os itens com a quantidade; o fornecedor preenche o preço de cada um (ou "Não tenho"), o frete, a
 * entrega, a validade e a condição de pagamento. Nada de preço de outro fornecedor. Depois da escolha (ou do pedido
 * encerrado) a resposta fica só para ver.
 */
async function CotacaoPublicaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  const d = await cotacaoPublica(token);
  if (!d) notFound();
  if (d.pedido.cancelado || d.cotacao.situacao === "DESCARTADA") return <DocumentoCancelado empresa={await empresaDoToken("cotacao", token)} />;
  if (await cotacaoVencidaNoLink(token)) return <LinkVencido empresa={await empresaDoToken("cotacao", token)} />;
  const empresa = d.empresa.nomeFantasia || d.empresa.nome;
  return (
    <div className="min-h-screen bg-surface-page py-4 sm:py-8">
      <main className="mx-auto max-w-3xl px-3 sm:px-6 space-y-4" data-cotacao-publica>
        <header className="card-padded flex items-center gap-4">
          {d.empresa.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.empresa.logo} alt="" className="h-12 w-auto max-w-[140px] object-contain" />
          )}
          <div className="min-w-0">
            <p className="text-xs text-ink-muted">Pedido de cotação · {d.pedido.numero}</p>
            <h1 className="text-lg font-bold text-ink truncate">{empresa}</h1>
            <p className="text-sm text-ink-muted">Para {d.cotacao.fornecedor.nome}{d.pedido.prazoNecessario ? ` · necessário até ${new Date(d.pedido.prazoNecessario).toLocaleDateString("pt-BR", { timeZone: "UTC" })}` : ""}</p>
          </div>
        </header>
        {d.pedido.observacao && <p className="card-padded text-sm text-ink whitespace-pre-wrap" data-observacao-pedido-cotacao>{d.pedido.observacao}</p>}
        <RespostaCotacaoPublica
          token={token} empresa={empresa} itens={d.itens} cotacao={d.cotacao}
          fechada={d.pedido.encerrado || d.cotacao.situacao === "ESCOLHIDA"}
          contato={[d.empresa.telefone, d.empresa.email].filter(Boolean).join(" · ") || null}
        />
      </main>
    </div>
  );
}

export default paginaDoLink(CotacaoPublicaPage);
