import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { ultimaAoLigar } from "@/lib/faturamento/faturar-mes";
import { responsavelValido } from "@/lib/faturamento/faturar-mes-auto-server";

/**
 * Faturar o mês (PR4): o dia de corte e a geração automática (desligada por padrão). Quem muda precisa de
 * Financeiro › Medições (a mesma permissão do "Gerar faturas"). Ligar grava quem ligou: as faturas automáticas
 * saem em nome dessa pessoa; desligar apaga. A empresa é sempre a da sessão.
 */
const DIA = z.number().int().min(1, "Escolha um dia de 1 a 28.").max(28, "Escolha um dia de 1 a 28.");
const corpoSchema = z.object({ corte: DIA, auto: z.boolean(), dia: DIA });

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "medicoes");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const envio = await lerEnvioDaRota(req);
  const parsed = corpoSchema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const c = await prisma.configuracao.findUnique({ where: { empresaId: user.empresaId }, select: { faturarMesCorte: true, faturarMesAuto: true, faturarMesDia: true } });
  const gravada = c ? { corte: c.faturarMesCorte, auto: c.faturarMesAuto, dia: c.faturarMesDia } : {};
  const { dados: lidos, recusa } = conferirConfig(envio, parsed.data, gravada,
    { corte: "Dia de corte", dia: "Dia de gerar" }, (v) => corpoSchema.safeParse(v).data);
  if (recusa) return recusa;
  const { corte, auto, dia } = lidos;
  const atual = await prisma.configuracao.findUnique({ where: { empresaId: user.empresaId }, select: { faturarMesAuto: true, faturarMesAutoPorId: true, faturarMesDia: true, faturarMesUltima: true } });
  // Quem já ligou continua respondendo pelas faturas enquanto ficar ligado e puder (ativo e com Financeiro › Medições);
  // ligar de novo, ou salvar quando ele não pode mais, passa para quem salvou. Antes o responsável inativo ficava
  // gravado e toda rodada falhava até alguém desligar, salvar, religar e salvar de novo (caçada de configurações C-2).
  const manter = auto && atual?.faturarMesAuto && atual.faturarMesAutoPorId
    && (await responsavelValido(user.empresaId, atual.faturarMesAutoPorId));
  const porId = !auto ? null : manter ? atual!.faturarMesAutoPorId : user.id;
  if (auto && !pode(user.permissoes as Permissoes, "financeiro", "medicoes", user.role)) {
    return NextResponse.json({ erro: "Sem permissão para faturar. Fale com o administrador." }, { status: 403 });
  }
  const dados = { faturarMesCorte: corte, faturarMesAuto: auto, faturarMesDia: dia, faturarMesAutoPorId: porId,
    // FX-22: a última competência acompanha o ligar e a troca do dia, para a rotina saber se um dia ficou para trás
    ...(auto && (!atual?.faturarMesAuto || atual.faturarMesDia !== dia) ? { faturarMesUltima: ultimaAoLigar(dia, atual?.faturarMesUltima ?? null) } : {}),
  };
  await prisma.configuracao.upsert({ where: { empresaId: user.empresaId }, create: { empresaId: user.empresaId, ...dados }, update: dados });
  return NextResponse.json({ corte, auto, dia });
}
