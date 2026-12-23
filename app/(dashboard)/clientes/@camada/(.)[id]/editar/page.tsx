import type { Metadata } from "next";
import EditarClientePage from "../../../[id]/editar/page";
import { PainelSobreLista, SobreLista } from "@/components/listagem/painel-sobre-lista";

export const metadata: Metadata = { title: "Editar cliente" };

/** "Editar" no painel do cliente: a edição abre no mesmo painel, com a lista por baixo; salvar volta à ficha no painel */
export default function EditarClienteSobreListaPage(props: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; perfil?: string }> }) {
  return (
    <SobreLista>
      <PainelSobreLista titulo="Editar cliente" rotaLista="/clientes">
        <EditarClientePage {...props} />
      </PainelSobreLista>
    </SobreLista>
  );
}
