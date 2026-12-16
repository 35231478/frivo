import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

/** Link direto: abre Retorno programado na gaveta da página de Configurações (módulo desligado: não abre). */
export default async function Page() {
  await exigirModuloNaPagina("retornos");
  redirect(hrefSecaoConfig("retornos"));
}
