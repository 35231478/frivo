import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { z } from "zod";
import { diaQueExiste } from "@/lib/validations";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/parcelas-server";
import { reverterPerda } from "@/lib/financeiro/perda-estorno-server";
import { motivoSemConta, msgContaInativa } from "@/lib/financeiro/conta-obrigatoria";

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  modo: z.enum(["REABRIR", "RECUPERAR"]),
  motivo: z.string().max(500).optional().nullable(),
  /** RECUPERAR: o que o cliente pagou (sem valor = o saldo inteiro) */
  valor: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().optional()),
  data: z.string().refine(diaQueExiste, "Data do recebimento inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  formaPagamento: z.enum(["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"]).optional().nullable(),
  contaBancariaId: z.string().optional().nullable(),
});

/**
 * Reverter perda: a cobrança volta a receber; ou o cliente pagou depois (RECUPERAR) — volta e já registra
 * o recebimento (origem "Recuperação de perda"). Permissão: Financeiro › Perdas.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "perdas");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  // D-14: a baixa não tem data futura (a mesma mensagem do Informar recebimento; a tela mostra o erro)
  if (d.modo === "RECUPERAR" && baixaFutura(d.data)) return erroNoCampo("data", msgBaixaFutura("Data do recebimento"));
  let contaBancaria: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  try { contaBancaria = await contaBancariaParaGravar(d.contaBancariaId, empresaId); } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // Conta obrigatória (pergunta 7): recuperar é informar um recebimento. A escolhida; sem ela, a da própria conta
  if (d.modo === "RECUPERAR" && !contaBancaria.contaBancariaId) {
    const daConta = await prisma.contaReceber.findFirst({ where: { id, empresaId }, select: { contaBancariaId: true, contaBancaria: { select: { nome: true, ativo: true } } } });
    const semConta = daConta && motivoSemConta("receber", daConta.contaBancariaId);
    if (semConta) return NextResponse.json({ erro: semConta }, { status: 400 });
    if (daConta?.contaBancaria && !daConta.contaBancaria.ativo) return erroNoCampo("contaBancariaId", msgContaInativa(daConta.contaBancaria.nome));
  }
  try {
    const r = await prisma.$transaction((tx) => reverterPerda(tx, {
      empresaId, contaId: id, usuarioId: guard.session.user!.id, modo: d.modo, motivo: d.motivo,
      recebimento: d.modo === "RECUPERAR" && d.data
        ? { valor: d.valor, data: new Date(d.data.slice(0, 10)), formaPagamento: d.formaPagamento ?? null, contaBancariaId: contaBancaria.contaBancariaId ?? null }
        : null,
    }), { timeout: 20_000 });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
}
