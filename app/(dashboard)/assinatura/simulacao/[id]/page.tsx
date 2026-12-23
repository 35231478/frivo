import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { cobrancaDaSimulacao } from "@/lib/assinatura/servidor";
import { ehAdminDaEmpresa } from "@/lib/assinatura/rotas";
import { PagamentoSimulado } from "@/components/assinatura/pagamento-simulado";

export const metadata: Metadata = { title: "Pagamento simulado" };

/** SÓ NA SIMULAÇÃO (sem a chave do Asaas, fora de produção): a página de pagamento no lugar da do Asaas. Senão, 404. */
export default async function PagamentoSimuladoPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await exigirSessao();
  if (!ehAdminDaEmpresa(session.user.role)) redirect("/sem-permissao");
  const { id } = await params;
  const cobranca = await cobrancaDaSimulacao(session.user.empresaId as string, id);
  if (!cobranca) notFound();
  return <PagamentoSimulado cobranca={cobranca} />;
}
