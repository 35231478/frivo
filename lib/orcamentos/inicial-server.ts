import { prisma } from "@/lib/prisma";
import { metrosDoMaterialParaTela, metrosParaTela } from "@/lib/orcamentos/metros-linha";
import { parcelasDoFormulario } from "@/lib/orcamentos/venda";
import { vendaInicial } from "@/lib/orcamentos/venda-server";
import { round2 } from "@/lib/orcamentos/calculo";
import { semCustoNosServicos } from "@/lib/orcamentos/estoque-margem";

const somaDespesas = (l: { valorTotal: unknown; frete: boolean }[], frete: boolean) => round2(l.filter((d) => d.frete === frete).reduce((s, d) => s + Number(d.valorTotal), 0));

/**
 * O orçamento gravado no formato com que o construtor (components/forms/orcamento-form.tsx) abre: UMA fonte para o
 * Editar (/orcamentos/[id]/editar) e para o Clonar (/orcamentos/novo?copiarDe=…, lib/orcamentos/copia.ts).
 * Sempre da empresa da sessão; `verCusto` falso corta o custo dos materiais (não vai ao navegador).
 */
export async function orcamentoParaOFormulario(empresaId: string, id: string, { verCusto }: { verCusto: boolean }) {
  const orcamento = await prisma.orcamento.findFirst({
    where: { id, empresaId },
    include: {
      servicos: { orderBy: { ordem: "asc" }, include: { materiais: { orderBy: { ordem: "asc" } } } },
      produtos: { orderBy: { ordem: "asc" } },
      despesas: { select: { valorTotal: true, frete: true } },
      ordensServico: {
        include: {
          ordemServico: { select: { id: true, numero: true, descricao: true, status: true } },
        },
      },
    },
  });
  if (!orcamento) return null;

  const cortarCusto = <S extends { materiais?: { custoUnit?: unknown }[] | null }>(servicos: S[]): S[] => (verCusto ? servicos : semCustoNosServicos(servicos));
  const inicial = {
    id: orcamento.id,
    versao: orcamento.atualizadoEm.toISOString(),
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
    parcelas: parcelasDoFormulario(orcamento),
    // O frete é editado no formulário; as outras despesas ficam no orçamento e só entram na soma do total
    frete: somaDespesas(orcamento.despesas, true),
    outrasDespesas: somaDespesas(orcamento.despesas, false),
    ...vendaInicial(orcamento),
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
    descontosPavimento: orcamento.descontosPavimento,
    issAliquota: Number(orcamento.issAliquota),
    proposta: {
      valorMensal: orcamento.valorMensal ? Number(orcamento.valorMensal) : null,
      frequenciaContrato: orcamento.frequenciaContrato,
      intervaloContrato: orcamento.intervaloContrato,
      intervaloVisitas: orcamento.intervaloVisitas,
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
      pavimento: s.pavimento, ambiente: s.ambiente, ordem: s.ordem, equipamentoIds: s.equipamentoIds,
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
      pavimento: p.pavimento, ambiente: p.ambiente, ordem: p.ordem, equipamentoIds: p.equipamentoIds,
    })),
    ordensServicoIds: orcamento.ordensServico.map((o) => o.ordemServicoId),
    osPreCarregadas: orcamento.ordensServico.map((o) => ({
      id: o.ordemServico.id,
      numero: o.ordemServico.numero,
      descricao: o.ordemServico.descricao,
      status: o.ordemServico.status,
    })),
  };
  return { inicial, status: orcamento.status, responsavelTecnicoId: orcamento.responsavelTecnicoId, vendedorId: orcamento.vendedorId };
}

export type OrcamentoNoFormulario = NonNullable<Awaited<ReturnType<typeof orcamentoParaOFormulario>>>["inicial"];
