import type { Metadata } from "next";
import EditarEquipamentoPage from "../../../[id]/editar/page";
import { PainelSobreLista, SobreLista } from "@/components/listagem/painel-sobre-lista";
import { ROTA_LISTA_EQUIPAMENTOS } from "@/lib/equipamento/painel";

export const metadata: Metadata = { title: "Editar equipamento" };

/** "Editar" no painel do equipamento: a edição abre no mesmo painel, com a lista por baixo; salvar volta à ficha no painel */
export default function EditarEquipamentoSobreListaPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; de?: string }> }) {
  return (
    <SobreLista>
      <PainelSobreLista titulo="Editar equipamento" rotaLista={ROTA_LISTA_EQUIPAMENTOS}>
        <EditarEquipamentoPage {...props} />
      </PainelSobreLista>
    </SobreLista>
  );
}
