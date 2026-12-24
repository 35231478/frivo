import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaMarcas } from "@/components/config/telas/marcas";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { podeVerProdutos } from "@/lib/estoque/produtos-acesso";

export const metadata: Metadata = { title: "Marcas" };
export const dynamic = "force-dynamic";

/** Estoque › Marcas: o cadastro das Configurações, aberto pelo menu também para quem só cadastra produtos (como no Conta Azul) */
export default async function EstoqueMarcasPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!podeVerProdutos(u.permissoes, u.role)) redirect("/sem-permissao");
  return <TelaMarcas voltar="/estoque" />;
}
