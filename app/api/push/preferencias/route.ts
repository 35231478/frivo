import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { CHAVE_PREFERENCIA_PUSH, ehPrevisto, lerPreferenciaPush, tipoLigado, tiposDoUsuario, type QuemRecebe } from "@/lib/push/tipos";
import { ligadoComRegra, lerRegrasApp, regraPara, type RegrasApp } from "@/lib/push/regras-app";
import { temModulo } from "@/lib/modulos/servidor";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";

async function quem() {
  const session = await auth();
  if (!session) return null;
  const u = session.user!;
  const q: QuemRecebe = { permissoes: u.permissoes, role: u.role, restrito: escopoDaSessao(session).restrito, temTecnico: !!u.tecnicoId };
  return { usuarioId: u.id, empresaId: u.empresaId, q };
}

/** A regra da empresa (só pesa no modo técnico: o escritório segue com as preferências dele) */
async function regrasDa(empresaId: string): Promise<RegrasApp> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { appPushRegras: true } });
  return lerRegrasApp(c?.appPushRegras);
}

/**
 * Os tipos desta pessoa NESTA empresa: o alarme do WhatsApp só com o módulo ligado (ele nasce desligado); A34: as
 * ocorrências só com Ocorrências ligadas (Configurações › Ocorrências)
 */
async function tiposDa(s: NonNullable<Awaited<ReturnType<typeof quem>>>) {
  const tipos = tiposDoUsuario(s.q);
  const [semWhatsapp, semOcorrencias] = await Promise.all([
    tipos.some((t) => t.id === "WHATSAPP_ALARME") ? temModulo(s.empresaId, "whatsapp").then((l) => !l) : false,
    tipos.some((t) => t.id === "OCORRENCIA") ? ocorrenciasLigadas(s.empresaId).then((l) => !l) : false,
  ]);
  return tipos.filter((t) => !(semWhatsapp && t.id === "WHATSAPP_ALARME") && !(semOcorrencias && t.id === "OCORRENCIA"));
}

async function lerPref(usuarioId: string) {
  const linha = await prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId, chave: CHAVE_PREFERENCIA_PUSH } }, select: { valor: true } });
  return lerPreferenciaPush(linha?.valor);
}

/**
 * GET — os tipos que ESTA pessoa pode receber, cada um ligado ou não (sem preferência gravada: ligado).
 * No app do técnico vale a regra da empresa: o obrigatório vem ligado e travado ("Definido pela empresa"), o desligado
 * nem aparece, o opcional é a escolha dele.
 */
export async function GET() {
  const s = await quem();
  if (!s) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const [pref, regras, tipos] = await Promise.all([lerPref(s.usuarioId), regrasDa(s.empresaId), tiposDa(s)]);
  return NextResponse.json(tipos.flatMap((t) => {
    const regra = regraPara(s.q.restrito, regras, t.id);
    if (regra === "DESLIGADO") return [];
    return [{ id: t.id, rotulo: t.rotulo, dica: t.dica, ligado: ligadoComRegra(regra, tipoLigado(pref, t.id)), previsto: ehPrevisto(t.id), travado: regra === "OBRIGATORIO" }];
  }));
}

/** PUT { tipo: boolean, … } — liga/desliga; só tipos que a pessoa pode receber e escolher (o resto é ignorado). */
export async function PUT(req: NextRequest) {
  const s = await quem();
  if (!s) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const pedido = lerPreferenciaPush(await req.json().catch(() => null));
  // No app do técnico, só o OPCIONAL é escolha dele (o obrigatório e o desligado são da empresa)
  const regras = await regrasDa(s.empresaId);
  const permitidos = new Set((await tiposDa(s)).filter((t) => { const r = regraPara(s.q.restrito, regras, t.id); return r === null || r === "OPCIONAL"; }).map((t) => t.id));
  const atual = await lerPref(s.usuarioId);
  for (const [tipo, ligado] of Object.entries(pedido)) if (permitidos.has(tipo as never)) atual[tipo as keyof typeof atual] = ligado;
  await prisma.preferenciaUsuario.upsert({
    where: { usuarioId_chave: { usuarioId: s.usuarioId, chave: CHAVE_PREFERENCIA_PUSH } },
    update: { valor: atual }, create: { usuarioId: s.usuarioId, chave: CHAVE_PREFERENCIA_PUSH, valor: atual },
  });
  return NextResponse.json({ ok: true });
}
