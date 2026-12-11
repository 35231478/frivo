import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { pode, type Acao } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR } from "@/lib/periodo";
import { contasFinanceirasDaEmpresa } from "@/lib/financeiro/contas-financeiras-server";
import { ContaFinanceiraEditar } from "@/components/financeiro/conta-financeira-editar";

export const metadata: Metadata = { title: "Editar conta financeira" };

/**
 * A página da conta (docs/financeiro/paridade-demais-telas.md, Parte 3): o "Editar" da lista de Contas financeiras,
 * como no Conta Azul. Gravar é de quem edita as contas (Fluxo de caixa ou Configurações › gerenciar, como a lista).
 * Só a conta da empresa de quem chama.
 */
export default async function EditarContaFinanceiraPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  const p = (m: string, a: Acao) => pode(u.permissoes, m, a, u.role);
  if (!p("financeiro", "fluxoCaixa") && !p("configuracoes", "gerenciar")) redirect("/sem-permissao");
  const agora = new Date();
  const d = await contasFinanceirasDaEmpresa(u.empresaId, agora);
  const conta = d.contas.find((c) => c.id === id);
  if (!conta) notFound();
  return (
    <ContaFinanceiraEditar
      conta={conta}
      contas={d.contas.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, ativo: c.ativo }))}
      podeVerDetalhe={p("financeiro", "fluxoCaixa")}
      hoje={hojeBR(agora)}
    />
  );
}
