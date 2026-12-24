/**
 * O "Perfil de acesso" da ficha do colaborador VALE (EQ-01, decisão do Edione em 17/12).
 *
 * Antes, o campo gravava só `tecnico.perfilAcessoId`, que não dá permissão nenhuma: quem decide o acesso é o perfil do
 * LOGIN (usuario.perfilAcessoId, lido a cada requisição em lib/sessao-ativa). Agora:
 *  - salvar a ficha com um perfil grava esse perfil no login do app ligado ao colaborador (o mesmo vínculo por e-mail
 *    de lib/colaborador/login-vinculado: papel TECNICO, sem outro colaborador com o mesmo e-mail);
 *  - "Acesso ao app" cria o login com o perfil da ficha (sem perfil na ficha, o de Técnico, como antes).
 *
 * Quem pode trocar: a mesma permissão de Configurações › Usuários (Configurações › gerenciar), com as mesmas travas de
 * lá (lib/cadastros/especificos, usuarios.editar): o perfil é da empresa; ninguém dá um perfil com acessos além dos
 * próprios; ninguém troca o próprio perfil; quem não é administrador não mexe num login com acessos além dos dele.
 * Quem só gerencia colaboradores (Equipes › gerenciar) vê o campo travado, e a API RECUSA a troca (403): recusar é
 * mais seguro que ignorar, porque nada grava pela metade e a tela diz o porquê.
 *
 * Login de painel com o mesmo e-mail (dono, administrador, operador) não muda pela ficha: é gerido em
 * Configurações › Usuários (a mesma regra do e-mail). A ficha grava e avisa.
 *
 * Sessão aberta: as permissões são relidas do banco a cada requisição (lib/sessao-ativa + lib/acesso/acesso-atual).
 * A troca vale na requisição seguinte do login afetado, sem sair e entrar.
 */
import { prisma } from "@/lib/prisma";
import { permissoesDoUsuario, permissoesExcedentes, pode, type Permissoes } from "@/lib/permissoes";
import { loginDoAppDoColaborador, PAPEL_LOGIN_DO_APP } from "@/lib/colaborador/login-vinculado";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { mudou } from "@/lib/auditoria/trilha";
import { normalizarEmailLogin } from "@/lib/acesso/email-unico";

export interface AtorDoPerfil { id: string; role?: string; permissoes: Permissoes }

export const MSG_SEM_PERMISSAO_PERFIL = "Só quem gerencia Configurações troca o perfil de acesso.";
export const MSG_PERFIL_ALEM_DO_SEU = "O perfil escolhido tem mais acessos que o próprio usuário. Escolha outro ou fale com o administrador.";
export const MSG_LOGIN_ALEM_DO_SEU = "O login deste colaborador tem acessos além dos seus: só um administrador pode alterá-lo.";
export const MSG_PROPRIO_PERFIL = "Não é possível alterar o próprio perfil de acesso. Peça a outro administrador.";
export const MSG_LOGIN_DO_PAINEL = "O e-mail é de um usuário do painel: o perfil dele é trocado em Configurações › Usuários.";
export const MSG_LOGIN_AMBIGUO = "Outro colaborador usa este e-mail: o perfil do login do app não mudou.";
export const MSG_PERFIL_INATIVO = "O perfil de acesso da ficha está inativo. Escolha outro na ficha.";

/** A mesma permissão de Configurações › Usuários (lib/cadastros/registro: usuarios, SO_GESTOR). */
export const podeTrocarPerfil = (ator: Pick<AtorDoPerfil, "role" | "permissoes">) =>
  pode(ator.permissoes, "configuracoes", "gerenciar", ator.role);

const excede = (ator: AtorDoPerfil, alvo: unknown) =>
  permissoesExcedentes(ator.permissoes, (alvo ?? {}) as Permissoes, ator.role).length > 0;

type Recusa = { ok: false; status: number; erro: string };
export type PerfilNaFicha = Recusa | { ok: true; login: { id: string; perfilAcessoId: string | null } | null; avisos: string[] };

/**
 * Confere a troca de perfil da ficha ANTES de gravar e diz qual login recebe o perfil (ou nenhum).
 * Não grava nada: quem chama grava a ficha e depois o login (`gravarPerfilNoLogin`).
 *  - `perfilAtual`: o da ficha no banco (null ao cadastrar); `perfilNovo`: o que veio do formulário.
 *  - `email`: o e-mail que liga a ficha ao login HOJE (o antigo, se a ficha também troca o e-mail).
 */
