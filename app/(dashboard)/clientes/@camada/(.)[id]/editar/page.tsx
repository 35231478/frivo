import type { Metadata } from "next";
import EditarClientePage from "../../../[id]/editar/page";
import { PaginaFixaNoLugarDaLista } from "@/components/listagem/painel-sobre-lista";

export const metadata: Metadata = { title: "Editar cadastro" };

/** "Editar" pela lista ou pela ficha: a mesma tela cheia do cadastro novo (23/12, como no Conta Azul); salvar volta para onde a pessoa estava */
export default function EditarClienteSobreListaPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; perfil?: string }> }) {
  return <PaginaFixaNoLugarDaLista><EditarClientePage {...props} /></PaginaFixaNoLugarDaLista>;
}
