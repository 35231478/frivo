/**
 * O histórico do orçamento por campo — servidor: tira o retrato antes e depois da gravação, na mesma transação, e
 * grava um evento com o que mudou. O total continua no evento dele ("Valor alterado").
 */
import type { Prisma } from "@prisma/client";
import { lerDescontosPorPavimento } from "@/lib/orcamentos/desconto-pavimento";
import { formatarData, formatarMoeda, LABELS_PERFIL_FATURAMENTO } from "@/lib/utils";
import { rotuloVisitas } from "@/lib/contratos/frequencia-visitas";
import { rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";
import { rotuloCondicaoPagamento, rotuloTipoDeVenda } from "@/lib/orcamentos/condicao-pagamento";
import { ROTULO_MODELO, modeloDoDocumento } from "@/lib/orcamentos/documento-opcoes";
import { NORMAS } from "@/lib/orcamentos/proposta";
import { lerPlano, planoNoTotal } from "@/lib/orcamentos/venda";
import { entradaDoPlano } from "@/lib/orcamentos/entrada";
import { rotuloDaNegociacao, valeOValorMensal } from "@/lib/orcamentos/valor-da-negociacao";
import { TIPO_CAMPOS, detalheDasMudancas, mudancasDoOrcamento, type ItemDoRetrato, type RetratoDoOrcamento } from "@/lib/orcamentos/historico-campos";
import { equipamentosDasLinhas, listaDeNomes } from "@/lib/orcamentos/equipamentos-do-item";
import { nomesDosEquipamentos } from "@/lib/orcamentos/equipamentos-do-item-server";
import { rotuloDoGrupo } from "@/lib/orcamentos/grupos";
import { totalDaConta } from "@/lib/arredondar";

type Tx = Prisma.TransactionClient;
/** A chave do campo no retrato; na tela ele leva o nome do documento ("Valor da cobrança, a cada 3 meses") */
const VALOR_DA_COBRANCA = "Valor da cobrança";

const n = (v: unknown) => Number(v ?? 0) || 0;
const qtd = (v: unknown) => n(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const dia = (d: Date | null | undefined) => (d ? formatarData(d) : null);
const numero = (v: unknown, unidade = "") => (v == null ? null : `${qtd(v)}${unidade}`);
const simNao = (v: boolean) => (v ? "Sim" : "Não");
const nomeDe = (p: { nome: string; nomeFantasia?: string | null } | null | undefined) => p?.nomeFantasia || p?.nome || null;
const desconto = (valor: unknown, tipo: string) => (n(valor) > 0 ? (tipo === "PERCENTUAL" ? `${qtd(valor)}%` : formatarMoeda(n(valor))) : null);

const INCLUIR = {
  cliente: { select: { nome: true, nomeFantasia: true } },
  unidade: { select: { nome: true } },
  contatoCliente: { select: { nome: true } },
  responsavelTecnico: { select: { nome: true } },
  categoria: { select: { nome: true } },
  centroCusto: { select: { nome: true } },
  contaBancaria: { select: { nome: true } },
  natureza: { select: { nome: true } },
  ordensServico: { select: { ordemServico: { select: { numero: true } } } },
  servicos: { orderBy: { ordem: "asc" }, select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, observacao: true, pavimento: true, ambiente: true, equipamentoIds: true, materiais: { orderBy: { ordem: "asc" }, select: { descricao: true, quantidade: true, unidade: true } } } },
  // A peça que nasce do serviço já aparece nos materiais dele
  produtos: { where: { materialId: null }, orderBy: { ordem: "asc" }, select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, observacao: true, pavimento: true, ambiente: true, equipamentoIds: true } },
  despesas: { orderBy: { ordem: "asc" }, select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, observacao: true } },
} satisfies Prisma.OrcamentoInclude;

