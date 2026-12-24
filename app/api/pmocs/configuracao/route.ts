import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { DESCRICAO_PADRAO_PMOC } from "@/lib/pmoc";
import { configPmocSchema } from "@/lib/pmoc-avisos";
import { configPmoc } from "@/lib/pmoc-documento-server";
import { diasAvisoLaudo } from "@/lib/pmoc-laudos-server";

/** O padrão do PMOC desta empresa: antecedência do aviso de vencimento e texto técnico dos planos novos. */
export async function GET() {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  // PMOC PR C (C3): a antecedência do aviso do laudo da qualidade do ar vem junto
  return NextResponse.json({ ...(await configPmoc(empresaId)), diasAvisoLaudo: await diasAvisoLaudo(empresaId), textoDoSistema: DESCRICAO_PADRAO_PMOC });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const envio = await lerEnvioDaRota(req);
  const parsed = configPmocSchema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { dados: d, recusa } = conferirConfig(envio, parsed.data, { ...(await configPmoc(empresaId)), diasAvisoLaudo: await diasAvisoLaudo(empresaId) },
    { diasAviso: "Aviso do vencimento do PMOC", diasAvisoLaudo: "Aviso do laudo", textoPadrao: "Texto padrão" }, (v) => configPmocSchema.safeParse(v).data);
  if (recusa) return recusa;
  // Igual ao texto do sistema não precisa ser gravado: vazio já significa "o padrão do sistema"
  const textoPadrao = d.textoPadrao === DESCRICAO_PADRAO_PMOC.trim() ? null : d.textoPadrao;
  const dados = { diasAviso: d.diasAviso, textoPadrao, ...(d.diasAvisoLaudo !== undefined && { diasAvisoLaudo: d.diasAvisoLaudo }) };
  const salvo = await prisma.pmocConfiguracao.upsert({ where: { empresaId }, create: { empresaId, ...dados }, update: dados, select: { diasAvisoLaudo: true } });
  return NextResponse.json({ ...dados, diasAvisoLaudo: salvo.diasAvisoLaudo, textoDoSistema: DESCRICAO_PADRAO_PMOC });
}
