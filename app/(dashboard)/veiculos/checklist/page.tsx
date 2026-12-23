import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { destinoSemPermissao, pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/page-header";
import { ChecklistTela } from "@/components/veiculos/checklist-tela";

export const metadata: Metadata = { title: "Checklist de veículo" };

const AJUDA = "Preencha o checklist do veículo. Em Preenchidos ficam os já enviados, e em Diário, o checklist obrigatório do app por dia.";

export default async function ChecklistVeiculoPage({ searchParams }: { searchParams: Promise<{ veiculoId?: string; aba?: string }> }) {
  const { veiculoId = "", aba = "" } = await searchParams;
  // Módulo da empresa (entitlement): desligado, a rota redireciona — acima do RBAC do usuário
  const session = await exigirModuloNaPagina("veiculos");
  const u = session.user;
  const empresaId = u.empresaId;
  // O portão do middleware deixa esta tela para a página (moduloDaRota): entra quem preenche OU quem vê a frota
  const podeVer = pode(u.permissoes, "veiculos", "visualizar", u.role);
  if (!podeVer && !pode(u.permissoes, "veiculos", "checklist", u.role)) redirect(destinoSemPermissao("/veiculos/checklist"));

  const [veiculos, templates, colaboradores] = await Promise.all([
    prisma.veiculo.findMany({ where: { empresaId, status: { not: "INATIVO" } }, select: { id: true, placa: true, modelo: true }, orderBy: { placa: "asc" } }),
    prisma.checklistTemplate.findMany({ where: { empresaId, ativo: true }, include: { itens: { where: { ativo: true }, orderBy: { ordem: "asc" } } }, orderBy: { nome: "asc" } }),
    prisma.tecnico.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);

  return (
    <div >
      <PageHeader title="Checklist de veículo" dica={AJUDA} backHref={podeVer ? "/veiculos" : "/"} />
      <ChecklistTela veiculos={veiculos} templates={templates} colaboradores={colaboradores} veiculoInicial={veiculoId} colaboradorInicial={u.tecnicoId ?? undefined} abaInicial={aba} />
    </div>
  );
}
