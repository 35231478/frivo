import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { enviarBoleto } from "@/lib/email";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";

type Params = { params: Promise<{ id: string }> };

/** "Enviar por e-mail" da janela do boleto: o boleto ao cliente com o PDF do banco em anexo (segunda via). */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;

  const conta = await prisma.contaReceber.findFirst({ where: { id, empresaId, excluidaEm: null }, select: { id: true, boletoId: true, boletoStatus: true } });
  if (!conta) return NextResponse.json({ erro: "Conta não encontrada. Atualize a página." }, { status: 404 });
  if (!conta.boletoId || conta.boletoStatus !== "EMITIDO") return NextResponse.json({ erro: "Só boleto emitido e em aberto vai ao cliente." }, { status: 400 });

  const r = await enviarBoleto(id, { manual: true });
  if (!r.ok) return NextResponse.json({ erro: r.erro ?? "E-mail não enviado. Tente de novo.", semConfiguracao: r.erro === "E-mail não configurado ou inativo." }, { status: 400 });
  await registrarEventoCR({ empresaId, contaReceberId: id, tipo: "COBRANCA_ENVIADA", detalhe: "Boleto por e-mail, com o PDF", usuarioId: guard.session.user.id });
  return NextResponse.json({ ok: true });
}
