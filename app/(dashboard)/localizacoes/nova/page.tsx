import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { NovaLocalizacao } from "@/components/localizacoes/nova-localizacao";

export const metadata: Metadata = { title: "Nova localização" };

/** O local de um cliente já cadastrado. Permissão: Clientes › Editar, a mesma da gravação. */
export default async function NovaLocalizacaoPage() {
  const u = (await exigirSessao()).user;
  if (!pode(u.permissoes, "clientes", "editar", u.role)) redirect("/sem-permissao");
  return <NovaLocalizacao />;
}
