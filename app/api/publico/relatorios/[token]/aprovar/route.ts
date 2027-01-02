import { NextRequest, NextResponse } from "next/server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { prisma } from "@/lib/prisma";
import { aprovacaoRelatorioSchema } from "@/lib/validations";
import { criarMedicaoDeRelatorio } from "@/lib/financeiro-server";
import { temModulo } from "@/lib/modulos/servidor";
import { erroValidacaoPublica } from "@/lib/publico/erro-validacao";
import { MSG_DOCUMENTO_CANCELADO, osCancelada } from "@/lib/publico/cancelado";
import { corpoJaRespondido } from "@/lib/publico/ja-respondido";
import { agendarPush, notificarRelatorioAprovado } from "@/lib/push/eventos";
import { MSG_AGUARDA_RT } from "@/lib/relatorio-os/revisao-rt";
import { linkAguardaRt } from "@/lib/relatorio-os/revisao-rt-server";
import { relatorioVencidoNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/** A linha do Histórico pede um usuário: o gestor da empresa é só o dono técnico do registro (o texto diz quem aprovou) */
async function registrarAprovacaoDoRelatorio(empresaId: string, ordemServicoId: string, nome: string) {
  try {
    const gestor = await prisma.usuario.findFirst({ where: { empresaId, ativo: true, role: { in: ["ADMIN", "GERENTE"] } }, select: { id: true }, orderBy: { criadoEm: "asc" } })
      ?? await prisma.usuario.findFirst({ where: { empresaId, ativo: true }, select: { id: true } });
    if (gestor) await prisma.osHistorico.create({ data: { ordemServicoId, usuarioId: gestor.id, acao: "Relatório aprovado pelo cliente", detalhes: nome } });
  } catch (e) {
    console.error("[relatorio/aprovar] histórico", ordemServicoId, e); // a aprovação já está gravada
  }
}

async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = aprovacaoRelatorioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroValidacaoPublica(parsed.error, "Faltam dados da aprovação. Confira o nome, o CPF e a assinatura.");

  const relatorio = await prisma.relatorioOs.findUnique({ where: { tokenPublico: token }, include: { ordemServico: { select: { status: true } } } });
  if (!relatorio) return NextResponse.json({ erro: "Relatório não encontrado. Confira o link com a empresa." }, { status: 404 });
  // SEG-12: OS cancelada, o relatório não é aprovado pelo link (nem gera medição)
  if (osCancelada(relatorio.ordemServico.status)) return NextResponse.json({ erro: MSG_DOCUMENTO_CANCELADO }, { status: 410 });
  if (await relatorioVencidoNoLink(token)) return respostaLinkVencido();
  if (await linkAguardaRt(relatorio)) return NextResponse.json({ erro: MSG_AGUARDA_RT }, { status: 409 });
  if (relatorio.status === "APROVADO") {
    return NextResponse.json(corpoJaRespondido("Relatório já aprovado"), { status: 409 });
  }
  if (relatorio.status === "REPROVADO") {
    return NextResponse.json(corpoJaRespondido("Relatório reprovado"), { status: 409 });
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
      aprovadoIp: ipDaRequisicao(req.headers),
      aprovadoUserAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    },
  });
  if (count === 0) {
    const agora = await prisma.relatorioOs.findUnique({ where: { id: relatorio.id }, select: { status: true } });
    return NextResponse.json(corpoJaRespondido(agora?.status === "REPROVADO" ? "Relatório reprovado" : "Relatório já aprovado"), { status: 409 });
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

  // A empresa fica sabendo: a linha no Histórico da OS e o aviso no celular (depois da resposta)
  await registrarAprovacaoDoRelatorio(relatorio.empresaId, relatorio.ordemServicoId, parsed.data.nome.trim());
  agendarPush(() => notificarRelatorioAprovado(relatorio.empresaId, relatorio.id));
  return NextResponse.json({ ok: true, status: "APROVADO" });
}

export const POST = rotaDoLink(responder);
