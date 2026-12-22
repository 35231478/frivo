import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { ENCARGO_MAXIMO } from "@/lib/financeiro/boleto-encargos";
import { encargosDaEmpresa } from "@/lib/financeiro/boleto-server";

/**
 * Multa e juros do boleto da empresa da sessão (lib/financeiro/boleto-encargos). GET: quem emite boleto
 * (Contas a receber) ou quem vê as Configurações. PUT: Configurações › gerenciar.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["financeiro", "contasReceber"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await encargosDaEmpresa(guard.session.user!.empresaId));
}

const faixa = z.number({ invalid_type_error: "Informe um número." }).min(0, "Não pode ser negativo.").max(ENCARGO_MAXIMO, `Até ${ENCARGO_MAXIMO}%.`);
const schema = z.object({ multaPercentual: faixa, jurosPercentualMes: faixa });

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  // Caçada PC-4: com o módulo desligado a tela some; a API também não grava (403 com o módulo)
  const desligado = await exigirModuloNaApi(guard.session.user!.empresaId, "financeiro");
  if (desligado) return desligado;
  const empresaId = guard.session.user!.empresaId;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: `Multa e juros vão de 0 a ${ENCARGO_MAXIMO}%.` }, { status: 400 });
  const dados = { boletoMultaPercentual: parsed.data.multaPercentual, boletoJurosMesPercentual: parsed.data.jurosPercentualMes };
  await prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados });
  return NextResponse.json(await encargosDaEmpresa(empresaId));
}
