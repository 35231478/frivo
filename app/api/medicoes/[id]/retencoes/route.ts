import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { valorACobrarDaMedicao } from "@/lib/financeiro-server";
import { baseRetencoes, bloqueioRetencoesPorNota, calcularRetencoes, camposDaMedicao, motivoRetencaoInvalida, RETENCOES, textoAliquota, type Detalhamento, type Retencoes } from "@/lib/financeiro/retencoes";
import { retencoesHerdadas } from "@/lib/financeiro/retencoes-server";
import type { ColunasDoItem } from "@/lib/financeiro/retencao-por-servico";

/** Caçada FA-3 */
const MSG_RETENCAO_COM_RECEBIMENTO = "A conta já tem recebimento: as retenções não mudam mais. Estorne o recebimento antes.";
import { formatarMoeda } from "@/lib/utils";
import { reajustarParcelas } from "@/lib/financeiro/parcelas-server";
import { redistribuirRateioDaConta } from "@/lib/financeiro/rateio-receber-server";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/erro-conta";

type Params = { params: Promise<{ id: string }> };
class ConflitoConta extends Error {}

const aliquota = z.number().finite().nullable().optional();
const schema = z.object(Object.fromEntries(RETENCOES.map((d) => [d.chave, aliquota])) as Record<(typeof RETENCOES)[number]["chave"], typeof aliquota>)
  // Cada serviço com a sua retenção (o cadastro dele), no lugar de uma alíquota para a fatura inteira
  .extend({ porServico: z.boolean().optional() });

const texto = (d: Detalhamento) => (d.linhas.length ? d.linhas.map((l) => `${l.rotulo} ${textoAliquota(l)}`).join(", ") : "nenhuma");

