import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaDadosFiscais } from "@/components/config/telas/dados-fiscais";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Dados fiscais" };

/** Financeiro › Fiscal: a mesma tela da gaveta de Configurações (quem é do Financeiro nem sempre vê Configurações). */
export default async function DadosFiscaisPage() {
  const session = await exigirModuloNaPagina("fiscal");
  // Configuração não abre em somente leitura (o Contador): o middleware já barra; aqui vale o acesso de agora
  if (session.user.somenteLeitura) redirect("/sem-permissao");
  return <TelaDadosFiscais voltar="/financeiro" />;
}
