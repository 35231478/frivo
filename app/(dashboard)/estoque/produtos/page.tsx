import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaProdutos } from "@/components/config/telas/produtos";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Produtos" };
export const dynamic = "force-dynamic";

/** Estoque › Produtos: o mesmo cadastro das Configurações, com a mesma permissão, aberto pelo menu (como no Conta Azul) */
export default async function EstoqueProdutosPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "configuracoes", "visualizar", u.role)) redirect("/sem-permissao");
  return <TelaProdutos />;
}
