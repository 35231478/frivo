import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { prisma } from "@/lib/prisma";
import { verificarEsquecidas } from "@/lib/push/eventos";
import { pushLigado } from "@/lib/push/config";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Rotina das notificações push: confere as ATIVIDADES ESQUECIDAS em andamento de cada empresa com aparelho
 * inscrito e avisa (o técnico e o escritório). Para ser chamada de hora em hora por um agendador externo:
 *   GET /api/cron/push  com  Authorization: Bearer <CRON_SECRET>
 * SÓ autoriza pelo segredo (sem CRON_SECRET configurado, fica desligada). Pode rodar quantas vezes quiser:
 * push_envios não deixa o mesmo aviso sair duas vezes. Não está no vercel.json (decisão: o sino do escritório
 * já confere a cada 5 minutos com alguém usando o sistema; esta rota é o reforço com todos fora).
 */
export const maxDuration = 120;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  if (!pushLigado()) return NextResponse.json({ ok: true, ligado: false, empresas: 0, esquecidas: 0 });
  return responderRotina("push", async (ctx) => {
    const empresas = await prisma.empresa.findMany({
      where: { ativo: true, usuarios: { some: { ativo: true, pushSubscriptions: { some: {} } } } }, select: { id: true },
    });
    // Uma empresa que falha não para as outras; a falha fica registrada (rotina_estados) e tenta de novo na próxima rodada
    const porEmpresa = await ctx.porEmpresa(empresas.map((e) => e.id), (id) => verificarEsquecidas(id));
    let esquecidas = 0;
    for (const n of porEmpresa.values()) esquecidas += n;
    return { ligado: true, empresas: empresas.length, esquecidas };
  }, req);
}
