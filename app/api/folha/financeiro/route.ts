import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { competenciaValida } from "@/lib/folha/calculo";
import { motivoNaoFecharMes } from "@/lib/folha/fechamento";
import { competenciaAtual } from "@/lib/folha/lancamentos-server";
import { MSG_LANCAR_SEM_PERMISSAO } from "@/lib/folha/financeiro";
import { gerarFolha, lancadoDaFolha, previaDaFolha } from "@/lib/folha/financeiro-server";

/**
 * A folha do mês no financeiro. Permissão: Financeiro › Custo de pessoal; para gerar, também Financeiro › Fluxo de caixa
 * (a de lançar despesa). A empresa é sempre a da sessão.
 *   GET  ?competencia=AAAA-MM            a prévia: cada conta que vai nascer e o que já foi lançado
 *   GET  ?competencia=AAAA-MM&resumo=1   só as contas já lançadas (o aviso de refazer e de reabrir)
 *   POST { competencia, linhas }         Gerar contas a pagar: fecha o mês e cria as contas marcadas, tudo ou nada
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const competencia = req.nextUrl.searchParams.get("competencia") ?? "";
  if (!competenciaValida(competencia)) return NextResponse.json({ erro: "Competência inválida. Confira o mês e o ano." }, { status: 400 });
  const { empresaId } = guard.session.user;
  return NextResponse.json(req.nextUrl.searchParams.get("resumo") ? await lancadoDaFolha(empresaId, competencia) : await previaDaFolha(empresaId, competencia));
}

const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.").refine((d) => !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, "Data inválida. Confira o dia, o mês e o ano.");
const ID = z.string().trim().min(1).max(60).nullable();
const corpoSchema = z.object({
  competencia: z.string().refine(competenciaValida, "Competência inválida. Confira o mês e o ano."),
  linhas: z.array(z.object({
    chave: z.string().min(1).max(80),
    descricao: z.string().trim().min(1, "Informe a descrição.").max(200, "Descrição com até 200 caracteres."),
    valor: z.number().positive("O valor precisa ser maior que zero.").max(9_999_999_999, "Valor acima do limite.")
      .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Valor com até 2 casas decimais."),
    vencimento: DIA, competencia: DIA, categoriaId: ID, centroCustoId: ID, fornecedorId: ID,
    valorFolha: z.number().min(0), vale: z.number().min(0),
  })).max(1000),
}).strict();

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user;
  if (!pode(user.permissoes as Permissoes, "financeiro", "fluxoCaixa", user.role)) return NextResponse.json({ erro: MSG_LANCAR_SEM_PERMISSAO }, { status: 403 });
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { competencia, linhas } = parsed.data;
  const futuro = motivoNaoFecharMes(competencia, competenciaAtual());
  if (futuro) return NextResponse.json({ erro: futuro }, { status: 400 });
  if (new Set(linhas.map((l) => l.chave)).size !== linhas.length) return NextResponse.json({ erro: "A mesma conta veio duas vezes." }, { status: 400 });
  return comRecusaDaConta(async () => NextResponse.json(
    await gerarFolha({ empresaId: user.empresaId, competencia, linhas, quem: { id: user.id!, nome: user.name || "Usuário" } }), { status: 201 },
  ));
}
