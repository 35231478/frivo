import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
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

export const metadata: Metadata = { title: "Novo contrato" };

/**
 * Novo contrato = a Nova venda com Venda recorrente marcada (23/12, como no Conta Azul): o mesmo formulário de
 * /orcamentos/novo. Quem abre é quem pode criar contrato ("Contratos › criar"), a mesma permissão do POST
 * /api/contratos; sem Orçamentos › criar (ou com o módulo desligado), os outros tipos de venda ficam travados.
 * OR-07: com ?orcamentoId=, o contrato abre preenchido com o orçamento aprovado (o que não serve abre vazio).
 * Item 5: com ?duplicar=, abre preenchido com outro contrato da empresa (o Duplicar da visualização).
 */
export default async function NovoContratoPage({ searchParams }: { searchParams: Promise<{ orcamentoId?: string; duplicar?: string; clienteId?: string }> }) {
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  const u = session.user;
  if (!pode(u.permissoes, "contratos", "criar", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;
  const { orcamentoId, duplicar, clienteId } = await searchParams;
  const [doOrcamento, modelo] = await Promise.all([
    contratoDoOrcamentoNaTela(empresaId, orcamentoId, u),
    orcamentoId ? Promise.resolve(null) : modeloParaDuplicar(empresaId, duplicar),
  ]);
  const contrato = await dadosDoNovoContrato(u, { vendedorId: doOrcamento?.vendedorId });
  if (doOrcamento || modelo) {
    return <Suspense><ProtegerSaida><ContratoForm {...contrato} doOrcamento={doOrcamento} modelo={modelo} /></ProtegerSaida></Suspense>;
  }
  const temOrcamentos = empresaTemModulo(await modulosDesligados(empresaId), "orcamentos");
  const podeVender = temOrcamentos && pode(u.permissoes, "orcamentos", "criar", u.role);
  const [dados, venda] = podeVender
    ? await Promise.all([dadosNovoOrcamento(empresaId, { clienteId }), vendaParaOFormulario(empresaId, { vendedorId: u.id ?? null, podeTrocar: pode(u.permissoes, "orcamentos", "trocarVendedor", u.role) })])
    : [{ clientes: [], catalogoServicos: [], catalogoProdutos: [], clienteIdInicial: clienteId }, undefined];
  const soContrato = podeVender ? undefined : temOrcamentos ? "Pede a permissão Orçamentos › Criar." : "O módulo Orçamentos está desligado.";
  return <Suspense><ProtegerSaida><NovaVendaOuContrato mode="novo" vendaInicial="RECORRENTE" venda={venda} contrato={contrato} soContrato={soContrato} {...dados} /></ProtegerSaida></Suspense>;
}
