import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { OrcamentoForm } from "@/components/forms/orcamento-form";
import { dadosNovoOrcamento } from "@/lib/orcamentos/form-dados";
import { conversaParaOrcamento } from "@/lib/whatsapp/os-server";

export const metadata: Metadata = { title: "Novo orçamento" };

export default async function NovoOrcamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ clienteId?: string; osId?: string; conversa?: string }>;
}) {
  const { clienteId: clientePedido, osId, conversa } = await searchParams;
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  // Sem permissão de criar: volta para a lista (o botão "Novo orçamento" já fica oculto; a API também recusa)
  if (!pode(session?.user?.permissoes, "orcamentos", "criar", session?.user?.role)) redirect("/orcamentos");
  const empresaId = session!.user!.empresaId;
  // Atendimento WhatsApp (PR 4): "Criar orçamento" na conversa → o cliente é o dela, e o orçamento fica ligado ao salvar
  const conversaWhatsapp = conversa ? await conversaParaOrcamento(session!.user!, empresaId, conversa) : null;
  const clienteId = conversaWhatsapp?.clienteId ?? clientePedido;

  return <ProtegerSaida><OrcamentoForm mode="novo" conversaWhatsapp={conversaWhatsapp} {...await dadosNovoOrcamento(empresaId, { clienteId, osId })} /></ProtegerSaida>;
}
