import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { aprovacaoRelatorioSchema } from "@/lib/validations";
import { criarMedicaoDeRelatorio } from "@/lib/financeiro-server";
import { temModulo } from "@/lib/modulos/servidor";
import { erroValidacaoPublica } from "@/lib/publico/erro-validacao";
import { MSG_DOCUMENTO_CANCELADO, osCancelada } from "@/lib/publico/cancelado";
import { relatorioVencidoNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = aprovacaoRelatorioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroValidacaoPublica(parsed.error, "Dados de aprovação inválidos");

  const relatorio = await prisma.relatorioOs.findUnique({ where: { tokenPublico: token }, include: { ordemServico: { select: { status: true } } } });
  if (!relatorio) return NextResponse.json({ erro: "Relatório não encontrado" }, { status: 404 });
  // SEG-12: OS cancelada, o relatório não é aprovado pelo link (nem gera medição)
  if (osCancelada(relatorio.ordemServico.status)) return NextResponse.json({ erro: MSG_DOCUMENTO_CANCELADO }, { status: 410 });
  if (await relatorioVencidoNoLink(token)) return respostaLinkVencido();
  if (relatorio.status === "APROVADO") {
    return NextResponse.json({ erro: "Relatório já aprovado" }, { status: 400 });
  }
  if (relatorio.status === "REPROVADO") {
    return NextResponse.json({ erro: "Relatório reprovado" }, { status: 400 });
  }

  const cpfLimpo = parsed.data.cpf.replace(/\D/g, "");

  // SEG-25: a troca de estado é atômica e só vale para o relatório ainda sem resposta. Dois envios ao mesmo tempo (ou
  // um depois do outro já ter respondido) não aprovam duas vezes nem trocam a assinatura de quem aprovou primeiro
  const { count } = await prisma.relatorioOs.updateMany({
    where: { id: relatorio.id, status: { notIn: ["APROVADO", "REPROVADO"] } },
    data: {
      status: "APROVADO",
      assinadoEm: new Date(),
      assinadoPor: parsed.data.nome.trim(),
      assinadoCpf: cpfLimpo,
      assinaturaUrl: parsed.data.assinaturaUrl,
    },
  });
  if (count === 0) {
    const agora = await prisma.relatorioOs.findUnique({ where: { id: relatorio.id }, select: { status: true } });
    return NextResponse.json({ erro: agora?.status === "REPROVADO" ? "Relatório reprovado" : "Relatório já aprovado" }, { status: 400 });
  }

  // Cria a medição financeira automaticamente (status conforme perfil do cliente).
  // Escrita entrelaçada (OS → Financeiro): com o módulo Financeiro desligado ela simplesmente não
  // acontece — a aprovação do cliente vale do mesmo jeito; religado, a medição sai pelo "Gerar
  // medição" da OS. E uma falha do financeiro nunca desfaz nem derruba a aprovação (já gravada).
  if (await temModulo(relatorio.empresaId, "financeiro")) {
    try {
      await criarMedicaoDeRelatorio(relatorio.id);
    } catch (e) {
      console.error("[relatorio/aprovar] medição não gerada", relatorio.id, e);
    }
  }

  return NextResponse.json({ ok: true, status: "APROVADO" });
}
