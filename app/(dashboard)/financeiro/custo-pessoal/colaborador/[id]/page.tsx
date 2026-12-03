import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { LABELS_FUNCAO } from "@/lib/colaborador-listagem";
import { PageHeader } from "@/components/ui/page-header";
import { FolhaColaborador } from "@/components/folha/folha-colaborador";
import { LancamentosDoMes } from "@/components/folha/lancamentos-do-mes";
import { FormSection } from "@/components/ui/form-field";
import { folhaAtual } from "@/lib/folha/server";
import { valorHoraExtraSugerido } from "@/lib/folha/lancamentos";
import { competenciaAtual } from "@/lib/folha/lancamentos-server";

export const metadata: Metadata = { title: "Dados financeiros do colaborador" };

const AJUDA = "Remuneração, adicionais, horas extras, benefícios e descontos deste colaborador. Os encargos saem do modelo escolhido (os percentuais ficam em Encargos) e alimentam o custo-hora usado na margem da OS. Alterar aqui não muda mês já fechado.";

/**
 * Dados financeiros / Folha de um colaborador, pelo Financeiro — para quem tem "Custo de pessoal"
 * mas não acessa Equipes → Colaboradores. Mesmo cadastro e mesma API da aba do colaborador.
 */
export default async function FolhaDoColaboradorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await exigirModuloNaPagina("folha");
  const user = session!.user!;
  if (!pode(user.permissoes, "financeiro", "folha", user.role)) redirect("/sem-permissao");

  const c = await prisma.tecnico.findFirst({
    where: { id, empresaId: user.empresaId },
    select: { id: true, nome: true, tipo: true, ativo: true, cargo: { select: { nome: true } } },
  });
  if (!c) notFound();
  const podeCadastro = pode(user.permissoes, "equipes", "visualizar", user.role);
  // Os lançamentos do mês (o mesmo componente da gaveta da lista); a sugestão da hora extra vem do custo do mês
  const linha = c.ativo ? (await folhaAtual(user.empresaId, competenciaAtual())).linhas.find((l) => l.id === c.id) : undefined;

  return (
    <div className="max-w-5xl mx-auto">
      <PageHeader
        title={c.nome}
        description={`${c.cargo?.nome ?? LABELS_FUNCAO[c.tipo] ?? c.tipo} · dados financeiros / folha${c.ativo ? "" : " · inativo"}`}
        dica={AJUDA}
        backHref="/financeiro/custo-pessoal"
        actions={podeCadastro ? <Link href={`/colaboradores/${c.id}/editar`} className="btn-secondary text-sm">Cadastro completo</Link> : undefined}
      />
      <div className="bg-white rounded-2xl shadow-card border border-surface-border p-5 sm:p-6 lg:p-8">
        <FolhaColaborador colaboradorId={c.id} />
      </div>
      <div className="mt-6 bg-white rounded-2xl shadow-card border border-surface-border p-5 sm:p-6 lg:p-8" data-secao-lancamentos>
        <FormSection title="Lançamentos do mês" dica="Hora extra, bônus e desconto deste mês. Entram no custo do mês na lista do Custo de pessoal e na foto do Fechar mês; o resumo acima é só o cadastro.">
          <LancamentosDoMes colaboradorId={c.id} nome={c.nome} valorHoraExtra={linha ? valorHoraExtraSugerido(linha.custo) : 0} />
        </FormSection>
      </div>
    </div>
  );
}