/**
 * Retenções na fonte da medição (quem marca é o usuário). Grava as alíquotas e o total retido, e a
 * conta a receber da medição passa a cobrar valor da nota − retenções. Não muda com boleto emitido
 * (o boleto já saiu com o valor antigo), conta recebida, medição paga/cancelada, nem quando a medição
 * tem várias contas (contratos da fatura única — o desconto não teria em qual conta cair).
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const novas: Retencoes = Object.fromEntries(RETENCOES.map((d) => [d.chave, parsed.data[d.chave] ?? null]));

  const medicao = await prisma.medicao.findFirst({
    where: { id, empresaId },
    include: {
      contasReceber: { where: { status: { not: "CANCELADO" }, excluidaEm: null }, select: { id: true, numero: true, status: true, valor: true, valorRecebido: true, boletoStatus: true } },
      itens: { orderBy: { ordem: "asc" }, select: { id: true, tipo: true, valorTotal: true, servicoId: true, ordemServicoId: true, orcamentoId: true } },
      notasFiscais: { select: { status: true } },
    },
  });
  if (!medicao) return NextResponse.json({ erro: "Medição não encontrada. Atualize a página." }, { status: 404 });
  if (medicao.status === "PAGO" || medicao.status === "CANCELADA") {
    return NextResponse.json({ erro: medicao.status === "PAGO" ? "Medição paga: as retenções não mudam mais." : "Medição cancelada." }, { status: 409 });
  }
  const porNota = bloqueioRetencoesPorNota(medicao.notasFiscais);
  if (porNota) return NextResponse.json({ erro: porNota }, { status: 409 });
  // Base = o valor da nota (os serviços); a conta continua sendo o líquido − retenções
  const base = baseRetencoes(medicao);
  const cada = parsed.data.porServico
    ? await retencoesHerdadas(empresaId, {
        valorTotal: Number(medicao.valorTotal), valorLiquido: Number(medicao.valorLiquido), linhas: medicao.itens.map((i) => ({ ...i, valorTotal: Number(i.valorTotal) })),
      }, { clienteId: medicao.clienteId, contratoId: medicao.contratoId })
    : null;
  const invalida = cada ? null : motivoRetencaoInvalida(base, novas);
  if (invalida) return NextResponse.json({ erro: invalida }, { status: 400 });

  const contas = medicao.contasReceber;
  if (contas.some((c) => c.status === "RECEBIDO")) return NextResponse.json({ erro: "Conta já recebida: as retenções não mudam mais." }, { status: 409 });
  if (contas.some((c) => c.status === "PERDA")) return NextResponse.json({ erro: "Conta em perda: as retenções não mudam mais." }, { status: 409 });
  if (contas.some((c) => c.status === "RENEGOCIADO")) return NextResponse.json({ erro: "Conta renegociada: as retenções não mudam mais." }, { status: 409 });
  if (contas.some((c) => c.boletoStatus === "EMITIDO")) return NextResponse.json({ erro: "Boleto emitido: cancele o boleto antes de mudar as retenções." }, { status: 409 });
  // Caçada FA-3: com recebimento parcial, o valor da conta não muda (a mesma trava do Contas a receber). Antes, R$ 900
  // recebidos de R$ 1.000 e IR de 15% deixavam a conta em R$ 850, com saldo negativo e ainda "A receber"
  if (contas.some((c) => Number(c.valorRecebido ?? 0) > 0)) return NextResponse.json({ erro: MSG_RETENCAO_COM_RECEBIMENTO }, { status: 409 });
  if (contas.length > 1) return NextResponse.json({ erro: "Esta medição tem várias contas (contratos): retenção não disponível aqui." }, { status: 409 });

  const detalhe = cada?.detalhe ?? calcularRetencoes(base, novas);
  const campos = cada?.campos ?? camposDaMedicao(novas);
  const colunas: { id: string; data: ColunasDoItem }[] = cada?.mista ? medicao.itens.map((i, k) => ({ id: i.id, data: cada.itens[k] })) : [];
  const conta = contas[0];
  const valorNovo = valorACobrarDaMedicao({ valorLiquido: medicao.valorLiquido, valorRetencoes: detalhe.total });

  try {
    await prisma.$transaction((tx) => comMesAberto(tx, empresaId, { receber: { OR: [{ medicaoId: id }, { lancamento: { medicaoId: id } }] } }, async () => {
      // Só grava se ninguém emitiu boleto/recebeu no meio (mesma regra de cima, agora atômica)
      if (conta?.status === "PARCELADO") {
        // Conta parcelada: o total novo se reparte nas parcelas (na mesma proporção), enquanto nenhuma
        // teve recebimento/boleto; senão recusa com o motivo
        const motivo = await reajustarParcelas(tx, { empresaId, lancamentoId: conta.id, novoTotal: valorNovo, usuarioId: session.user!.id, motivo: "Retenções" });
        if (motivo) throw new ConflitoConta(motivo);
        await tx.contaReceberEvento.create({
          data: {
            empresaId, contaReceberId: conta.id, tipo: "RETENCOES", usuarioId: session.user!.id,
            detalhe: `${texto(detalhe)} · valor ${formatarMoeda(Number(conta.valor))} → ${formatarMoeda(valorNovo)}`,
          },
        });
      } else if (conta) {
        const { count } = await tx.contaReceber.updateMany({
          where: { id: conta.id, status: { notIn: ["RECEBIDO", "CANCELADO", "PERDA", "RENEGOCIADO"] }, valorRecebido: 0, OR: [{ boletoStatus: null }, { boletoStatus: { not: "EMITIDO" } }] },
          data: { valor: valorNovo },
        });
        if (count !== 1) throw new ConflitoConta();
        // Rateio (PR 3): o valor novo leva o rateio da conta junto, na proporção
        const motivo = await redistribuirRateioDaConta(tx, { empresaId, contaId: conta.id, novoTotal: valorNovo });
        if (motivo) throw new ConflitoConta(motivo);
        await tx.contaReceberEvento.create({
          data: {
            empresaId, contaReceberId: conta.id, tipo: "RETENCOES", usuarioId: session.user!.id,
            detalhe: `${texto(detalhe)} · valor ${formatarMoeda(Number(conta.valor))} → ${formatarMoeda(valorNovo)}`,
          },
        });
      }
      await tx.medicao.update({ where: { id }, data: { ...campos, valorRetencoes: detalhe.total } });
      // sem-empresa: os itens vêm da medição lida com a empresa acima
      for (const c of colunas) await tx.medicaoItem.update({ where: { id: c.id }, data: c.data });
    }));
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    if (!(e instanceof ConflitoConta)) throw e;
    return NextResponse.json({ erro: e.message || "A conta foi alterada por outra ação (boleto ou recebimento). Atualize a tela." }, { status: 409 });
  }
  return NextResponse.json({ ok: true, ...detalhe, contaReceber: conta ? { id: conta.id, numero: conta.numero, valor: valorNovo } : null });
}
