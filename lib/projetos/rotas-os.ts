/**
 * PROJETOS (O-1, PR B) — o que as rotas das OS da obra exigem: a ação de Projetos E a ação de OS (gerar cria OS,
 * reagendar edita, cancelar exclui), e quem age (a trilha e a permissão de cancelar OS).
 */
import type { Session } from "next-auth";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Acao } from "@/lib/permissoes";
import { filtroOrdens } from "@/lib/escopo/proprios";
import type { AtorObra } from "@/lib/projetos/os-server";

export async function exigirObraEOs(acaoProjeto: Acao, acaoOs: Acao | null) {
  const a = await exigirPermissao("projetos", acaoProjeto);
  if (a.erro || !acaoOs) return a;
  return exigirPermissao("ordens", acaoOs);
}

export const atorDa = (s: Session): AtorObra => ({
  empresaId: s.user!.empresaId, usuarioId: s.user!.id!, usuarioNome: s.user!.name || "Usuário",
  podeCancelarOs: pode(s.user!.permissoes, "ordens", "excluir", s.user!.role),
  escopoOrdens: filtroOrdens(s.user),
});
