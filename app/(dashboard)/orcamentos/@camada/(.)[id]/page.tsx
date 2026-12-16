import type { Metadata } from "next";
import OrcamentoDetalhePage from "../../[id]/page";
import NovoOrcamentoPage from "../../novo/page";
import { OrcamentoSobreLista, PaginaNoLugarDaLista } from "@/components/orcamento/painel-orcamento";
import { ehIdDeOrcamento } from "@/lib/orcamentos/painel";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: ehIdDeOrcamento(id) ? "Orçamento" : "Novo orçamento" };
}

/**
 * O orçamento aberto pela lista (Field, op05): a mesma página (as mesmas consultas e permissões), num painel por
 * cima da lista, que fica montada por baixo. O Next intercepta todo /orcamentos/<algo> navegado da lista; o
 * "Novo orçamento" aparece no lugar dela, sem painel.
 */
export default async function OrcamentoSobreListaPage(props: Props) {
  const { id } = await props.params;
  if (!ehIdDeOrcamento(id)) return <PaginaNoLugarDaLista><NovoOrcamentoPage searchParams={props.searchParams} /></PaginaNoLugarDaLista>;
  return <OrcamentoSobreLista><OrcamentoDetalhePage {...props} /></OrcamentoSobreLista>;
}
