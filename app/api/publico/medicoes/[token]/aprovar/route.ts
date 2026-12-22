import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { aprovacaoMedicaoSchema } from "@/lib/validations";
import { aprovarMedicao } from "@/lib/faturamento/aprovar-medicao-server";
import { ErroCobrancaMedicao } from "@/lib/financeiro-server";
import { erroValidacaoPublica } from "@/lib/publico/erro-validacao";
import { medicaoVencidaNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";
import { recusaPeloPortal } from "@/lib/portal/aprovar-pelo-portal-server";

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const parsed = aprovacaoMedicaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroValidacaoPublica(parsed.error, "Dados de aprovação inválidos");

  const medicao = await prisma.medicao.findUnique({
    where: { tokenPublico: token },
    include: { cliente: true },
  });
  if (!medicao) return NextResponse.json({ erro: "Medição não encontrada" }, { status: 404 });
  // Caçada do portal P4-1: aberto pelo portal, vale a permissão "Aprovar faturas" do contato
  const semPermissao = await recusaPeloPortal(medicao.empresaId, medicao.clienteId);
  if (semPermissao) return semPermissao;
  if (await medicaoVencidaNoLink(medicao)) return respostaLinkVencido();
  if (medicao.status !== "AGUARDANDO_APROVACAO") {
    return NextResponse.json({ erro: "Esta medição não está disponível para aprovação" }, { status: 400 });
  }

  const cpfLimpo = parsed.data.cpf.replace(/\D/g, "");
  // Atômico: dois envios da aprovação (clique duplo/outra aba) — só o primeiro muda o status (núcleo único)
  // QA-49/50: sem a conta a receber nada é aprovado; o cliente não vê o motivo interno, só que a empresa precisa ajustar
  let aprovada: Awaited<ReturnType<typeof aprovarMedicao>>;
  try {
    aprovada = await aprovarMedicao(medicao.id, { assinadoPor: parsed.data.nome.trim(), assinadoCpf: cpfLimpo, assinaturaUrl: parsed.data.assinaturaUrl });
  } catch (e) {
    if (e instanceof ErroCobrancaMedicao) {
      return NextResponse.json({ erro: "Esta medição precisa de um ajuste da empresa antes da aprovação. Fale com quem a enviou." }, { status: 409 });
    }
    throw e;
  }
  if (!aprovada) return NextResponse.json({ erro: "Esta medição não está disponível para aprovação" }, { status: 400 });

  return NextResponse.json({ ok: true, status: aprovada.status });
}