type LinhaGravada = { descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; observacao: string | null; pavimento?: string | null; ambiente?: string | null; equipamentoIds?: string[] };
function item(grupo: ItemDoRetrato["grupo"], l: LinhaGravada, equipamentos: ReadonlyMap<string, string>, materiais: string | null = null): ItemDoRetrato {
  const conta = Math.round(totalDaConta(n(l.quantidade), n(l.valorUnitario)) * 100), total = Math.round(n(l.valorTotal) * 100);
  // O total digitado à mão não é a conta da linha: aparece junto
  const valor = `${qtd(l.quantidade)} × ${formatarMoeda(n(l.valorUnitario))}${Math.abs(conta - total) > 1 ? ` (total ${formatarMoeda(n(l.valorTotal))})` : ""}`;
  return { grupo, descricao: l.descricao, valor, observacao: l.observacao, materiais, pavimento: rotuloDoGrupo(l) || null, equipamentos: listaDeNomes((l.equipamentoIds ?? []).flatMap((id) => equipamentos.get(id) ?? []), Infinity) || null };
}

/** Tudo o que a pessoa edita no orçamento, com o nome do campo na tela. Sem custo */
export async function retratoDoOrcamento(tx: Tx, id: string): Promise<RetratoDoOrcamento> {
  const o = await tx.orcamento.findUniqueOrThrow({ where: { id }, include: INCLUIR });
  const equipamentos = o.equipamentosCobertos.length
    ? (await tx.equipamento.findMany({ where: { empresaId: o.empresaId, id: { in: o.equipamentosCobertos } }, orderBy: { nome: "asc" }, select: { nome: true } })).map((e) => e.nome) : [];
  const daLinha = await nomesDosEquipamentos(tx, o.empresaId, equipamentosDasLinhas([...o.servicos, ...o.produtos]));
  const contrato = o.tipo === "PROPOSTA_CONTRATO";
  // A entrada refeita no total de agora, como o link e o PDF a mostram: o plano gravado pode ser o do total anterior
  const gravado = lerPlano(o.parcelasPlano), plano = gravado && entradaDoPlano(gravado) ? planoNoTotal(gravado, n(o.totalGeral)) : gravado;
  return {
    ...(valeOValorMensal(o) && { nomes: { [VALOR_DA_COBRANCA]: rotuloDaNegociacao(o) } }),
    campos: [
      ["Número", o.codigo],
      ["Nome", o.nome],
      ["Cliente", nomeDe(o.cliente)],
      ["Local", nomeDe(o.unidade)],
      ["Contato", nomeDe(o.contatoCliente)],
      // Orçamento antigo, com a data vazia: na tela vale a de criação
      ["Data", dia(o.dataOrcamento) ?? formatarData(o.criadoEm)],
      ["Data da venda", dia(o.dataVenda)],
      ["Validade", dia(o.validadeEm)],
      ["Tipo de venda", rotuloTipoDeVenda(o.tipo, !!o.dataVenda)],
      ["Descrição", o.descricao],
      ["Observações internas", o.observacao],
      ["Prazo de execução", o.prazoExecucao],
      ["Forma de pagamento", o.formaPagamento],
      ["Condição de pagamento", contrato ? o.condicaoPagamento : rotuloCondicaoPagamento(o.tipo, o.parcelas, plano)],
      ["Vencimentos", plano?.map((p) => `${formatarData(new Date(`${p.vencimento}T00:00:00.000Z`))} ${formatarMoeda(p.valor)}`).join("; ")],
      ["Observações de pagamento", o.observacaoPagamento],
      ["Observações da nota fiscal", o.observacaoNota],
      ["Natureza de operação", nomeDe(o.natureza)],
      ["Categoria financeira", nomeDe(o.categoria)],
      ["Centro de custo", nomeDe(o.centroCusto)],
      ["Conta de recebimento", nomeDe(o.contaBancaria)],
      ["Garantia dos serviços", o.garantiaServico],
      ["Garantia das peças", o.garantiaPecas],
      ["Não incluso", o.naoIncluso?.split("\n").map((l) => l.trim()).filter(Boolean).join("; ")],
      ["Normas atendidas", NORMAS.filter((x) => o.normas.includes(x.codigo)).map((x) => x.titulo).join(", ")],
      ["Responsável técnico", nomeDe(o.responsavelTecnico)],
      ["ART", o.artNumero],
      ["Desconto nos serviços", desconto(o.descontoServicos, o.tipoDescontoServicos)],
      ["Desconto nos produtos", desconto(o.descontoProdutos, o.tipoDescontoProdutos)],
      ["Desconto por pavimento", lerDescontosPorPavimento(o.descontosPavimento)?.pavimentos.map((p) => `${p.pavimento}: ${desconto(p.valor, p.tipo)}`).join("; ") ?? null],
      ["ISS", n(o.issAliquota) > 0 ? `${qtd(o.issAliquota)}%` : null],
      ["Ordens de serviço", o.ordensServico.map((v) => v.ordemServico.numero).sort().join(", ")],
      ["Modelo", ROTULO_MODELO[modeloDoDocumento(o)]],
      ...(contrato ? ([
        [VALOR_DA_COBRANCA, o.valorMensal == null ? null : formatarMoeda(n(o.valorMensal))],
        ["Repetir venda a cada", o.frequenciaContrato ? rotuloPeriodicidade({ periodicidade: o.frequenciaContrato, intervaloMeses: o.intervaloContrato }) : null],
        ["Repetir visitas a cada", rotuloVisitas(o)],
        ["Data de início", dia(o.dataInicioContrato)],
        ["Data de término", dia(o.dataFimContrato)],
        ["Vigência", numero(o.vigenciaMeses, " meses")],
        ["Dia de execução", numero(o.diaExecucao)],
        ["Dia da geração das vendas", numero(o.diaFaturamento)],
        ["Dia do vencimento", numero(o.diaVencimentoContrato)],
        ["Perfil de faturamento", o.perfilFaturamento ? LABELS_PERFIL_FATURAMENTO[o.perfilFaturamento] ?? null : null],
        ["Pedido de compra antes da nota", simNao(o.exigePcAntesNf)],
        ["Termo de referência", o.termoReferencia],
        ["Visitas por período", numero(o.visitasPorPeriodo)],
        ["Equipamentos cobertos", equipamentos.join(", ")],
        ["Atendimento emergencial", numero(o.prazoEmergencial, " h")],
        ["Atendimento normal", numero(o.prazoNormal, " h")],
        ["Horário de atendimento", o.horarioAtendimento],
      ] as RetratoDoOrcamento["campos"]) : []),
    ],
    itens: [
      ...o.produtos.map((p) => item("Produto", p, daLinha)),
      ...o.servicos.map((s) => item("Serviço", s, daLinha, s.materiais.map((m) => `${m.descricao} ${qtd(m.quantidade)} ${m.unidade}`).join("; ") || null)),
      ...o.despesas.map((d) => item("Despesa", d, daLinha)),
    ],
  };
}

/** Compara com o retrato de antes e grava o evento. Nada mudou = nada gravado (devolve false) */
export async function registrarCampos(tx: Tx, p: { empresaId: string; orcamentoId: string; usuarioId?: string | null; antes: RetratoDoOrcamento }): Promise<boolean> {
  const detalhe = detalheDasMudancas(mudancasDoOrcamento(p.antes, await retratoDoOrcamento(tx, p.orcamentoId)));
  if (!detalhe) return false;
  // Direto na tabela: registrarEvento corta o detalhe em 500 caracteres, e aqui cada linha é um campo
  await tx.orcamentoEvento.create({ data: { empresaId: p.empresaId, orcamentoId: p.orcamentoId, tipo: TIPO_CAMPOS, usuarioId: p.usuarioId ?? null, detalhe } });
  return true;
}
