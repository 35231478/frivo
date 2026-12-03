import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

// As faturas avulsas aparecem na lista de medições/faturas
export default async function FaturasPage() {
  await exigirModuloNaPagina("financeiro");
  redirect("/financeiro/medicoes");
}
