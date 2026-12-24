import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaProdutos } from "@/components/config/telas/produtos";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { podeVerProdutos } from "@/lib/estoque/produtos-acesso";

export const metadata: Metadata = { title: "Produtos" };
export const dynamic = "force-dynamic";

/** Estoque › Produtos: o mesmo cadastro das Configurações, aberto pelo menu também para quem só cadastra produtos (como no Conta Azul) */
export default async function EstoqueProdutosPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!podeVerProdutos(u.permissoes, u.role)) redirect("/sem-permissao");
  return <TelaProdutos />;
}
