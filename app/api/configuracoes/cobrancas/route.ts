import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao, exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { ENCARGO_MAXIMO } from "@/lib/financeiro/boleto-encargos";
import { prisma } from "@/lib/prisma";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { feriadosParaJson } from "@/lib/financeiro/dia-util-cobranca";
import { encargosPorMeio, salvarEncargosPorMeio } from "@/lib/financeiro/cobranca-encargos-server";

/**
 * Multa e juros: a multa e os juros padrão do boleto e do Pix da empresa da sessão. GET: quem recebe
 * (Contas a receber, para a sugestão do "Informar recebimento", que pede também os feriados da empresa: ?feriados) ou quem vê as Configurações. PUT: Configurações ›
 * gerenciar (a mesma permissão de antes para o boleto).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["financeiro", "contasReceber"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const { empresaId } = guard.session.user!;
  const encargos = await encargosPorMeio(empresaId);
  if (!req.nextUrl.searchParams.has("feriados")) return NextResponse.json(encargos);
  return NextResponse.json({ ...encargos, feriados: feriadosParaJson(await feriadosDaEmpresa(prisma, empresaId)) });
}

const faixa = z.number({ invalid_type_error: "Informe um número." }).min(0).max(ENCARGO_MAXIMO);
const meio = z.object({ multaPercentual: faixa, jurosPercentualMes: faixa });
const schema = z.object({ BOLETO: meio, PIX: meio });

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  // Caçada PC-4: com o módulo desligado a tela some; a API também não grava (403 com o módulo)
  const desligado = await exigirModuloNaApi(guard.session.user!.empresaId, "financeiro");
  if (desligado) return desligado;
  const envio = await lerEnvioDaRota(req);
  const parsed = schema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: `Multa e juros vão de 0 a ${ENCARGO_MAXIMO}%.` }, { status: 400 });
  const { dados, recusa } = conferirConfig(envio, parsed.data, await encargosPorMeio(guard.session.user!.empresaId),
    { BOLETO: "Multa e juros do boleto", PIX: "Multa e juros do Pix" }, (v) => schema.safeParse(v).data);
  if (recusa) return recusa;
  return NextResponse.json(await salvarEncargosPorMeio(guard.session.user!.empresaId, dados));
}
