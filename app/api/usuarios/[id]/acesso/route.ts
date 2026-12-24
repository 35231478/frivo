import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { permissoesDoUsuario, permissoesExcedentes, type Permissoes } from "@/lib/permissoes";
import { REGRAS } from "@/lib/cadastros/especificos";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { desativarDoisFatores } from "@/lib/acesso/dois-fatores";
import { doisFatoresLigado, perfilExigeDoisFatores } from "@/lib/acesso/dois-fatores-obrigatorio";
import {
  SELECT_LOGIN_CONVITE, cancelarConviteLogin, convidarLogin, estadoDoConvite,
} from "@/lib/acesso/convite-acesso";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Acesso de um usuário do escritório (Configurações › Usuários) — o MESMO convite do Acesso ao app do colaborador
 * (lib/acesso/convite-acesso): GET mostra a situação (sem acesso, convite enviado, ativo, bloqueado…); POST
 * { acao: "convidar", canal: "email" | "link" } (re)envia o link de uso único; { acao: "cancelar" } faz o link parar
 * de valer. Mesma permissão da tela de Usuários e as MESMAS travas dela (bloqueioAtivo): o próprio usuário, quem tem
 * mais acesso que o usuário atual. Bloquear/reativar continua sendo o Inativar/Reativar da lista.
 * O link só volta para quem convida se a pessoa NUNCA entrou (senão ele poderia definir a senha de outra pessoa).
 *
 * Verificação em duas etapas (Acesso e contador, PR 2): o GET diz se está ligada (`doisFatores`); POST
 * { acao: "zerar-2fa" } desliga a de quem perdeu o celular (apaga o segredo e os códigos de recuperação). A pessoa
 * entra de novo só com a senha; se o perfil exige o 2FA, ela liga de novo logo depois. Mesmas travas do convite.
 */
async function carregar(id: string, eu: { id: string; empresaId: string; role: string; permissoes: unknown }) {
  const u = await prisma.usuario.findFirst({
    where: { id, empresaId: eu.empresaId },
    select: {
      ...SELECT_LOGIN_CONVITE, perfilAcessoId: true, totpSegredo: true, totpAtivadoEm: true, doisFatoresZeradoEm: true, doisFatoresZeradoPorId: true,
      perfilAcesso: { select: { ativo: true, permissoes: true, exigirDoisFatores: true } },
    },
  });
  return u;
}

/** O 2FA da pessoa, para a tela (nunca o segredo nem os códigos), com a última vez que um administrador zerou */
async function doisFatoresDe(u: NonNullable<Awaited<ReturnType<typeof carregar>>>) {
  const quem = u.doisFatoresZeradoPorId
    ? await prisma.usuario.findFirst({ where: { id: u.doisFatoresZeradoPorId, empresaId: u.empresaId }, select: { nome: true } })
    : null;
  return {
    ativo: doisFatoresLigado(u), ativadoEm: doisFatoresLigado(u) ? u.totpAtivadoEm!.toISOString() : null,
    exigido: perfilExigeDoisFatores(u.perfilAcesso),
    zerado: u.doisFatoresZeradoEm ? { em: u.doisFatoresZeradoEm.toISOString(), por: quem?.nome ?? null } : null,
  };
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const eu = guard.session.user!;
  const { id } = await params;
  const u = await carregar(id, eu);
  if (!u) return NextResponse.json({ erro: "Usuário não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ email: u.email, temLogin: true, acessoAtivo: u.ativo, role: u.role, ...(await estadoDoConvite(u)), doisFatores: await doisFatoresDe(u) });
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const eu = guard.session.user!;
  const { id } = await params;
  if (id === eu.id) return NextResponse.json({ erro: "Para trocar a sua senha, use Meu perfil › Senha." }, { status: 400 });
  const u = await carregar(id, eu);
  if (!u) return NextResponse.json({ erro: "Usuário não encontrado. Atualize a página." }, { status: 404 });
  if (permissoesExcedentes(eu.permissoes as Permissoes, permissoesDoUsuario(u), eu.role).length > 0)
    return NextResponse.json({ erro: "Este usuário tem acessos além dos do usuário atual; só um administrador pode mexer no acesso dele (convite e verificação em duas etapas)." }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const ator = { id: eu.id, empresaId: eu.empresaId, role: eu.role, permissoes: eu.permissoes as Permissoes };
  const trava = (ativo: boolean) => () => REGRAS.usuarios!.bloqueioAtivo!(u, ativo, ator);
  const resposta = async (extra: Record<string, unknown> = {}) => {
    const atual = (await carregar(id, eu))!;
    return NextResponse.json({ email: atual.email, temLogin: true, acessoAtivo: atual.ativo, role: atual.role, ...(await estadoDoConvite(atual)), doisFatores: await doisFatoresDe(atual), ...extra });
  };

  const trilha = (acao: string, mudancas: string[]) =>
    registrarTrilha({ empresaId: eu.empresaId, usuarioId: eu.id, grupo: "ACESSO", acao, nome: u.nome, mudancas });
  const situacao = async () => {
    const agora = await prisma.usuario.findUnique({ where: { id: u.id }, select: { ativo: true } });
    return agora && agora.ativo !== u.ativo ? [`Situação: ${u.ativo ? "Ativo → Inativo" : "Inativo → Ativo"}`] : [];
  };

  // Perdeu o celular: o administrador desliga o 2FA da pessoa (a própria pessoa desliga em Meu perfil, com a senha)
  if (body?.acao === "zerar-2fa") {
    if (!doisFatoresLigado(u)) return NextResponse.json({ erro: "A verificação em duas etapas já está desligada. Atualize a página." }, { status: 409 });
    await desativarDoisFatores(u.id, eu.id);
    await trilha("Zerou a verificação em duas etapas de", ["Verificação em duas etapas: Sim → Não"]);
    return resposta();
  }

  if (body?.acao === "cancelar") {
    const r = await cancelarConviteLogin(u, { podeInativar: trava(false) });
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
    await trilha("Cancelou o convite de acesso de", await situacao());
    return resposta();
  }
  if (body?.acao !== "convidar") return NextResponse.json({ erro: "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });
  // Quem já entrou e foi inativado volta pelo "Reativar" da lista (com a senha dele), não por convite
  const r = await convidarLogin(u, { enviadoPorId: eu.id, baseUrl: urlBasePublica(req.nextUrl.origin), porEmail: body?.canal !== "link", podeReativar: trava(true) });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  const { ok: _ok, ...convite } = r;
  await trilha("Enviou o convite de acesso de", await situacao());
  return resposta(convite);
}
