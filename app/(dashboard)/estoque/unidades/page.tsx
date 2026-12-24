import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaUnidadesMedida } from "@/components/config/telas/unidades-medida";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { podeVerProdutos } from "@/lib/estoque/produtos-acesso";

export const metadata: Metadata = { title: "Unidades de medida" };
export const dynamic = "force-dynamic";

/** Estoque › Unidades de medida: o cadastro das Configurações, aberto pelo menu também para quem só cadastra produtos (como no Conta Azul) */
export default async function EstoqueUnidadesPage() {
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!podeVerProdutos(u.permissoes, u.role)) redirect("/sem-permissao");
  return <TelaUnidadesMedida voltar="/estoque" />;
}
