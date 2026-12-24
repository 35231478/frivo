import { NextRequest, NextResponse } from "next/server";
import { TEXTO_VALIDACAO_ITAU } from "@/lib/bancos/itau-regras";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { adaptadorDoBoleto } from "@/lib/bancos";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { alterarVencimentoDoBoleto, BoletoEmEspera, emitirBoletoDaConta, ErroBoleto } from "@/lib/financeiro/boleto-server";
import { voltarFaturaSemBoleto } from "@/lib/financeiro/fatura-boleto-server";
import { conferirBoletoDaConta } from "@/lib/financeiro/boleto-conferir-server";
import { contaEncerrada } from "@/lib/financeiro/boleto-problema";
import { digitos } from "@/lib/documento";
import { MSG_BOLETO_SEM_DOCUMENTO } from "@/lib/clientes/perfis";
import { fixarCompetenciaFechada } from "@/lib/financeiro/mes-fechado-server";

type Params = { params: Promise<{ id: string }> };

const emitirSchema = z.object({
  vencimento: z.string().optional(),
  mensagem: z.string().optional(),
  descontoValor: z.number().optional(),
  multaPercentual: z.number().optional(),
  jurosPercentualMes: z.number().optional(),
  /** "Procurar no banco": só procura o boleto sem resposta, nunca emite */
  soProcurar: z.boolean().optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;

  const parsed = emitirSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });

  // CPF/CNPJ não é obrigatório no cadastro (tela única, 22/12): o boleto pede na hora de emitir, antes de chamar o banco
  const doc = await prisma.contaReceber.findFirst({ where: { id, empresaId }, select: { clienteCnpj: true, cliente: { select: { cpfCnpj: true } } } });
  if (doc && !digitos(doc.clienteCnpj ?? doc.cliente?.cpfCnpj)) return NextResponse.json({ erro: MSG_BOLETO_SEM_DOCUMENTO }, { status: 422 });

  // Núcleo único (o mesmo da rotina dos contratos): conta trancada, regras de quem pode receber
  // boleto, Inter, evento e o e-mail ao cliente (D6)
  try {
    const u = guard.session.user;
    const podeMudarEncargos = pode(u.permissoes, "financeiro", "encargosBoleto", u.role);
    const { conta } = await emitirBoletoDaConta(empresaId, id, { usuarioId: u.id, ...parsed.data, podeMudarEncargos });
    return NextResponse.json(conta, { status: 201 });
  } catch (e) {
    // Só com a chave do pedido confirmado: o banco não respondeu (ou a fila está cheia) e a rotina segue sozinha
    if (e instanceof BoletoEmEspera) return NextResponse.json({ emEspera: true, situacao: e.situacao, texto: e.message }, { status: 202 });
    // Itaú em modo teste: o banco conferiu e aprovou; nada foi registrado. A janela mostra como aviso; quem chama não conta como emitido
    if ((e as Error)?.message === TEXTO_VALIDACAO_ITAU) return NextResponse.json({ erro: TEXTO_VALIDACAO_ITAU, teste: true }, { status: 409 });
    if (e instanceof ErroBoleto) return NextResponse.json({ erro: e.message }, { status: e.status });
    return NextResponse.json({ erro: (e as Error)?.message ?? "Não foi possível emitir o boleto. Tente de novo." }, { status: 502 });
  }
}

const vencimentoSchema = z.object({ vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Vencimento inválido") });

/** Muda o vencimento do boleto no banco, sem cancelar e emitir outro. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = vencimentoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Vencimento inválido. Confira o campo." }, { status: 400 });
  try {
    await fixarCompetenciaFechada(guard.session.user.empresaId, id);
    const conta = await alterarVencimentoDoBoleto(guard.session.user.empresaId, id, parsed.data.vencimento, guard.session.user.id);
    return NextResponse.json(conta);
  } catch (e) {
    if (e instanceof ErroBoleto) return NextResponse.json({ erro: e.message }, { status: e.status });
    return NextResponse.json({ erro: (e as Error)?.message ?? "Não foi possível alterar o vencimento. Tente de novo." }, { status: 502 });
  }
}

const MSG_PAGO_ENCERRADA = "O banco informa que este boleto já foi pago. A conta não estava mais em aberto: reabra a conta ou devolva o valor.";

export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;

  const conta = await prisma.contaReceber.findFirst({ where: { id, empresaId, excluidaEm: null } });
  if (!conta?.boletoId) return NextResponse.json({ erro: "Nenhum boleto para cancelar." }, { status: 400 });
  if (conta.boletoStatus === "PAGO") return NextResponse.json({ erro: "Boleto já pago não pode ser cancelado." }, { status: 400 });

  if (conta.boletoStatus === "CANCELADO" || conta.boletoStatus === "VENCIDO") return NextResponse.json({ erro: "Este boleto já não vale no banco." }, { status: 400 });

  try {
    await adaptadorDoBoleto(conta.boletoBanco).cancelar(empresaId, conta.boletoId);
  } catch (e: any) {
    // O banco recusou: talvez já esteja pago, cancelado ou vencido lá. Confere e aplica o que o banco diz.
    const r = await conferirBoletoDaConta(empresaId, id);
    if (r.conferencia === "PAGO") return NextResponse.json({ erro: contaEncerrada(conta.status) ? MSG_PAGO_ENCERRADA : "O banco informa que este boleto já foi pago. A conta foi baixada." }, { status: 409 });
    if (r.conferencia === "CANCELADO" || r.conferencia === "VENCIDO") return NextResponse.json({ ok: true, boletoStatus: r.conferencia });
    return NextResponse.json({ erro: e?.message ?? "Não foi possível cancelar o boleto. Tente de novo." }, { status: 502 });
  }
  await prisma.contaReceber.update({ where: { id }, data: { boletoStatus: "CANCELADO" } });
  await voltarFaturaSemBoleto(id);
  await registrarEventoCR({ empresaId, contaReceberId: id, tipo: "BOLETO_CANCELADO", detalhe: adaptadorDoBoleto(conta.boletoBanco).nome, usuarioId: guard.session.user.id });
  return NextResponse.json({ ok: true, boletoStatus: "CANCELADO" });
}
