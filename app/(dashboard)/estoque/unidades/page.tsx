import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaUnidadesMedida } from "@/components/config/telas/unidades-medida";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Unidades de medida" };
export const dynamic = "force-dynamic";

/** Estoque › Unidades de medida: o cadastro das Configurações, com a mesma permissão, aberto pelo menu (como no Conta Azul) */
export default async function EstoqueUnidadesPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "configuracoes", "visualizar", u.role)) redirect("/sem-permissao");
  return <TelaUnidadesMedida voltar="/estoque" />;
}
