import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { ContratoForm } from "@/components/forms/contrato-form";
import { rotuloDaJornada } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { VendedorTravado } from "@/components/comissoes/vendedor-travado";
import { hrefNovoPlanoDoContrato, PlanosManutencaoDoContrato } from "@/components/pmoc/pmoc-do-contrato";
import { temModulo } from "@/lib/modulos/servidor";

export const metadata: Metadata = { title: "Editar contrato" };

/**
 * Quem só tem "Contratos › visualizar" abre a ficha em somente leitura: lê as cinco abas e não
 * encontra Salvar nem o menu de status — o PUT e o PATCH exigem "Contratos › editar" e recusariam.
 * Antes, a tela oferecia tudo a todo mundo e a pessoa só descobria no 403, com o preenchimento perdido.
 */
export default async function EditarContratoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const podeEditar = pode(session!.user!.permissoes, "contratos", "editar", session!.user!.role);
  const podeVer = podeEditar || pode(session!.user!.permissoes, "contratos", "visualizar", session!.user!.role);
  if (!podeVer) redirect("/sem-permissao");
  const empresaId = session!.user!.empresaId;

  const contrato = await prisma.contrato.findFirst({
    where: { id, empresaId },
    include: {
      responsavelTecnico: { select: { id: true, nome: true, crea: true } },
      unidades: { include: { unidade: true } },
      // Anotações 01/12 (D): a ART do contrato é o item de ART aberto que aponta para ele
      artItens: { where: { encerradoEm: null }, select: { artId: true }, take: 1 },
      anexos: { select: { id: true, nome: true, tipo: true, tamanho: true, categoria: true, criadoEm: true }, orderBy: { criadoEm: "desc" } },
      reajustes: { orderBy: { data: "desc" }, include: { usuario: { select: { nome: true } } } },
      historicoStatus: { include: { usuario: { select: { id: true, nome: true } } }, orderBy: { createdAt: "desc" } },
      recorrenciasLocais: true,
      prazosAtendimento: { select: { prioridade: true, comparecerHoras: true, resolverHoras: true, soHorarioComercial: true } },
      vendedor: { select: { id: true, nome: true } },
    },
  });
  if (!contrato) notFound();
  const horarioComercial = rotuloDaJornada(await jornadaDaEmpresa(prisma, empresaId));
  // COM-1.2: o vendedor do contrato, travado; "Trocar" só com Orçamentos › "Trocar vendedor" (a mesma permissão da venda)
  const podeTrocarVendedor = pode(session!.user!.permissoes, "orcamentos", "trocarVendedor", session!.user!.role);
  const pessoas = podeTrocarVendedor ? await prisma.usuario.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : [];
  const { vendedor, ...dados } = contrato;
  const vendedorNoCabecalho = (vendedor || podeTrocarVendedor) ? (
    <VendedorTravado url={`/api/contratos/${contrato.id}/vendedor`} vendedor={vendedor} podeTrocar={podeTrocarVendedor} opcoes={pessoas} dica="Fica no histórico do contrato." />
  ) : null;

  // A OS periódica vem do plano de manutenção (anotação do dono, 30/11): a aba "Planos de manutenção" mostra o(s) plano(s)
  // ligado(s) a este contrato e o atalho para criar um — para quem vê PMOC, com o módulo ligado
  const vePmoc = pode(session!.user!.permissoes, "pmoc", "visualizar", session!.user!.role) && (await temModulo(empresaId, "pmoc"));
  const planos = vePmoc ? await prisma.pmoc.findMany({
    where: { empresaId, contratoId: contrato.id, ativo: true }, orderBy: { dataInicio: "desc" },
    select: { id: true, nome: true, status: true, dataInicio: true, dataExpiracao: true },
  }) : [];
  const podeCriarPlano = vePmoc && pode(session!.user!.permissoes, "pmoc", "criar", session!.user!.role);
  // A recorrência de OS antiga (só leitura): ela não gera mais OS; o aviso pede o plano
  const recorrenciaAntiga = contrato.recorrencia || contrato.recorrenciasLocais.some((r) => r.ativa);
  const planosManutencao = vePmoc ? (
    <PlanosManutencaoDoContrato
      planos={planos} recorrenciaAntiga={recorrenciaAntiga}
      novoHref={podeCriarPlano ? hrefNovoPlanoDoContrato({ id: contrato.id, clienteId: contrato.clienteId, unidadeIds: contrato.unidades.map((u) => u.unidadeId) }) : null}
    />
  ) : null;

  return <ProtegerSaida><ContratoForm initialData={dados} somenteLeitura={!podeEditar} horarioComercial={horarioComercial} vendedor={vendedorNoCabecalho} planosManutencao={planosManutencao} /></ProtegerSaida>;
}
