import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { JaFeitaClient } from "@/components/os/ja-feita/ja-feita-client";

export const metadata: Metadata = { title: "Serviço já feito" };

/** Como a Nova OS: sem "OS › Criar", volta para a lista. Quem lê o relato é a Frivo IA: com o módulo desligado, também */
export default async function ServicoJaFeitoPage() {
  const session = await exigirSessao();
  if (!pode(session.user.permissoes, "ordens", "criar", session.user.role) || !(await temModulo(session.user.empresaId, MODULO_IA))) redirect("/ordens");
  return <JaFeitaClient />;
}
