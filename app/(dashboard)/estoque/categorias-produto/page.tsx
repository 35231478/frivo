import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaCategoriasProduto } from "@/components/config/telas/categorias-produto";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Categorias de produto" };
export const dynamic = "force-dynamic";

/** Estoque › Categorias de produto: o cadastro das Configurações, com a mesma permissão, aberto pelo menu (como no Conta Azul) */
export default async function EstoqueCategoriasPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "configuracoes", "visualizar", u.role)) redirect("/sem-permissao");
  return <TelaCategoriasProduto voltar="/estoque" />;
}
