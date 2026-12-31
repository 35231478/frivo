import type { Metadata } from "next";
import OsDetalhePage from "../../[id]/page";
import NovaOsLayout from "../../nova/layout";
import NovaOrdemPage from "../../nova/page";
import ServicoJaFeitoPage, { metadata as metaJaFeita } from "../../ja-feita/page";
import EtapasComPrazoPage, { metadata as metaEtapas } from "../../etapas/page";
import CumprimentoPage, { metadata as metaCumprimento } from "../../cumprimento/page";
import ConferirMateriaisPage, { metadata as metaConferir } from "../../conferir-materiais/page";
import { OsSobreLista, PaginaFixaNoLugar } from "@/components/os/ficha/painel-os";
import { ehIdDeOs, type PaginaFixaOrdens } from "@/lib/os/painel";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

/**
 * O Next intercepta TODO endereço /ordens/<algo> navegado de dentro de /ordens, inclusive as páginas fixas
 * (Nova OS, Serviço já feito, Etapas com prazo, Cumprimento e Conferir materiais só redirecionam). Para elas, a página certa aparece no lugar da lista
 * (que fica escondida por baixo), como se não houvesse painel; recarregar abre a mesma página.
 */
const FIXAS: Record<PaginaFixaOrdens, { titulo: Metadata["title"]; pagina: (p: Props) => React.ReactNode }> = {
  nova: { titulo: "Nova ordem de serviço", pagina: () => <NovaOsLayout><NovaOrdemPage /></NovaOsLayout> },
  "ja-feita": { titulo: metaJaFeita.title, pagina: () => <ServicoJaFeitoPage /> },
  etapas: { titulo: metaEtapas.title, pagina: (p) => <EtapasComPrazoPage searchParams={p.searchParams} /> },
  cumprimento: { titulo: metaCumprimento.title, pagina: (p) => <CumprimentoPage searchParams={p.searchParams} /> },
  "conferir-materiais": { titulo: metaConferir.title, pagina: () => <ConferirMateriaisPage /> },
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: ehIdDeOs(id) ? "Ordem de serviço" : FIXAS[id as PaginaFixaOrdens].titulo };
}

/**
 * A OS aberta pela lista (Field, parte 1b): a mesma página da OS (as mesmas consultas e permissões), num painel
 * por cima da lista, que continua montada por baixo. O X volta para ela como estava.
 */
export default async function OsSobreListaPage(props: Props) {
  const { id } = await props.params;
  if (!ehIdDeOs(id)) return <PaginaFixaNoLugar>{FIXAS[id as PaginaFixaOrdens].pagina(props)}</PaginaFixaNoLugar>;
  return <OsSobreLista><OsDetalhePage {...props} /></OsSobreLista>;
}
