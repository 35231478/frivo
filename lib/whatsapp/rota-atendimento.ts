/**
 * ATENDIMENTO WHATSAPP — o portão das rotas /api/atendimento: quem atende ou acompanha, com o módulo ligado
 * (exigirAlgumaPermissao também barra o módulo desligado). Devolve o papel da pessoa e a empresa da sessão.
 */
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import type { PermissoesCliente } from "./cliente";
import { papelNoAtendimento, type PapelAtendimento } from "./atendimento";

export async function exigirAtendimento() {
  const guard = await exigirAlgumaPermissao([["atendimento", "atender"], ["atendimento", "verTodas"]]);
  if (guard.erro) return guard;
  const u = guard.session.user!;
  const papel: PapelAtendimento = papelNoAtendimento({ id: u.id!, permissoes: u.permissoes, role: u.role });
  const r = u.role ?? undefined;
  // O que a pessoa pode com os CLIENTES (núcleo): o painel do cliente da conversa (lib/whatsapp/cliente.ts)
  const clientes: PermissoesCliente = {
    verClientes: pode(u.permissoes, "clientes", "visualizar", r),
    criarClientes: pode(u.permissoes, "clientes", "criar", r),
    editarClientes: pode(u.permissoes, "clientes", "editar", r),
    verOrdens: pode(u.permissoes, "ordens", "visualizar", r),
  };
  return { erro: false as const, papel, clientes, empresaId: u.empresaId as string, nome: u.name ?? "Alguém" };
}
