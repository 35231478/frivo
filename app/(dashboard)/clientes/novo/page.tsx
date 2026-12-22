import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { ClienteForm } from "@/components/forms/cliente-form";

export const metadata: Metadata = { title: "Novo cliente" };

export default async function NovoClientePage() {
  const session = await exigirSessao();
  // Sem permissão de criar: "Sem permissão", como as outras telas (QA-20: antes voltava calado para a lista)
  if (!pode(session.user.permissoes, "clientes", "criar", session.user.role)) redirect("/sem-permissao");
  // Em tela cheia, como no Conta Azul: o título na barra; o X, o Cancelar e o Esc voltam para onde a pessoa estava
  return <TelaCheia titulo="Novo cliente" lista="/clientes"><ProtegerSaida><ClienteForm /></ProtegerSaida></TelaCheia>;
}
