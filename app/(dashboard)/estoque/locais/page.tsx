import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaLocaisEstoque } from "@/components/config/telas/locais-estoque";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Locais de estoque" };
export const dynamic = "force-dynamic";

/** Estoque › Locais de estoque: o cadastro das Configurações, com a mesma permissão, aberto pelo menu (como no Conta Azul) */
export default async function EstoqueLocaisPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "configuracoes", "visualizar", u.role)) redirect("/sem-permissao");
  return <TelaLocaisEstoque voltar="/estoque" />;
}
