import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaMarcas } from "@/components/config/telas/marcas";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Marcas" };
export const dynamic = "force-dynamic";

/** Estoque › Marcas: o cadastro das Configurações, com a mesma permissão, aberto pelo menu (como no Conta Azul) */
export default async function EstoqueMarcasPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "configuracoes", "visualizar", u.role)) redirect("/sem-permissao");
  return <TelaMarcas voltar="/estoque" />;
}
