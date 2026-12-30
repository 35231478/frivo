import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { competenciaValida } from "@/lib/folha/calculo";
import { motivoNaoFecharMes } from "@/lib/folha/fechamento";
import { MSG_LANCAR_SEM_PERMISSAO } from "@/lib/folha/financeiro";
import { competenciaAtual } from "@/lib/folha/lancamentos-server";
import { MAX_MESES_VALE } from "@/lib/folha/vales";
import { criarVale, valesDaPessoa } from "@/lib/folha/vales-server";
import { diaDoCalendario } from "@/lib/validations";

/**
 * O vale do colaborador. Financeiro › Custo de pessoal; para lançar, também Financeiro › Fluxo de caixa.
 *   GET  ?colaboradorId=…   os vales não cancelados da pessoa, com o que cada mês descontou
 *   POST                    cria a conta a pagar do vale e o desconto na folha
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ vales: await valesDaPessoa(guard.session.user.empresaId, req.nextUrl.searchParams.get("colaboradorId") ?? "") });
}

const schema = z.object({
  colaboradorId: z.string({ required_error: "Escolha o colaborador." }).min(1, "Escolha o colaborador.").max(60),
  valor: z.number({ required_error: "Informe o valor.", invalid_type_error: "Informe o valor." }).positive("Informe o valor.").max(1_000_000, "Valor acima do limite.")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Valor com até 2 casas decimais."),
  data: z.string().refine(diaDoCalendario, "Data inválida. Confira o dia, o mês e o ano."),
  contaBancariaId: z.string().max(60).nullable().default(null),
  pago: z.boolean().default(false),
  competencia: z.string().refine(competenciaValida, "Competência inválida. Confira o mês e o ano."),
  meses: z.number().int().min(1, "Desconte em ao menos 1 mês.").max(MAX_MESES_VALE, `Desconte em até ${MAX_MESES_VALE} meses.`).default(1),
}).strict();

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "folha");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user;
  if (!pode(user.permissoes as Permissoes, "financeiro", "fluxoCaixa", user.role)) return NextResponse.json({ erro: MSG_LANCAR_SEM_PERMISSAO }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message);
  const futuro = motivoNaoFecharMes(parsed.data.competencia, competenciaAtual());
  if (futuro) return NextResponse.json({ erro: futuro }, { status: 400 });
  return comRecusaDaConta(async () => NextResponse.json(await criarVale(user.empresaId, parsed.data, { id: user.id!, nome: user.name || "Usuário" }), { status: 201 }));
}
