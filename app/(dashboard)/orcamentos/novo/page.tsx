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
import { preenchimentoDoRetorno } from "@/lib/retornos/pendencia-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";

export const metadata: Metadata = { title: "Novo orçamento" };

export default async function NovoOrcamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ clienteId?: string; osId?: string; conversa?: string; ocorrencias?: string; retornoId?: string; venda?: string }>;
}) {
  const { clienteId: clientePedido, osId, conversa, ocorrencias: idsOcorrencias, retornoId, venda } = await searchParams;
  // "Vender" na lista de clientes (como a Nova venda do Conta Azul): ?venda=avulsa abre com Venda avulsa marcada
  const vendaInicial = venda === "avulsa" ? "AVULSA" as const : venda === "recorrente" ? "RECORRENTE" as const : undefined;
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  // Sem permissão de criar: volta para a lista (o botão "Novo orçamento" já fica oculto; a API também recusa)
  if (!pode(session.user.permissoes, "orcamentos", "criar", session.user.role)) redirect("/orcamentos");
  const empresaId = session.user.empresaId;
  // Atendimento WhatsApp (PR 4): "Criar orçamento" na conversa → o cliente é o dela, e o orçamento fica ligado ao salvar
  const conversaWhatsapp = conversa ? await conversaParaOrcamento(session.user, empresaId, conversa) : null;
  // Retorno programado: "Cliente confirmou" em Pendências → o cliente, o local e a descrição vêm do retorno; ao criar, ele
  // fica Confirmado. Sem Retorno › gerenciar ou com o módulo desligado, abre como um orçamento novo qualquer
  const podeRetorno = !!retornoId && !conversaWhatsapp && pode(session.user.permissoes, "retornos", "gerenciar", session.user.role)
    && empresaTemModulo(await modulosDesligados(empresaId), "retornos");
  const doRetorno = podeRetorno ? await preenchimentoDoRetorno(empresaId, retornoId!) : null;
  const retorno = doRetorno?.ok ? doRetorno.dados : null;
  const clienteId = conversaWhatsapp?.clienteId ?? retorno?.clienteId ?? clientePedido;
  // A34: "Gerar orçamento" do painel Ocorrências → o local, a descrição e os itens sugeridos vêm das escolhidas
  const ids = [...new Set((idsOcorrencias ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, MAX_OCORRENCIAS_ORCAMENTO);
  const ocorrencias = ids.length ? { ids, tipos: tiposQuePodeTratar(session.user.permissoes as Permissoes, session.user.role) } : null;

  let dados: Awaited<ReturnType<typeof dadosNovoOrcamento>>;
  try {
    dados = await dadosNovoOrcamento(empresaId, { clienteId, osId, ocorrencias });
  } catch (e) {
    if (e instanceof ErroOcorrencias) redirect(`/ocorrencias?aviso=${encodeURIComponent(e.message)}`);
    throw e;
  }
  if (retorno) {
    // O local do retorno manda no "Para:"; a descrição é a da manutenção programada (pode editar)
    const destinatarioInicial = dados.destinatarioInicial && retorno.unidadeId ? { ...dados.destinatarioInicial, unidadeId: retorno.unidadeId } : dados.destinatarioInicial;
    return (
      <ProtegerSaida>
        <OrcamentoForm mode="novo" vendaInicial={vendaInicial} {...dados} destinatarioInicial={destinatarioInicial} descricaoInicial={retorno.descricao} retornoProgramado={{ id: retorno.id, rotulo: retorno.rotulo }} />
      </ProtegerSaida>
    );
  }
  return <ProtegerSaida><OrcamentoForm mode="novo" vendaInicial={vendaInicial} conversaWhatsapp={conversaWhatsapp} {...dados} /></ProtegerSaida>;
}
