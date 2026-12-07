/**
 * Modo TÉCNICO (app de campo): quem é "técnico puro" cai direto em "Meu dia" e só vê a navegação
 * mínima (Meu dia · Agenda · Perfil). Arquivo puro (sem Node/Prisma): roda no middleware (Edge).
 *
 * Técnico puro = não é administrador E as permissões dele cabem no perfil padrão de Técnico
 * (OS, equipamentos, calendário, checklist de veículo, QR) E vê OS. Quem tem qualquer permissão a
 * mais (supervisor, financeiro, perfil personalizado com algo além) continua no sistema inteiro.
 * O modo só liga se o usuário está LIGADO a um técnico (mesmo e-mail no cadastro de Técnicos —
 * `tecnicoId` gravado na sessão no login): sem o vínculo não haveria "minhas OS" para mostrar, então
 * ele segue no sistema como antes (nada quebra para quem ainda não foi ligado).
 */
import { PRESETS, permissoesExcedentes, pode, type Permissoes } from "@/lib/permissoes";

export const ROTA_TECNICO = "/tecnico";

/** Permissões que cabem no app de campo além do perfil padrão de Técnico (não tiram ninguém do modo técnico). */
export const PERMISSOES_DE_CAMPO: readonly string[] = ["estoque.contar"];

export function ehTecnicoPuro(role: string | null | undefined, permissoes: Permissoes | null | undefined): boolean {
  if (role === "ADMIN" || role === "SUPER_ADMIN") return false;
  // O papel TECNICO é, por si só, app de campo: o painel fica travado para ele, independentemente do
  // perfil (quem libera o acesso de um colaborador cria um usuário TECNICO ligado a ele).
  if (role === "TECNICO") return true;
  if (!pode(permissoes, "ordens", "visualizar", role ?? undefined)) return false;
  // Contar estoque (ESTOQUE-CONTAGEM) é tarefa de campo: não tira o técnico do app
  return permissoesExcedentes(PRESETS.TECNICO, permissoes).filter((p) => !PERMISSOES_DE_CAMPO.includes(p)).length === 0;
}

/** O técnico do app não troca o próprio e-mail de login (o vínculo com as OS dele é por esse e-mail) */
export const MSG_EMAIL_DO_TECNICO = "O e-mail de login é trocado pelo escritório, na ficha do colaborador.";

export interface UsuarioModo { role?: string | null; permissoes?: Permissoes | null; tecnicoId?: string | null }

/**
 * Está no modo técnico dedicado? O papel TECNICO está SEMPRE no app (mesmo sem vínculo — nesse caso
 * não vê OS nenhuma, ver filtroEscopo). Compat: quem é "técnico puro" por permissão só entra no modo
 * quando está ligado a um técnico (mesmo e-mail no cadastro), para ter "minhas OS" o que mostrar.
 */
export function emModoTecnico(u: UsuarioModo | null | undefined): boolean {
  if (!u) return false;
  if (u.role === "TECNICO") return true;
  return !!u.tecnicoId && ehTecnicoPuro(u.role, u.permissoes);
}

/** Rotas de tela que o técnico puro usa fora do app (o resto do sistema leva para "Meu dia"). "/inicio" decide a
 * tela inicial (Meu dia ou Agenda, lib/inicio) e já leva ao app. */
const LIBERADAS = ["/tecnico", "/inicio", "/veiculos/checklist", "/estoque/contagens", "/sem-permissao", "/offline", "/instalar", "/sessao-encerrada"];

const dentro = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/**
 * Para onde vai o técnico puro que abriu `pathname` (null = pode ficar). API não passa por aqui
 * (cada rota confere a própria permissão e o escopo do técnico).
 * Link antigo de execução (/ordens/<os>/atividades/<atividade>/executar) abre a mesma atividade no app.
 */
export function destinoModoTecnico(pathname: string): string | null {
  if (pathname.startsWith("/api/")) return null;
  if (LIBERADAS.some((b) => dentro(pathname, b))) return null;
  const exec = /^\/ordens\/([^/]+)\/atividades\/([^/]+)\/executar\/?$/.exec(pathname);
  if (exec) return `${ROTA_TECNICO}?ver=os&a=${encodeURIComponent(exec[2])}`;
  // G12: área do escritório → app do técnico COM aviso (a raiz é só a entrada do app, sem aviso)
  return pathname === "/" ? ROTA_TECNICO : `${ROTA_TECNICO}?aviso=restrito`;
}

/**
 * O destino do middleware com o endereço pedido (`de`), quando é a área do escritório: o portão lê só o cookie, e o
 * cookie pode ser de antes de a pessoa ganhar acesso ao escritório (deixou de ser técnico puro). Com `de`, o app
 * confere a sessão de agora e devolve a pessoa ao endereço (lib/tecnico/retorno-escritorio), sem sair e entrar.
 */
export function destinoModoTecnicoComRetorno(pathname: string, busca = ""): string | null {
  const destino = destinoModoTecnico(pathname);
  if (!destino || !destino.endsWith("aviso=restrito")) return destino;
  const de = `${pathname}${busca}`;
  return de.length > 512 ? destino : `${destino}&de=${encodeURIComponent(de)}`;
}
