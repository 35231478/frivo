import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { ErroCobrancaMedicao, criarMedicaoDeRelatorio } from "@/lib/financeiro-server";
import { osJaFaturada } from "@/lib/faturamento-os";
import { partesBR } from "@/lib/fuso";
import { comNumero } from "@/lib/numeracao-server";
import { respostaPortaoPrestacao } from "@/lib/estoque/devolucao-server";
import { respostaPortaoConferencia } from "@/lib/materiais/conferencia-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { MSG_OS_GARANTIA_NAO_COBRA } from "@/lib/garantia/regras";

type Params = { params: Promise<{ id: string }> };

/**
 * Gera o documento integrado Medição + Relatório a partir da OS.
 * Cria (idempotente) um relatório de escopo MEDICAO_COMPLETA e a medição
 * financeira vinculada (status conforme o perfil do cliente).
 * Retorna o token público da medição para abrir /medicao/[token].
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
    include: {
      itensOrcamento: true,
      relatorios: { where: { escopo: "MEDICAO_COMPLETA" }, include: { medicao: { select: { tokenPublico: true, status: true } } } },
    },
  });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  // Lote 8: a OS de garantia não gera cobrança, nem a de contrato (lib/garantia/regras)
  if (os.emGarantia) return NextResponse.json({ erro: MSG_OS_GARANTIA_NAO_COBRA }, { status: 409 });
  if (os.status !== "CONCLUIDA") {
    return NextResponse.json({ erro: "Só uma OS CONCLUÍDA pode ser faturada. Conclua a OS antes de gerar a medição." }, { status: 400 });
  }
  // OS de CONTRATO não cobra a mensalidade por aqui (F2): 3 preventivas no mês viravam
  // 3 mensalidades. A mensalidade é do faturamento mensal do contrato (Medições › Gerar mês).
  if (os.contratoId) {
    return NextResponse.json({
      erro: "Esta OS pertence a um contrato: a mensalidade é faturada pelo faturamento mensal do contrato (Medições › Gerar mês). Itens e adicionais desta OS saem pelo botão \"Gerar medição\".",
    }, { status: 409 });
  }

  // Idempotente: já existe documento de medição completa com medição VIVA (cancelada refatura — F4)
  const existente = os.relatorios.find((r) => r.medicao && r.medicao.status !== "CANCELADA" && r.medicao.tokenPublico);
  if (existente?.medicao?.tokenPublico) {
    return NextResponse.json({ ok: true, medicaoToken: existente.medicao.tokenPublico, jaExistia: true });
  }
  // A trava única também enxerga o OUTRO caminho (itens já numa medição de adicional)
  const outra = await osJaFaturada(id);
  if (outra) {
    return NextResponse.json({ erro: `Esta OS já está na medição ${outra.numero}. Cancele-a antes de refaturar.` }, { status: 409 });
  }
  // E4.3 — Portões 2/3
  const portao = await respostaPortaoPrestacao(empresaId, id, "gerar a medição");
  if (portao) return portao;
  // Ficha da OS, parte 5: com "Faturar espera a conferência", a OS a conferir não fatura (lib/os/conferencia)
  const aConferir = await respostaPortaoConferencia(empresaId, session.user!, id);
  if (aConferir) return aConferir;

  const ref = partesBR(os.dataConclusao ?? new Date()); // mês/ano de Brasília
  // Sem contrato, o valor é o dos itens EXECUTADOS (não o orçado inteiro)
  const valor = os.itensOrcamento.filter((it) => it.executado).reduce((acc, it) => acc + Number(it.valorTotal), 0);
  if (valor <= 0) {
    return NextResponse.json({ erro: "Nada a faturar: a OS não tem itens executados." }, { status: 400 });
  }

  // Reaproveita um relatório MEDICAO_COMPLETA sem medição viva, ou cria um novo
  let relatorioId: string | null = os.relatorios.find((r) => !r.medicaoId || r.medicao?.status === "CANCELADA")?.id ?? null;
  if (!relatorioId) {
    // Número pelo contador da empresa, sob trava (nunca "total + 1", que repetia número)
    const novo = await comNumero(empresaId, "relatorio_os", (numero, tx) => tx.relatorioOs.create({
      data: {
        empresaId,
        ordemServicoId: os.id,
        contratoId: os.contratoId,
        numero,
        tipo: "MEDICAO",
        escopo: "MEDICAO_COMPLETA",
        mesReferencia: ref.mes + 1,
        anoReferencia: ref.ano,
        valorFinanceiro: valor,
        status: "RASCUNHO",
        tokenPublico: crypto.randomUUID(),
      },
    }));
    relatorioId = novo.id;
  }

  const medicao = await criarMedicaoDeRelatorio(relatorioId).catch((e) => {
    if (e instanceof ErroCobrancaMedicao) return { recusa: e.message };
    throw e;
  });
  if (medicao && "recusa" in medicao) return NextResponse.json({ erro: medicao.recusa }, { status: 409 });
  if (!medicao) return NextResponse.json({ erro: "Não foi possível gerar a medição. Tente de novo." }, { status: 500 });

  return NextResponse.json({ ok: true, medicaoToken: medicao.tokenPublico, jaExistia: false }, { status: 201 });
}
