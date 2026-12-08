import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { ClienteForm } from "@/components/forms/cliente-form";

export const metadata: Metadata = { title: "Novo cliente" };

export default async function NovoClientePage() {
  const session = await auth();
  // Sem permissão de criar: "Sem permissão", como as outras telas (QA-20: antes voltava calado para a lista)
  if (!pode(session?.user?.permissoes, "clientes", "criar", session?.user?.role)) redirect("/sem-permissao");
  return <ProtegerSaida><ClienteForm /></ProtegerSaida>;
}
