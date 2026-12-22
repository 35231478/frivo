import type { Metadata } from "next";
import EditarColaboradorPage from "../../../[id]/editar/page";
import { SobreLista } from "@/components/listagem/painel-sobre-lista";

export const metadata: Metadata = { title: "Colaborador" };

/**
 * Como no Field: clicar no colaborador abre a ficha num painel por cima da lista, que fica montada (filtros, página e
 * rolagem). A página da ficha já vem no painel (PainelSobreLista); aqui ela só ganha o modo "sobre a lista".
 */
export default function ColaboradorSobreListaPage(props: { params: Promise<{ id: string }>; searchParams?: Promise<{ aba?: string }> }) {
  return (
    <SobreLista>
      <EditarColaboradorPage {...props} />
    </SobreLista>
  );
}
