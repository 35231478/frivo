import { redirect } from "next/navigation";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

/** Link antigo: o App do colaborador saiu de Equipes (D12) e abre na gaveta de Configurações › Equipe de campo. */
export default function Page() {
  redirect(hrefSecaoConfig("app-colaborador"));
}
