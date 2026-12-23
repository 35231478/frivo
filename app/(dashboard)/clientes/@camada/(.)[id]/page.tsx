import type { Metadata } from "next";
import ClienteFichaPage from "../../[id]/page";
import NovoClientePage from "../../novo/page";
import { PaginaFixaNoLugarDaLista, SobreLista } from "@/components/listagem/painel-sobre-lista";
import { ehIdDeCliente } from "@/lib/clientes/painel";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; laudos?: string; perfil?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: ehIdDeCliente(id) ? "Cliente" : "Novo cadastro" };
}

/**
 * O cliente aberto pela lista (como no Field): a mesma ficha (as mesmas consultas e permissões), num painel por cima da
 * lista, que continua montada por baixo. "Novo cliente" (página fixa) aparece no lugar da lista, sem painel.
 */
export default async function ClienteSobreListaPage(props: Props) {
  const { id } = await props.params;
  if (!ehIdDeCliente(id)) return <PaginaFixaNoLugarDaLista><NovoClientePage searchParams={props.searchParams} /></PaginaFixaNoLugarDaLista>;
  return <SobreLista><ClienteFichaPage {...props} /></SobreLista>;
}
