import type { Metadata } from "next";
import { metrosDoMaterialParaTela, metrosParaTela } from "@/lib/orcamentos/metros-linha";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { OrcamentoForm } from "@/components/forms/orcamento-form";
import { padroesOrcamento } from "@/lib/orcamentos/padroes-server";
import { podeVerCusto } from "@/lib/orcamentos/estoque-margem-server";
import { semCustoNosServicos } from "@/lib/orcamentos/estoque-margem";
import { responsaveisTecnicos } from "@/lib/rt/responsaveis-server";
import { regraIssOrcamento } from "@/lib/orcamentos/iss-orcamento-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { linhasParaOEditor } from "@/lib/ia/orcamento/itens-server";
import { emailConfigAtiva } from "@/lib/email";

export const metadata: Metadata = { title: "Editar orçamento" };

export default async function EditarOrcamentoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ documentos?: string }>;
}) {
  const { id } = await params;
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  // COM-1: "Ver só os próprios" — o registro de outro vendedor não existe para esta pessoa
  if (!(await noEscopo(session.user, "orcamento", id))) notFound();
  // auditoria 05/12, O4: sem "Orçamentos › Editar" volta para o detalhe, como /orcamentos/novo volta para a lista
  if (!pode(session.user.permissoes, "orcamentos", "editar", session.user.role)) redirect(`/orcamentos/${id}`);
  const empresaId = session.user.empresaId;

  const orcamento = await prisma.orcamento.findFirst({
    where: { id, empresaId },
    include: {
      servicos: { orderBy: { ordem: "asc" }, include: { materiais: { orderBy: { ordem: "asc" } } } },
      produtos: { orderBy: { ordem: "asc" } },
      ordensServico: {
        include: {
          ordemServico: { select: { id: true, numero: true, descricao: true, status: true } },
        },
      },
    },
  });
  if (!orcamento) notFound();

  if (orcamento.status !== "RASCUNHO") {
    redirect(`/orcamentos/${id}`);
  }

  const [clientes, servicos, produtos, tecnicos, termoTemplates, regraIss] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, nomeFantasia: true },
      orderBy: { nome: "asc" },
    }),
    prisma.servico.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, valorPadrao: true, tabelaExclusivaId: true, _count: { select: { materiais: true } } },
      orderBy: { nome: "asc" },
    }),
    prisma.produto.findMany({
      where: { empresaId, ativo: true },
      // A unidade de uso vai junto: os materiais do orçamento digitam e mostram nela (lib/estoque/unidade-uso)
      select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, unidadeUso: true, fatorUso: true, valorPadrao: true, uso: true, codigoOrigem: true, tabelaExclusivaId: true },
      orderBy: { nome: "asc" },
    }),
    // A lista da empresa (o principal na frente), com o RT já escolhido neste orçamento mesmo que tenha saído dela
    responsaveisTecnicos(empresaId, orcamento.responsavelTecnicoId),
    prisma.termoReferenciaTemplate.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, conteudo: true },
      orderBy: { nome: "asc" },
    }),
    regraIssOrcamento(empresaId),
  ]);
  // Só para os textos de ajuda (ex.: validade padrão); os valores do orçamento são os gravados
  const padroes = await padroesOrcamento(empresaId);
  // "Levar ao orçamento" (Elaborar com a IA): as linhas sugeridas da lista dos documentos entram no fim das tabelas
  const itensDosDocumentos = (await searchParams)?.documentos === "1" && empresaTemModulo(await modulosDesligados(empresaId), MODULO_IA)
    ? await linhasParaOEditor(empresaId, id) : [];

  // "Orçamentos › Ver custo e margem": sem ela, o custo dos materiais NÃO vai ao navegador (o salvar recalcula no servidor)
  const verCusto = podeVerCusto(session.user);
  const cortarCusto = <S extends { materiais?: { custoUnit?: unknown }[] | null }>(servicos: S[]): S[] => (verCusto ? servicos : semCustoNosServicos(servicos));
  const inicial = {
    id: orcamento.id,
    // "Orçamento E2": a regra de cobrança dos materiais com que o orçamento nasceu
    cobrancaMateriais: orcamento.cobrancaMateriais,
    nome: orcamento.nome,
    codigo: orcamento.codigo,
    clienteId: orcamento.clienteId,
    tipo: orcamento.tipo,
    descricao: orcamento.descricao,
    observacao: orcamento.observacao,
    validadeEm: orcamento.validadeEm,
    prazoExecucao: orcamento.prazoExecucao,
    formaPagamento: orcamento.formaPagamento,
    parcelas: orcamento.parcelas,
    garantiaServico: orcamento.garantiaServico,
    garantiaPecas: orcamento.garantiaPecas,
    naoIncluso: orcamento.naoIncluso,
    normas: orcamento.normas,
    unidadeId: orcamento.unidadeId,
    contatoClienteId: orcamento.contatoClienteId,
    descontoServicos: Number(orcamento.descontoServicos),
    tipoDescontoServicos: orcamento.tipoDescontoServicos,
    descontoProdutos: Number(orcamento.descontoProdutos),
    tipoDescontoProdutos: orcamento.tipoDescontoProdutos,
    issAliquota: Number(orcamento.issAliquota),
    proposta: {
      valorMensal: orcamento.valorMensal ? Number(orcamento.valorMensal) : null,
      frequenciaContrato: orcamento.frequenciaContrato,
      diaExecucao: orcamento.diaExecucao,
      dataInicioContrato: orcamento.dataInicioContrato,
      vigenciaMeses: orcamento.vigenciaMeses,
      condicaoPagamento: orcamento.condicaoPagamento,
      diaFaturamento: orcamento.diaFaturamento,
      diaVencimentoContrato: orcamento.diaVencimentoContrato,
      perfilFaturamento: orcamento.perfilFaturamento,
      exigePcAntesNf: orcamento.exigePcAntesNf,
      responsavelTecnicoId: orcamento.responsavelTecnicoId,
      artNumero: orcamento.artNumero,
      artId: orcamento.artId,
      termoReferencia: orcamento.termoReferencia,
      visitasPorPeriodo: orcamento.visitasPorPeriodo,
      equipamentosCobertos: orcamento.equipamentosCobertos,
      prazoEmergencial: orcamento.prazoEmergencial,
      prazoNormal: orcamento.prazoNormal,
      horarioAtendimento: orcamento.horarioAtendimento,
    },
    servicos: cortarCusto(orcamento.servicos.map((s) => ({
      id: s.id,
      catalogoId: s.servicoId,
      descricao: s.descricao,
      quantidade: Number(s.quantidade),
      // E3.3: com materiais, o unitário editável é o BASE (antes do ajuste); o total gravado é o que vale
      valorUnitario: s.materiais.length && s.valorBase != null ? Number(s.valorBase) / (Number(s.quantidade) || 1) : Number(s.valorUnitario),
      valorTotal: Number(s.valorTotal),
      observacao: s.observacao,
      valorManual: s.valorManual,
      // Parte 3: os metros da linha
      ...metrosParaTela(s),
      materiais: s.materiais.map((m) => ({
        id: m.id, produtoId: m.produtoId, descricao: m.descricao, unidade: m.unidade, comportamento: m.comportamento,
        quantidade: Number(m.quantidade), quantidadePadrao: Number(m.quantidadePadrao), valorVendaUnit: Number(m.valorVendaUnit),
        custoUnit: m.custoUnit == null ? null : Number(m.custoUnit), origem: m.origem, kitNome: m.kitNome,
        ...metrosDoMaterialParaTela(m),
      })),
    }))),
    // Peças derivadas dos materiais (materialId) não são editadas aqui: a tela as recompõe das linhas de serviço
    produtos: orcamento.produtos.filter((p) => !p.materialId).map((p) => ({
      id: p.id,
      catalogoId: p.produtoId,
      descricao: p.descricao,
      quantidade: Number(p.quantidade),
      valorUnitario: Number(p.valorUnitario),
      valorTotal: Number(p.valorTotal),
      observacao: p.observacao,
    })),
    ordensServicoIds: orcamento.ordensServico.map((o) => o.ordemServicoId),
    osPreCarregadas: orcamento.ordensServico.map((o) => ({
      id: o.ordemServico.id,
      numero: o.ordemServico.numero,
      descricao: o.ordemServico.descricao,
      status: o.ordemServico.status,
    })),
  };

  return (
    <ProtegerSaida><OrcamentoForm
      mode="editar"
      clientes={clientes}
      catalogoServicos={servicos.map(({ _count, ...s }) => ({ ...s, valorPadrao: s.valorPadrao ? Number(s.valorPadrao) : null, temMateriais: _count.materiais > 0 }))}
      catalogoProdutos={produtos.map((p) => ({ ...p, valorPadrao: p.valorPadrao ? Number(p.valorPadrao) : null, fatorUso: p.fatorUso == null ? null : Number(p.fatorUso) }))}
      tecnicos={tecnicos}
      termoTemplates={termoTemplates}
      inicial={inicial}
      issAliquota={regraIss.aliquotaEmpresa}
      regraIss={regraIss}
      iaDisponivel={!!process.env.ANTHROPIC_API_KEY}
      itensDosDocumentos={itensDosDocumentos}
      padroes={padroes}
      emailAtivo={await emailConfigAtiva(empresaId)}
    /></ProtegerSaida>
  );
}
