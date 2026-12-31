import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { aFaturarDoMes, gerarFaturasDoMes } from "@/lib/faturamento/faturar-mes-server";
import { lerCompetencia } from "@/lib/faturamento/faturar-mes";
import { aFaturarAoAbrir } from "@/lib/faturamento/faturar-mes-auto-server";

/**
 * Faturar o mês (docs/faturar-o-mes.md). Permissão: Financeiro › Medições (a mesma do "Gerar medições do mês").
 *   GET  ?competencia=AAAA-MM  o "A faturar" da competência, por cliente (só leitura; sem competência, a que a tela abre)
 *   POST { competencia, clientes: [{ clienteId, chaves }] }  gera uma fatura por cliente com o que veio marcado
 * A empresa é sempre a da sessão. A NFS-e sai só para quem tem Financeiro › Fiscal (sem ela, pendência no resumo).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const texto = req.nextUrl.searchParams.get("competencia");
  if (!texto) return NextResponse.json(await aFaturarAoAbrir(guard.session.user!.empresaId));
  const comp = lerCompetencia(texto);
  if (!comp) return NextResponse.json({ erro: "Competência inválida. Confira o mês e o ano." }, { status: 400 });
  return NextResponse.json(await aFaturarDoMes(guard.session.user!.empresaId, comp));
}

const CHAVE = z.string().regex(/^(contrato|os|orcamento):[\w-]+$/);
const corpoSchema = z.object({
  competencia: z.string(),
  clientes: z.array(z.object({ clienteId: z.string().min(1), chaves: z.array(CHAVE).max(500) })).max(2000),
});

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const comp = lerCompetencia(parsed.data.competencia);
  if (!comp) return NextResponse.json({ erro: "Competência inválida. Confira o mês e o ano." }, { status: 400 });
  if (!parsed.data.clientes.some((c) => c.chaves.length)) return NextResponse.json({ erro: "Marque ao menos um item para faturar." }, { status: 400 });
  const resumo = await gerarFaturasDoMes({
    empresaId: user.empresaId, usuarioId: user.id, competencia: comp, selecao: parsed.data.clientes,
    podeEmitirNota: pode(user.permissoes as Permissoes, "financeiro", "fiscal", user.role),
  });
  return NextResponse.json(resumo);
}
