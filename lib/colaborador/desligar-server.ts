/**
 * Inativar ou demitir o colaborador, com a opção de inativar junto o usuário de login dele: a mesma regra e as mesmas
 * travas de Configurações › Usuários, conferidas ANTES de mexer no colaborador (nada pela metade).
 */
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { definirAtivoCadastro, inativarColaborador, statusHttp, verificarAtivoCadastro } from "@/lib/acoes-massa/regras";
import { impactoColaborador } from "@/lib/inativacao-server";

type Contexto = Parameters<typeof inativarColaborador>[1];
export type Desligamento = { ok: true; usuarioInativado: boolean; aviso?: string } | { ok: false; status: number; erro: string };

export async function desligarColaborador(id: string, ctx: Contexto, o: { inativarUsuario: boolean; /** Já inativo (o demitir de um inativo): só o usuário */ jaInativo?: boolean }): Promise<Desligamento> {
  let usuarioId: string | null = null;
  if (o.inativarUsuario) {
    if (!pode(ctx.permissoes, "configuracoes", "gerenciar", ctx.role)) return { ok: false, status: 403, erro: "Sem permissão para inativar usuários (Configurações › gerenciar)." };
    const impacto = await impactoColaborador(id, ctx.empresaId);
    if (!impacto) return { ok: false, status: 404, erro: "Registro não encontrado. Atualize a página." };
    if (impacto.usuarioVinculado) {
      const registro = await prisma.usuario.findUnique({ where: { id: impacto.usuarioVinculado.id } });
      const bloqueio = registro && await verificarAtivoCadastro("usuarios", registro, false, ctx);
      if (bloqueio) return { ok: false, status: 409, erro: `Usuário de login: ${bloqueio}` };
      usuarioId = impacto.usuarioVinculado.id;
    }
  }
  // Mesma regra da ação em massa (lib/acoes-massa/regras.ts)
  if (!o.jaInativo) {
    const r = await inativarColaborador(id, ctx);
    if (!r.ok) return { ok: false, status: statusHttp(r), erro: r.codigo === "nao_encontrado" ? "Não encontrado" : r.motivo };
  }
  if (usuarioId) {
    const ru = await definirAtivoCadastro("usuarios", usuarioId, false, ctx);
    if (!ru.ok) return { ok: true, usuarioInativado: false, aviso: `Colaborador inativado, mas o usuário não: ${ru.motivo}` };
  }
  return { ok: true, usuarioInativado: !!usuarioId };
}
