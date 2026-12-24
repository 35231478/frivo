import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { permissoesDoUsuario, permissoesExcedentes, type Permissoes } from "@/lib/permissoes";
import { gravarPreferenciaEmailDe, lerPreferenciaEmailDe } from "@/lib/notificacoes-email/servidor";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { emailLigado, lerPreferenciaEmail, tiposEmailDoUsuario } from "@/lib/notificacoes-email/tipos";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Configurações › Usuários › Editar › Avisos por e-mail (como no Conta Azul): quem gerencia os usuários liga e desliga
 * os avisos de uma pessoa da MESMA empresa. É a mesma escolha de Gerenciar perfil: a pessoa muda depois se quiser.
 * Quem não é administrador não mexe em quem tem mais acesso (a trava do convite e do perfil).
 */
async function carregar(params: Params["params"]) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return { resposta: guard.resposta };
  const eu = guard.session.user!;
  const { id } = await params;
  const u = await prisma.usuario.findFirst({
    where: { id, empresaId: eu.empresaId },
    select: { id: true, nome: true, role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
  });
  if (!u) return { resposta: NextResponse.json({ erro: "Usuário não encontrado. Atualize a página." }, { status: 404 }) };
  return { eu, u, tipos: tiposEmailDoUsuario(permissoesDoUsuario(u), u.role, await modulosDesligados(eu.empresaId)) };
}

export async function GET(_: NextRequest, { params }: Params) {
  const c = await carregar(params);
  if ("resposta" in c) return c.resposta;
  const pref = await lerPreferenciaEmailDe(c.u.id);
  return NextResponse.json(c.tipos.map((t) => ({ id: t.id, rotulo: t.rotulo, dica: t.dica, ligado: emailLigado(pref, t.id) })));
}

export async function PUT(req: NextRequest, { params }: Params) {
  const c = await carregar(params);
  if ("resposta" in c) return c.resposta;
  const { eu, u, tipos } = c;
  if (u.id !== eu.id && permissoesExcedentes(eu.permissoes as Permissoes, permissoesDoUsuario(u), eu.role).length > 0)
    return NextResponse.json({ erro: "Este usuário tem acessos além dos do usuário atual; só um administrador pode alterá-lo." }, { status: 403 });
  const mudou = await gravarPreferenciaEmailDe(u.id, tipos, lerPreferenciaEmail(await req.json().catch(() => null)));
  if (mudou.length) {
    await registrarTrilha({
      empresaId: eu.empresaId, usuarioId: eu.id, grupo: "ACESSO", acao: "Alterou os avisos por e-mail de", nome: u.nome,
      mudancas: mudou.map((m) => `${m.rotulo}: ${m.ligado ? "Não → Sim" : "Sim → Não"}`),
    });
  }
  return NextResponse.json({ ok: true });
}
