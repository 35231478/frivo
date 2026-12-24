import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { criptografar } from "@/lib/crypto";
import { enviarEmailTeste } from "@/lib/email";

const bool = z.boolean().optional();
// Caçada de Configurações CF4-2: os dias têm teto (antes, 99999999999 estourava a coluna e dava 500)
const int = z.number().int().positive().max(365, "Use de 1 a 365 dias.").optional();
/**
 * Caçada CF4-1 e CF4-2: e-mail opcional, conferido; vazio vira null. Antes o "E-mail de resposta" vazio gravava "" e o
 * "Responder para" de reserva (o comprador, o e-mail da empresa) não entrava; e o remetente sem @ era aceito e todos
 * os e-mails automáticos falhavam depois no envio.
 */
const emailOpcional = (rotulo: string) => z.preprocess(
  (v) => (typeof v === "string" ? v.trim() || null : v),
  z.string().email(`${rotulo}: e-mail inválido.`).max(200, `${rotulo}: texto muito longo.`).nullable().optional(),
);
const schema = z.object({
  ativo: bool, apiKey: z.string().max(500).optional().nullable(),
  remetente: emailOpcional("E-mail do remetente"), nomeRemetente: z.string().max(120, "Nome do remetente muito longo. Reduza o texto.").optional().nullable(), replyTo: emailOpcional("E-mail de resposta"),
  // As chaves que nenhum envio lê (fatura gerada, lembrete de vencimento e os dias dele, cobrança vencida, OS aberta e
  // contrato para assinatura) não se gravam mais aqui: a tela antiga que ainda as manda é aceita, e elas são ignoradas
  notifBoletoEmitido: bool, notifConfirmacaoPagamento: bool, notifOrcamentoEnviado: bool,
  // CF-06: "OS concluída" não se grava mais aqui (o envio do relatório ao concluir é a escolha de Envio do relatório)
  lembreteOrcNaoRespondido: bool, lembreteOrcVencendo: bool, lembreteOrcVencido: bool, lembreteOrcAprovadoSemOs: bool, pararSeVisualizado: bool,
  diasLembreteOrcamento: int, diasLembreteOrcamentoVencendo: int, diasAposAprovacaoSemOs: int,
  maxLembretesOrcamento: z.number().int().positive().max(10, "Use de 1 a 10 lembretes.").optional(),
});

/** Os campos que não são liga e desliga, com o nome que a tela mostra */
const ROTULOS = {
  remetente: "E-mail remetente", nomeRemetente: "Nome remetente", replyTo: "E-mail de resposta",
  diasLembreteVencimento: "Aviso do vencimento (dias)", diasLembreteOrcamento: "Não respondido (dias)", diasLembreteOrcamentoVencendo: "Vencendo (dias antes)",
  diasAposAprovacaoSemOs: "Aprovado sem OS (dias)", maxLembretesOrcamento: "Máximo de lembretes por orçamento",
};

export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId: guard.session.user.empresaId } });
  if (!cfg) return NextResponse.json({ ativo: false, temApiKey: false });
  const { apiKey, ...resto } = cfg;
  return NextResponse.json({ ...resto, apiKey: undefined, temApiKey: !!apiKey });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;

  const envio = await lerEnvioDaRota(req);
  const parsed = schema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { apiKey, ...lido } = parsed.data;
  const atual = await prisma.emailConfig.findUnique({ where: { empresaId }, omit: { apiKey: true } });
  const { dados, recusa } = conferirConfig(envio, lido, atual ?? {}, ROTULOS, (v) => schema.safeParse(v).data);
  if (recusa) return recusa;

  const data: any = { ...dados };
  if (apiKey) data.apiKey = criptografar(apiKey);

  await prisma.emailConfig.upsert({ where: { empresaId }, create: { empresaId, ...data }, update: data });
  return NextResponse.json({ ok: true });
}

/** Remove a chave do Resend guardada. O resto fica; sem chave, nenhum e-mail automático sai (lib/email › completo). */
export async function DELETE() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  await prisma.emailConfig.updateMany({ where: { empresaId: guard.session.user.empresaId }, data: { apiKey: null } });
  return NextResponse.json({ ok: true });
}

/** Envia e-mail de teste para o e-mail informado (ou do admin logado). */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const body = await req.json().catch(() => ({}));
  const para = body.para || guard.session.user.email;
  if (!para) return NextResponse.json({ ok: false, erro: "Informe um e-mail de destino." });
  const r = await enviarEmailTeste(guard.session.user.empresaId, para);
  return NextResponse.json(r);
}