export async function conferirPerfilNaFicha(p: {
  ator: AtorDoPerfil; empresaId: string; tecnicoId: string | null; email: string | null | undefined;
  perfilAtual: string | null; perfilNovo: string | null;
}): Promise<PerfilNaFicha> {
  const mudou = (p.perfilNovo ?? null) !== (p.perfilAtual ?? null);
  const gestor = podeTrocarPerfil(p.ator);
  if (mudou && !gestor) return { ok: false, status: 403, erro: MSG_SEM_PERMISSAO_PERFIL };
  // Sem a permissão, o perfil não muda e o login não é tocado (nem para acertar uma ficha antiga)
  if (!gestor) return { ok: true, login: null, avisos: [] };

  const perfil = p.perfilNovo
    ? await prisma.perfilAcesso.findFirst({ where: { id: p.perfilNovo, empresaId: p.empresaId }, select: { permissoes: true } })
    : null;
  if (p.perfilNovo && !perfil) return { ok: false, status: 400, erro: "Perfil de acesso inválido. Escolha outro." };
  if (mudou && perfil && excede(p.ator, perfil.permissoes)) return { ok: false, status: 403, erro: MSG_PERFIL_ALEM_DO_SEU };

  // Ficha "Sem perfil" que já era assim: não tira o perfil de ninguém
  if (!mudou && !p.perfilNovo) return { ok: true, login: null, avisos: [] };

  const { login, motivo } = await loginDoAppDoColaborador(prisma, p.empresaId, p.tecnicoId ?? "", p.email);
  if (!login) return { ok: true, login: null, avisos: mudou && motivo ? [motivo.includes("usuário do painel") ? MSG_LOGIN_DO_PAINEL : MSG_LOGIN_AMBIGUO] : [] };
  const usuario = await prisma.usuario.findFirst({
    where: { id: login.id, empresaId: p.empresaId, role: PAPEL_LOGIN_DO_APP },
    select: { id: true, perfilAcessoId: true, role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
  });
  if (!usuario || (usuario.perfilAcessoId ?? null) === (p.perfilNovo ?? null)) return { ok: true, login: null, avisos: [] };

  // As travas de Configurações › Usuários. Quem trocou o perfil agora recebe a recusa; ficha antiga só acertada
  // (perfil igual ao que já estava) não impede salvar o resto: grava a ficha e avisa
  const trava = usuario.id === p.ator.id ? MSG_PROPRIO_PERFIL
    : p.ator.role !== "ADMIN" && excede(p.ator, permissoesDoUsuario(usuario)) ? MSG_LOGIN_ALEM_DO_SEU
    : !mudou && perfil && excede(p.ator, perfil.permissoes) ? MSG_PERFIL_ALEM_DO_SEU
    : null;
  if (trava) return mudou ? { ok: false, status: 403, erro: trava } : { ok: true, login: null, avisos: [`O login do app não mudou: ${trava}`] };
  return { ok: true, login: { id: usuario.id, perfilAcessoId: p.perfilNovo ?? null }, avisos: [] };
}

/** Grava no login o perfil conferido por `conferirPerfilNaFicha` (só o login do app, da empresa). */
export async function gravarPerfilNoLogin(empresaId: string, login: { id: string; perfilAcessoId: string | null } | null, usuarioId?: string | null) {
  if (!login) return;
  const ler = () => prisma.usuario.findFirst({ where: { id: login.id, empresaId }, select: { nome: true, perfilAcesso: { select: { nome: true } } } });
  const antes = await ler();
  await prisma.usuario.updateMany({ where: { id: login.id, empresaId, role: PAPEL_LOGIN_DO_APP }, data: { perfilAcessoId: login.perfilAcessoId } });
  const m = mudou("Perfil de acesso", antes?.perfilAcesso?.nome, (await ler())?.perfilAcesso?.nome);
  if (m) await registrarTrilha({ empresaId, usuarioId, grupo: "ACESSO", acao: "Alterou o usuário", nome: antes?.nome, mudancas: [m] });
}

/**
 * SEG-02 (varredura de segurança 18/12) — trocar o e-mail do colaborador que tem login do app troca o e-mail DO LOGIN
 * (o vínculo é por e-mail). O e-mail do login é por onde chega o "Esqueci minha senha": quem troca o e-mail para um
 * endereço seu define a senha e entra como o colaborador, com o perfil dele. Por isso a troca segue a regra de dar
 * acesso (Configurações › Usuários e "Acesso ao app"): só quem gerencia Configurações, e nunca num login com acessos
 * além dos de quem troca. Vale para a ficha (PUT e PATCH de /api/tecnicos/[id]) e para a planilha de colaboradores.
 */
export const MSG_EMAIL_DO_LOGIN_SEM_PERMISSAO =
  "O e-mail deste colaborador é o login dele no app: só quem gerencia Configurações pode trocá-lo.";

/** Por que este ator não pode trocar o e-mail de um login com estas permissões (null = pode). Regra pura. */
export function recusaTrocaEmailDoLogin(ator: Pick<AtorDoPerfil, "role" | "permissoes">, permissoesDoLogin: unknown): string | null {
  if (!podeTrocarPerfil(ator)) return MSG_EMAIL_DO_LOGIN_SEM_PERMISSAO;
  if (permissoesExcedentes(ator.permissoes, (permissoesDoLogin ?? {}) as Permissoes, ator.role).length > 0) return MSG_LOGIN_ALEM_DO_SEU;
  return null;
}

/** A mesma regra, lendo o login de agora (papel e perfil) na empresa. Login que não é desta empresa: recusa. */
export async function conferirTrocaEmailDoLogin(empresaId: string, ator: Pick<AtorDoPerfil, "role" | "permissoes">, loginId: string): Promise<string | null> {
  const login = await prisma.usuario.findFirst({
    where: { id: loginId, empresaId },
    select: { role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
  });
  if (!login) return MSG_EMAIL_DO_LOGIN_SEM_PERMISSAO;
  return recusaTrocaEmailDoLogin(ator, permissoesDoUsuario(login));
}

export const MSG_EMAIL_DO_PAINEL = "Este e-mail é o login de um usuário do painel: só quem gerencia Configurações pode usá-lo na ficha.";
export const MSG_EMAIL_DO_PAINEL_ALEM_DO_SEU = "Este e-mail é de um login com acessos além dos seus: só um administrador pode usá-lo na ficha.";

/**
 * Varredura de acesso 22/12: o e-mail liga a ficha ao login. Pôr na ficha o e-mail de um login do PAINEL é ligar um ao
 * outro: a mesma regra de trocar o e-mail do login (Configurações › gerenciar, sem acessos além dos de quem faz). O
 * e-mail que a ficha já tinha não é conferido. Por que este e-mail não pode ser gravado (null = pode).
 */
export async function recusaEmailDoPainelNaFicha(
  empresaId: string, ator: Pick<AtorDoPerfil, "role" | "permissoes"> | null, p: { emailAntigo?: string | null; emailNovo: string | null | undefined },
): Promise<string | null> {
  const novo = normalizarEmailLogin(p.emailNovo);
  if (!novo || novo === normalizarEmailLogin(p.emailAntigo)) return null;
  const login = await prisma.usuario.findFirst({
    where: { empresaId, email: { equals: novo, mode: "insensitive" }, role: { not: PAPEL_LOGIN_DO_APP } },
    select: { role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
  });
  if (!login) return null;
  const recusa = ator ? recusaTrocaEmailDoLogin(ator, permissoesDoUsuario(login)) : MSG_EMAIL_DO_LOGIN_SEM_PERMISSAO;
  return recusa && (recusa === MSG_LOGIN_ALEM_DO_SEU ? MSG_EMAIL_DO_PAINEL_ALEM_DO_SEU : MSG_EMAIL_DO_PAINEL);
}

/**
 * SEG-35 (varredura de segurança 18/12) — "Acesso ao app" num login que JÁ EXISTE: definir a senha (Avançado) ou gerar
 * o link de convite (que volta para quem gera, para Copiar/WhatsApp) é entrar como o dono do login. A mesma regra do
 * SEG-02: nunca num login com acessos além dos de quem faz. Bloquear, reativar e cancelar o convite seguem a mesma regra
 * (decisão de 22/12). A rota já exige Configurações › gerenciar.
 */
export async function conferirAcessoAoLoginExistente(empresaId: string, ator: Pick<AtorDoPerfil, "role" | "permissoes">, loginId: string): Promise<string | null> {
  return conferirTrocaEmailDoLogin(empresaId, ator, loginId);
}

/**
 * O perfil do login que "Acesso ao app" cria: o da ficha (da empresa, ativo, sem acessos além dos de quem libera);
 * sem perfil na ficha, null (quem chama usa o de Técnico, como antes).
 */
export async function perfilDaFichaParaLogin(empresaId: string, tecnicoId: string, ator: AtorDoPerfil): Promise<Recusa | { ok: true; perfilId: string | null }> {
  const t = await prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { perfilAcessoId: true } });
  if (!t?.perfilAcessoId) return { ok: true, perfilId: null };
  const perfil = await prisma.perfilAcesso.findFirst({ where: { id: t.perfilAcessoId, empresaId }, select: { id: true, ativo: true, permissoes: true } });
  if (!perfil) return { ok: true, perfilId: null };
  if (!perfil.ativo) return { ok: false, status: 409, erro: MSG_PERFIL_INATIVO };
  if (excede(ator, perfil.permissoes)) return { ok: false, status: 403, erro: MSG_PERFIL_ALEM_DO_SEU };
  return { ok: true, perfilId: perfil.id };
}
