import type { Metadata } from "next";
import EditarVeiculoPage from "../../../[id]/editar/page";
import { SobreLista } from "@/components/listagem/painel-sobre-lista";

export const metadata: Metadata = { title: "Veículo" };

/**
 * Como no Field: o Editar da lista abre o veículo num painel por cima da lista, que fica montada (filtros, página e
 * rolagem). A página do veículo já vem no painel (PainelSobreLista); aqui ela só ganha o modo "sobre a lista".
 */
export default function VeiculoSobreListaPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  return (
    <SobreLista>
      <EditarVeiculoPage {...props} />
    </SobreLista>
  );
}
