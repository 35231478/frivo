import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { itensFaturaveisDaOs, osJaFaturada, travarParaFaturar } from "@/lib/faturamento-os";
import { partesBR } from "@/lib/fuso";
import { proximoNumero } from "@/lib/numeracao-server";
import { respostaPortaoPrestacao } from "@/lib/estoque/devolucao-server";
import { respostaPortaoConferencia } from "@/lib/materiais/conferencia-server";
import { faturaDaOs } from "@/lib/faturamento/fatura";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { travaFaturarCampo } from "@/lib/os/material-campo-cobranca";
import { MSG_OS_GARANTIA_NAO_COBRA } from "@/lib/garantia/regras";

type Params = { params: Promise<{ id: string }> };

/**
 * Fatura a OS: gera a medição de ADICIONAL com os itens EXECUTADOS do orçamento da OS
 * + os serviços adicionais marcados "Cobrar" (com o preço definido pelo escritório).
 * A mensalidade do contrato NUNCA sai daqui (é do faturamento mensal do contrato).
 * Regras (F1/C7): só OS CONCLUÍDA; a trava osJaFaturada enxerga TODOS os caminhos;
 * medição cancelada libera o refaturamento (F4). Idempotente: a OS fica TRANCADA na transação que
 * confere a trava e cria a medição — dois cliques ao mesmo tempo devolvem a mesma medição.
 */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = session.user!.empresaId;

  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId },
    select: { id: true, numero: true, status: true, clienteId: true, emGarantia: true },
  });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  // Lote 8: a OS de garantia não gera cobrança, nem a de contrato (lib/garantia/regras)
  if (os.emGarantia) return NextResponse.json({ erro: MSG_OS_GARANTIA_NAO_COBRA }, { status: 409 });
  if (os.status !== "CONCLUIDA") {
    return NextResponse.json({ erro: "Só uma OS CONCLUÍDA pode ser faturada. Conclua a OS antes de gerar a medição." }, { status: 400 });
  }

  const existente = await osJaFaturada(id);
  if (existente) {
    return NextResponse.json({ id: existente.id, jaExistia: true });
  }
  // E4.3 — Portões 2/3: material 100% prestado contas (consumo informado e sobra devolvida) quando a empresa exige
  const portao = await respostaPortaoPrestacao(empresaId, id, "gerar a medição");
  if (portao) return portao;
  // Ficha da OS, parte 5: com "Faturar espera a conferência", a OS a conferir não fatura (lib/os/conferencia)
  const aConferir = await respostaPortaoConferencia(empresaId, session.user!, id);
  if (aConferir) return aConferir;

  const { itens, adicionais } = await itensFaturaveisDaOs(id);
  if (itens.length === 0 && adicionais.length === 0) {
    return NextResponse.json({
      erro: "Nada a faturar: a OS não tem itens executados nem serviços adicionais marcados \"Cobrar\" com preço.",
    }, { status: 400 });
  }

  // Material de campo que a medição cobraria sem ninguém ter conferido: a mesma espera do "Faturar" e do "A faturar"
  const campo = travaFaturarCampo(itens.filter((i) => i.conferirCampo).length);
  if (campo) return NextResponse.json({ erro: campo }, { status: 400 });

  const agora = new Date();
  const { ano, mes: mes0 } = partesBR(agora); // competência pelo mês de Brasília

  // E5: a mesma regra pura do "Faturar" (faturaDaOs): serviço já ajustado pelos materiais inclusos (que nunca viram
  // linha) + a PEÇA (item PRODUTO executado) como linha de produto, cobrada à parte; o serviço do catálogo vem do
  // orçamento de origem ou do próprio item da OS avulsa (E3.3b)
  const { linhas, valorTotal } = faturaDaOs(os.id, itens.map((i) => ({ ...i, servicoId: i.orcamentoServico?.servicoId ?? i.servicoId ?? null })), adicionais.map((a) => ({ descricao: a.descricao, valor: a.valor })));

  const r = await prisma.$transaction(async (tx) => {
    const travadas = await travarParaFaturar(tx, { osIds: [os.id] });
    if (travadas.os.length) return { id: travadas.os[0].medicao.id, jaExistia: true };
    // Número pelo contador da empresa, sob trava (nunca "total + 1", que repetia número)
    const numero = await proximoNumero(tx, empresaId, "medicao");
    const medicao = await tx.medicao.create({
      data: {
        empresaId,
        clienteId: os.clienteId,
        numero,
        tipo: "ADICIONAL",
        mes: mes0 + 1,
        ano,
        descricao: `Adicional — OS ${os.numero}`,
        status: "RASCUNHO",
        valorTotal,
        valorLiquido: valorTotal,
        tokenPublico: crypto.randomUUID(),
        itens: {
          create: linhas.map((l, idx) => ({
            tipo: l.tipo,
            ordemServicoId: os.id,
            servicoId: l.servicoId ?? null,
            produtoId: l.produtoId ?? null,
            descricao: l.descricao,
            quantidade: l.quantidade,
            valorUnitario: l.valorUnitario,
            valorTotal: l.valorTotal,
            ordem: idx,
          })),
        },
      },
    });
    return { id: medicao.id, jaExistia: false };
  }, { timeout: 20_000 });

  return NextResponse.json(r, { status: r.jaExistia ? 200 : 201 });
}
