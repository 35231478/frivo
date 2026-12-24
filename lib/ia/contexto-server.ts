import { auth } from "@/lib/auth";
import { modulosDesligados } from "@/lib/modulos/servidor";
import type { Permissoes } from "@/lib/permissoes";
import type { ContextoIA } from "@/lib/ia/base";

/**
 * O contexto do Frivo IA a partir da SESSÃO do servidor: empresa, pessoa, permissões, perfil e os módulos desligados.
 * O corpo do pedido nunca informa nada disso. Usado pelo chat (app/api/ia/chat) e pelo Confirmar (app/api/ia/acoes).
 */
export async function contextoDaSessao(): Promise<ContextoIA | null> {
  const session = await auth();
  if (!session?.user) return null;
  const u = session.user;
  return { empresaId: u.empresaId, usuarioId: u.id, permissoes: (u.permissoes ?? {}) as Permissoes, role: u.role, tecnicoId: u.tecnicoId ?? null, desligados: await modulosDesligados(u.empresaId) };
}
