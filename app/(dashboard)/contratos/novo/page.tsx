import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { pode } from "@/lib/permissoes";
import { ContratoForm } from "@/components/forms/contrato-form";
import { NovaVendaOuContrato } from "@/components/contratos/nova-venda-contrato";
import { contratoDoOrcamentoNaTela } from "@/lib/contratos/do-orcamento-server";
import { modeloParaDuplicar } from "@/lib/contratos/duplicar-server";
import { dadosDoNovoContrato } from "@/lib/contratos/novo-server";
import { dadosNovoOrcamento } from "@/lib/orcamentos/form-dados";
import { vendaParaOFormulario } from "@/lib/orcamentos/venda-server";
import { limiteDeDesconto } from "@/lib/orcamentos/aprovacao-desconto-server";
import { contratoDaLicitacaoNaTela } from "@/lib/licitacoes/contrato-server";

export const metadata: Metadata = { title: "Novo contrato" };

/**
 * Novo contrato = a Nova venda com Venda recorrente marcada (23/12, como no Conta Azul): o mesmo formulário de
 * /orcamentos/novo. Quem abre é quem pode criar contrato ("Contratos › criar"), a mesma permissão do POST
 * /api/contratos; sem Orçamentos › criar (ou com o módulo desligado), os outros tipos de venda ficam travados.
 * OR-07: com ?orcamentoId=, o contrato abre preenchido com o orçamento aprovado (o que não serve abre vazio).
 * Item 5: com ?duplicar=, abre preenchido com outro contrato da empresa (o Duplicar da visualização).
 * Licitações: com ?licitacaoId=, abre preenchido com a licitação ganha (cliente, itens, valores e vigência da ata).
 */
export default async function NovoContratoPage({ searchParams }: { searchParams: Promise<{ orcamentoId?: string; duplicar?: string; clienteId?: string; licitacaoId?: string }> }) {
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  const u = session.user;
  if (!pode(u.permissoes, "contratos", "criar", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;
  const { orcamentoId, duplicar, clienteId, licitacaoId } = await searchParams;
  const [doOrcamento, modelo, daLicitacao] = await Promise.all([
    contratoDoOrcamentoNaTela(empresaId, orcamentoId, u),
    orcamentoId ? Promise.resolve(null) : modeloParaDuplicar(empresaId, duplicar),
    orcamentoId ? Promise.resolve(null) : contratoDaLicitacaoNaTela(session.user, licitacaoId),
  ]);
  const contrato = await dadosDoNovoContrato(u, { vendedorId: doOrcamento?.vendedorId });
  if (doOrcamento || modelo || daLicitacao) {
    return <Suspense><ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}><ContratoForm {...contrato} doOrcamento={doOrcamento} modelo={modelo} daLicitacao={daLicitacao} /></ProtegerSaida></Suspense>;
  }
  const temOrcamentos = empresaTemModulo(await modulosDesligados(empresaId), "orcamentos");
  const podeVender = temOrcamentos && pode(u.permissoes, "orcamentos", "criar", u.role);
  const [dados, venda] = podeVender
    ? await Promise.all([dadosNovoOrcamento(empresaId, { clienteId }), vendaParaOFormulario(empresaId, { vendedorId: u.id ?? null, podeTrocar: pode(u.permissoes, "orcamentos", "trocarVendedor", u.role) })])
    : [{ clientes: [], catalogoServicos: [], catalogoProdutos: [], clienteIdInicial: clienteId }, undefined];
  const soContrato = podeVender ? undefined : temOrcamentos ? "Pede a permissão Orçamentos › Criar." : "O módulo Orçamentos está desligado.";
  return <Suspense><ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}><NovaVendaOuContrato mode="novo" vendaInicial="RECORRENTE" venda={venda} contrato={contrato} soContrato={soContrato} {...dados} limiteDesconto={await limiteDeDesconto(u.id, u.role)} /></ProtegerSaida></Suspense>;
}
