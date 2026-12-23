import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaTabelasPreco } from "@/components/config/telas/tabelas-preco";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Tabelas de preços" };
export const dynamic = "force-dynamic";

/** Estoque › Tabelas de preços: o cadastro das Configurações, com a mesma permissão, aberto pelo menu (como no Conta Azul) */
export default async function EstoqueTabelasPrecoPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "configuracoes", "visualizar", u.role)) redirect("/sem-permissao");
  return <TelaTabelasPreco />;
}
