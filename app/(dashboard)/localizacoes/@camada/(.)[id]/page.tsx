import type { Metadata } from "next";
import LocalizacaoPage from "../../[id]/page";
import NovaLocalizacaoPage from "../../nova/page";
import { PaginaFixaNoLugarDaLista, SobreLista } from "@/components/listagem/painel-sobre-lista";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await params).id === "nova" ? "Nova localização" : "Localização" };
}

/** O local aberto pela lista, num painel por cima dela; Nova localização aparece no lugar da lista */
export default async function LocalizacaoSobreListaPage(props: Props) {
  if ((await props.params).id === "nova") return <PaginaFixaNoLugarDaLista><NovaLocalizacaoPage /></PaginaFixaNoLugarDaLista>;
  return <SobreLista><LocalizacaoPage {...props} /></SobreLista>;
}
