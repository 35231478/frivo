import { redirect } from "next/navigation";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

/** Link antigo: o app ainda não mede o próprio uso (lib/metricas-app/uso), e o painel ficava sem número. Volta ao App do colaborador. */
export default function Page() {
  redirect(hrefSecaoConfig("app-colaborador"));
}
