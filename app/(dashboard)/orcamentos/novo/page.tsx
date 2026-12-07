import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode, type Permissoes } from "@/lib/permissoes";
import { OrcamentoForm } from "@/components/forms/orcamento-form";
import { dadosNovoOrcamento } from "@/lib/orcamentos/form-dados";
import { conversaParaOrcamento } from "@/lib/whatsapp/os-server";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { MAX_OCORRENCIAS_ORCAMENTO } from "@/lib/ocorrencias/orcamento-server";
import { ErroOcorrencias } from "@/lib/ocorrencias/servidor";

export const metadata: Metadata = { title: "Novo orçamento" };

export default async function NovoOrcamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ clienteId?: string; osId?: string; conversa?: string; ocorrencias?: string }>;
}) {
  const { clienteId: clientePedido, osId, conversa, ocorrencias: idsOcorrencias } = await searchParams;
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  // Sem permissão de criar: volta para a lista (o botão "Novo orçamento" já fica oculto; a API também recusa)
  if (!pode(session?.user?.permissoes, "orcamentos", "criar", session?.user?.role)) redirect("/orcamentos");
  const empresaId = session!.user!.empresaId;
  // Atendimento WhatsApp (PR 4): "Criar orçamento" na conversa → o cliente é o dela, e o orçamento fica ligado ao salvar
  const conversaWhatsapp = conversa ? await conversaParaOrcamento(session!.user!, empresaId, conversa) : null;
  const clienteId = conversaWhatsapp?.clienteId ?? clientePedido;
  // A34: "Gerar orçamento" do painel Ocorrências → o local, a descrição e os itens sugeridos vêm das escolhidas
  const ids = [...new Set((idsOcorrencias ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, MAX_OCORRENCIAS_ORCAMENTO);
  const ocorrencias = ids.length ? { ids, tipos: tiposQuePodeTratar(session!.user!.permissoes as Permissoes, session!.user!.role) } : null;

  let dados: Awaited<ReturnType<typeof dadosNovoOrcamento>>;
  try {
    dados = await dadosNovoOrcamento(empresaId, { clienteId, osId, ocorrencias });
  } catch (e) {
    if (e instanceof ErroOcorrencias) redirect(`/ocorrencias?aviso=${encodeURIComponent(e.message)}`);
    throw e;
  }
  return <ProtegerSaida><OrcamentoForm mode="novo" conversaWhatsapp={conversaWhatsapp} {...dados} /></ProtegerSaida>;
}
