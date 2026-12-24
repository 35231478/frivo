import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { impactoColaborador } from "@/lib/inativacao-server";
import { definirAtivoCadastro, verificarAtivoCadastro, type ContextoItem } from "@/lib/acoes-massa/regras";

/**
 * O usuário de login do colaborador, quando Inativar ou Demitir pede para inativá-lo junto (`inativarUsuario`). A mesma
 * regra e as mesmas travas de Configurações › Usuários. Em duas partes: a conferência vem ANTES de mexer no colaborador
 * (com impedimento, nada fica pela metade) e a inativação, depois.
 */
export async function conferirLoginLigado(colaboradorId: string, pedido: unknown, ctx: ContextoItem): Promise<{ ok: true; usuarioId: string | null } | { ok: false; status: number; erro: string }> {
  if (pedido !== true) return { ok: true, usuarioId: null };
  if (!pode(ctx.permissoes, "configuracoes", "gerenciar", ctx.role)) return { ok: false, status: 403, erro: "Sem permissão para inativar usuários (Configurações › gerenciar). Fale com o administrador." };
  const impacto = await impactoColaborador(colaboradorId, ctx.empresaId);
  if (!impacto) return { ok: false, status: 404, erro: "Registro não encontrado. Atualize a página." };
  if (!impacto.usuarioVinculado) return { ok: true, usuarioId: null };
  const registro = await prisma.usuario.findUnique({ where: { id: impacto.usuarioVinculado.id } });
  const bloqueio = registro && await verificarAtivoCadastro("usuarios", registro, false, ctx);
  if (bloqueio) return { ok: false, status: 409, erro: `Usuário de login: ${bloqueio}` };
  return { ok: true, usuarioId: impacto.usuarioVinculado.id };
}

/** Inativa o usuário já conferido. null = feito (ou nada a fazer); texto = por que não deu */
export async function inativarLoginLigado(usuarioId: string | null, ctx: ContextoItem): Promise<string | null> {
  if (!usuarioId) return null;
  const r = await definirAtivoCadastro("usuarios", usuarioId, false, ctx);
  return r.ok ? null : r.motivo;
}
