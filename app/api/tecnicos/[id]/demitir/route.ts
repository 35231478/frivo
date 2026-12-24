import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import type { Permissoes } from "@/lib/permissoes";
import { inativarColaborador, statusHttp } from "@/lib/acoes-massa/regras";
import { conferirLoginLigado, inativarLoginLigado } from "@/lib/colaborador/login-ligado-server";
import { lerDemissao, textoDemitido } from "@/lib/colaborador/demissao";

/**
 * Demitir o colaborador (como no Field): a mesma permissão e as mesmas travas do Inativar (equipes › excluir,
 * impacto e bloqueio), mais a data e o motivo da demissão. Nada é apagado: o demitido sai da lista padrão e volta
 * pelo filtro Demitidos; Reativar é readmitir. `inativarUsuario`: o usuário de login sai junto, como no Inativar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("equipes", "excluir");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const t = await prisma.tecnico.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true, ativo: true, dataAdmissao: true } });
  if (!t) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const corpo = await req.json().catch(() => null);
  const lido = lerDemissao(corpo, t.dataAdmissao);
  if (!lido.ok) return NextResponse.json({ erro: lido.erro, campo: lido.campo }, { status: 400 });

  const motivo = [textoDemitido(lido.data), lido.motivo].filter(Boolean).join(": ");
  const ctx = { empresaId: u.empresaId, usuarioId: u.id, usuarioNome: u.name ?? "usuário", motivo, role: u.role, permissoes: u.permissoes as Permissoes };
  // O login é conferido antes: com impedimento, o colaborador não é demitido
  const login = await conferirLoginLigado(id, corpo?.inativarUsuario, ctx);
  if (!login.ok) return NextResponse.json({ erro: login.erro }, { status: login.status });

  // Primeiro a inativação, pela MESMA função do botão Inativar e da ação em massa: bloqueada, nada muda
  if (t.ativo) {
    const r = await inativarColaborador(id, ctx);
    if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
  }
  await prisma.tecnico.update({ where: { id }, data: { dataDemissao: lido.data, motivoDemissao: lido.motivo } });
  const falhou = await inativarLoginLigado(login.usuarioId, ctx);
  if (falhou) return NextResponse.json({ ok: true, aviso: `Colaborador demitido, mas o usuário não foi inativado: ${falhou}` });
  return NextResponse.json({ ok: true, usuarioInativado: !!login.usuarioId, dataDemissao: lido.data.toISOString() });
}
