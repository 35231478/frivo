import type { Metadata } from "next";
import EquipamentoPerfilPage from "../../[id]/page";
import NovoEquipamentoPage from "../../novo/page";
import ConferirCadastroPage from "../../conferir/page";
import ManuaisPage from "../../manuais/page";
import { PaginaFixaNoLugarDaLista, SobreLista } from "@/components/listagem/painel-sobre-lista";
import { ehIdDeEquipamento } from "@/lib/equipamento/painel";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: id === "novo" ? "Novo equipamento" : id === "conferir" ? "Conferir cadastro" : id === "manuais" ? "Manuais" : "Equipamento" };
}

/**
 * O equipamento aberto pela lista (como no Field): a mesma ficha (as mesmas consultas e permissões), num painel por
 * cima da lista, que continua montada por baixo. As páginas fixas (Novo equipamento, Conferir cadastro, Manuais) aparecem no
 * lugar da lista, sem painel.
 */
export default async function EquipamentoSobreListaPage(props: Props) {
  const { id } = await props.params;
  if (id === "novo") return <PaginaFixaNoLugarDaLista><NovoEquipamentoPage searchParams={props.searchParams} /></PaginaFixaNoLugarDaLista>;
  if (id === "manuais") return <PaginaFixaNoLugarDaLista><ManuaisPage /></PaginaFixaNoLugarDaLista>;
  if (!ehIdDeEquipamento(id)) return <PaginaFixaNoLugarDaLista><ConferirCadastroPage searchParams={props.searchParams} /></PaginaFixaNoLugarDaLista>;
  return <SobreLista><EquipamentoPerfilPage params={props.params as Promise<{ id: string }>} searchParams={props.searchParams} /></SobreLista>;
}
