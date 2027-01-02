import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { aprovacaoMedicaoSchema } from "@/lib/validations";
import { aprovarMedicao } from "@/lib/faturamento/aprovar-medicao-server";
import { ErroCobrancaMedicao } from "@/lib/financeiro-server";
import { erroValidacaoPublica } from "@/lib/publico/erro-validacao";
import { corpoJaRespondido } from "@/lib/publico/ja-respondido";
import { agendarPush, notificarFaturaAprovada } from "@/lib/push/eventos";
import { medicaoVencidaNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";
import { ipDaRequisicao } from "@/lib/orcamentos/ciclo";
import { recusaPeloPortal } from "@/lib/portal/aprovar-pelo-portal-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

const JA_APROVADA = "Esta fatura já foi aprovada. Atualize a página.";

async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = aprovacaoMedicaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroValidacaoPublica(parsed.error, "Faltam dados da aprovação. Confira o nome, o CPF e a assinatura.");

  const medicao = await prisma.medicao.findUnique({
    where: { tokenPublico: token },
    include: { cliente: true },
  });
  if (!medicao) return NextResponse.json({ erro: "Fatura não encontrada. Confira o link com a empresa." }, { status: 404 });
  // Caçada do portal P4-1: aberto pelo portal, vale a permissão "Aprovar faturas" do contato
  const semPermissao = await recusaPeloPortal(medicao.empresaId, medicao.clienteId);
  if (semPermissao) return semPermissao;
  if (await medicaoVencidaNoLink(medicao)) return respostaLinkVencido();
  if (medicao.status !== "AGUARDANDO_APROVACAO") {
    // A resposta do primeiro envio pode ter se perdido na internet do cliente: a tela recarrega e mostra a aprovação
    if (medicao.dataAprovacao && medicao.status !== "CANCELADA") return NextResponse.json(corpoJaRespondido(JA_APROVADA), { status: 409 });
    return NextResponse.json({ erro: "Esta fatura não está aberta para aprovação. Fale com a empresa." }, { status: 400 });
  }

  const cpfLimpo = parsed.data.cpf.replace(/\D/g, "");
  // Atômico: dois envios da aprovação (clique duplo/outra aba) — só o primeiro muda o status (núcleo único)
  // QA-49/50: sem a conta a receber nada é aprovado; o cliente não vê o motivo interno, só que a empresa precisa ajustar
  let aprovada: Awaited<ReturnType<typeof aprovarMedicao>>;
  try {
    aprovada = await aprovarMedicao(medicao.id, { assinadoPor: parsed.data.nome.trim(), assinadoCpf: cpfLimpo, assinaturaUrl: parsed.data.assinaturaUrl,
      ip: ipDaRequisicao(req.headers), userAgent: req.headers.get("user-agent") });
  } catch (e) {
    if (e instanceof ErroCobrancaMedicao) {
      return NextResponse.json({ erro: "Esta fatura precisa de um ajuste da empresa antes da aprovação. Fale com quem a enviou." }, { status: 409 });
    }
    throw e;
  }
  // Outro envio aprovou no mesmo instante
  if (!aprovada) return NextResponse.json(corpoJaRespondido(JA_APROVADA), { status: 409 });
  agendarPush(() => notificarFaturaAprovada(medicao.empresaId, medicao.id));

  return NextResponse.json({ ok: true, status: aprovada.status });
}

export const POST = rotaDoLink(responder);
