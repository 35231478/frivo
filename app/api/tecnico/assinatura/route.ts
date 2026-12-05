import { NextResponse, type NextRequest } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { assinaturaTecnicoSchema, gravarMinhaAssinatura, minhaAssinaturaAtual, MSG_ASSINATURA_TECNICO } from "@/lib/tecnico/assinatura-tecnico";

/**
 * T2 (22) — "Minha assinatura" no Perfil do app: a assinatura do PRÓPRIO colaborador (o técnico da sessão, da empresa
 * da sessão). GET devolve a atual (a mais recente do histórico); PUT grava (desenhar a primeira vez ou refazer) pela
 * mesma gravação da ficha do escritório — o histórico ganha uma linha nova. Ninguém grava a de outro por aqui.
 */
async function guarda() {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return { resposta: guard.resposta };
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return { resposta: semApp };
  const t = await tecnicoDaSessao(guard.session);
  if (!t) return { resposta: NextResponse.json({ erro: MSG_SEM_TECNICO }, { status: 404 }) };
  return { empresaId: guard.session.user.empresaId, tecnicoId: t.id };
}

export async function GET() {
  const g = await guarda();
  if ("resposta" in g) return g.resposta;
  const atual = await minhaAssinaturaAtual(g.empresaId, g.tecnicoId);
  return NextResponse.json({ assinatura: atual?.url ?? null }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req: NextRequest) {
  const g = await guarda();
  if ("resposta" in g) return g.resposta;
  const d = assinaturaTecnicoSchema.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ erro: d.error.issues[0]?.message ?? MSG_ASSINATURA_TECNICO }, { status: 400 });
  const r = await gravarMinhaAssinatura(g.empresaId, g.tecnicoId, d.data.assinatura);
  if (!r.ok) return r.erro === "nao-encontrado" ? NextResponse.json({ erro: MSG_SEM_TECNICO }, { status: 404 }) : NextResponse.json({ erro: MSG_ASSINATURA_TECNICO }, { status: 400 });
  const atual = await minhaAssinaturaAtual(g.empresaId, g.tecnicoId);
  return NextResponse.json({ ok: true, assinatura: atual?.url ?? d.data.assinatura });
}
