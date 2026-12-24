import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CHAVE_FILTROS, CHAVE_PREFERENCIA, filtrosFavoritosSchema, lerFiltrosFavoritos, lerPreferenciaTabela, preferenciaTabelaSchema } from "@/lib/preferencias";
import { CHAVE_PREFERENCIA_INICIO, alteracaoPreferenciaInicioSchema } from "@/lib/inicio/tela-inicial";
import { CHAVE_PREFERENCIA_PAINEL, lerPreferenciaPainel, preferenciaPainelSchema } from "@/lib/dashboard/preferencia-painel";
import { gravarPreferenciaInicio, visaoPreferenciaInicio } from "@/lib/inicio/servidor";
import { CHAVE_PRIMEIROS_PASSOS } from "@/lib/implantacao/primeiros-passos";

/**
 * Preferência pessoal. SÓ a do próprio usuário da sessão: a chave da linha é (usuarioId da sessão, chave da URL);
 * não existe jeito de ler ou gravar a de outro. Não tem permissão de módulo: qualquer usuário logado guarda as suas.
 * Chaves aceitas (cada uma com o seu formato, validado aqui):
 *  - "tabela:<tela>": larguras/colunas das tabelas (lib/preferencias);
 *  - "filtros:<tela>": os filtros favoritos da gaveta Filtros (lib/preferencias);
 *  - "painel": os valores ocultos e o lado do Painel financeiro (lib/dashboard/preferencia-painel); o PUT manda só o que mudou;
 *  - "inicio": a tela inicial (lib/inicio) — só tela do catálogo que a pessoa pode ver; null = o padrão da empresa;
 *  - "primeirosPassos": a pessoa fechou o cartão do Início (lib/implantacao/primeiros-passos). Só { fechado: true }.
 */
type Params = { params: Promise<{ chave: string }> };

const chaveValida = (chave: string) => CHAVE_PREFERENCIA.test(chave) || CHAVE_FILTROS.test(chave) || chave === CHAVE_PREFERENCIA_INICIO || chave === CHAVE_PREFERENCIA_PAINEL || chave === CHAVE_PRIMEIROS_PASSOS;

export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const { chave } = await params;
  if (!chaveValida(chave)) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (chave === CHAVE_PREFERENCIA_INICIO) return NextResponse.json(await visaoPreferenciaInicio(session.user));

  const pref = await prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId: session.user!.id, chave } }, select: { valor: true } });
  if (chave === CHAVE_PRIMEIROS_PASSOS) return NextResponse.json({ chave, valor: pref ? { fechado: true } : null });
  if (CHAVE_FILTROS.test(chave)) return NextResponse.json({ chave, valor: pref ? lerFiltrosFavoritos(pref.valor) : null });
  if (chave === CHAVE_PREFERENCIA_PAINEL) return NextResponse.json({ chave, valor: pref ? lerPreferenciaPainel(pref.valor) : null });
  return NextResponse.json({ chave, valor: pref ? lerPreferenciaTabela(pref.valor) : null });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const { chave } = await params;
  if (!chaveValida(chave)) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const corpo = await req.json().catch(() => null);

  if (chave === CHAVE_PREFERENCIA_INICIO) {
    const alt = alteracaoPreferenciaInicioSchema.safeParse(corpo);
    if (!alt.success) return erroDeValidacao(alt.error, alt.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
    const r = await gravarPreferenciaInicio(session.user, alt.data);
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 });
    return NextResponse.json(await visaoPreferenciaInicio(session.user, r.valor));
  }

  if (chave === CHAVE_PREFERENCIA_PAINEL) {
    const mudanca = preferenciaPainelSchema.safeParse(corpo);
    if (!mudanca.success) return erroDeValidacao(mudanca.error);
    const usuarioId = session.user!.id;
    const onde = { usuarioId_chave: { usuarioId, chave } };
    const atual = await prisma.preferenciaUsuario.findUnique({ where: onde, select: { valor: true } });
    const valor = { ...lerPreferenciaPainel(atual?.valor), ...mudanca.data };
    await prisma.preferenciaUsuario.upsert({ where: onde, create: { usuarioId, chave, valor }, update: { valor } });
    return NextResponse.json({ chave, valor });
  }

  if (chave === CHAVE_PRIMEIROS_PASSOS && (corpo as { fechado?: unknown } | null)?.fechado !== true) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = chave === CHAVE_PRIMEIROS_PASSOS ? { success: true as const, data: { fechado: true } } : CHAVE_FILTROS.test(chave) ? filtrosFavoritosSchema.safeParse(corpo) : preferenciaTabelaSchema.safeParse(corpo);
  if (!parsed.success) return erroDeValidacao(parsed.error);

  const usuarioId = session.user!.id;
  await prisma.preferenciaUsuario.upsert({
    where: { usuarioId_chave: { usuarioId, chave } },
    create: { usuarioId, chave, valor: parsed.data },
    update: { valor: parsed.data },
  });
  return NextResponse.json({ chave, valor: parsed.data });
}
