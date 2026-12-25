import { redirect } from "next/navigation";
import { HREF_CONFIGURAR_FOLHA } from "@/lib/folha/mes";

/** O endereço antigo: a configuração fica na Folha do mês */
export default function ConfigurarLancamentoPage() {
  redirect(HREF_CONFIGURAR_FOLHA);
}
