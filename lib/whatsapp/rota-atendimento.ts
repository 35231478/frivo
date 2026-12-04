/**
 * ATENDIMENTO WHATSAPP — o portão das rotas /api/atendimento: quem atende ou acompanha, com o módulo ligado
 * (exigirAlgumaPermissao também barra o módulo desligado). Devolve o papel da pessoa e a empresa da sessão.
 */
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { papelNoAtendimento, type PapelAtendimento } from "./atendimento";

export async function exigirAtendimento() {
  const guard = await exigirAlgumaPermissao([["atendimento", "atender"], ["atendimento", "verTodas"]]);
  if (guard.erro) return guard;
  const u = guard.session.user!;
  const papel: PapelAtendimento = papelNoAtendimento({ id: u.id!, permissoes: u.permissoes, role: u.role });
  return { erro: false as const, papel, empresaId: u.empresaId as string, nome: u.name ?? "Alguém" };
}
