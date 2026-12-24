import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaCategoriasProduto } from "@/components/config/telas/categorias-produto";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { podeVerProdutos } from "@/lib/estoque/produtos-acesso";

export const metadata: Metadata = { title: "Categorias de produto" };
export const dynamic = "force-dynamic";

/** Estoque › Categorias de produto: o cadastro das Configurações, aberto pelo menu também para quem só cadastra produtos (como no Conta Azul) */
export default async function EstoqueCategoriasPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!podeVerProdutos(u.permissoes, u.role)) redirect("/sem-permissao");
  return <TelaCategoriasProduto voltar="/estoque" />;
}
