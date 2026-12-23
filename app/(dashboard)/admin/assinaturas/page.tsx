import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { ehDonoDoFrivo } from "@/lib/anotacoes/dono";
import { painelDoDono } from "@/lib/assinatura/servidor";
import { PainelAssinaturas } from "@/components/assinatura/painel-assinaturas";

export const metadata: Metadata = { title: "Assinaturas" };

/** Área do dono do Frivo: os planos e a situação da assinatura de cada empresa (só SUPER_ADMIN; a API também recusa). */
export default async function AssinaturasAdminPage() {
  const session = await exigirSessao();
  if (!ehDonoDoFrivo(session.user)) redirect("/sem-permissao");
  return <PainelAssinaturas inicial={await painelDoDono()} />;
}
