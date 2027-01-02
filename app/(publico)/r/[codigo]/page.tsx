import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ehAberturaDaPagina } from "@/lib/orcamentos/ciclo";
import { linkPorCodigo, registrarAbertura } from "@/lib/relatorio-envio/server";
import { metadataDoRelatorio, origemDe } from "@/lib/relatorio-envio/metadata";
import { caminhoCurto } from "@/lib/relatorio-envio/regras";
import { paginaDoLink, tituloDoLimite } from "@/lib/publico/limite-do-link-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ codigo: string }> };

/** A prévia (Open Graph) do link curto: a empresa assinante; código cancelado ou inexistente, nada */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const limite = await tituloDoLimite();
  if (limite) return limite;
  const { codigo } = await params;
  const link = await linkPorCodigo(codigo);
  const origem = origemDe(await headers());
  return metadataDoRelatorio(link?.previa ?? null, {
    logo: link?.previa.temLogo && origem ? `${origem}/api/publico/relatorio-logo?c=${encodeURIComponent(codigo)}` : null,
    url: link && origem ? `${origem}${caminhoCurto(codigo)}` : null,
  });
}

/**
 * LINK CURTO do relatório (R2): /r/<código> leva ao relatório público da atividade. Cancelado ou inexistente: a mesma
 * 404. Uma pessoa abrindo conta a abertura (a primeira é o "aberto" do envio) e segue para o relatório; o robô da
 * prévia (WhatsApp, e-mail) fica nesta página, que só tem a prévia, e não conta.
 */
async function LinkCurtoRelatorio({ params }: Props) {
  const { codigo } = await params;
  const link = await linkPorCodigo(codigo);
  if (!link) notFound();
  const h = await headers();
  if (!ehAberturaDaPagina(h)) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-2 px-4 text-center">
        <h1 className="text-lg font-semibold text-ink">{link.previa.titulo}</h1>
        {link.previa.descricao && <p className="text-sm text-ink-muted">{link.previa.descricao}</p>}
        <a href={link.destino} className="mt-2 text-sm font-semibold text-primary-600 hover:text-primary-700">Abrir o relatório</a>
      </main>
    );
  }
  const sessao = await auth().catch(() => null);
  await registrarAbertura(link, { cabecalhos: h, empresaIdSessao: (sessao?.user as { empresaId?: string } | undefined)?.empresaId ?? null });
  redirect(link.destino);
}

export default paginaDoLink(LinkCurtoRelatorio);
