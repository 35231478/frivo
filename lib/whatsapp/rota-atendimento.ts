/**
 * ATENDIMENTO WHATSAPP — o portão das rotas /api/atendimento: quem atende ou acompanha, com o módulo ligado
 * (exigirAlgumaPermissao também barra o módulo desligado). Devolve o papel da pessoa e a empresa da sessão.
 */
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import type { PermissoesCliente } from "./cliente";
import type { PermissoesOs } from "./os";
import { filtroOrcamentos, filtroOrdens } from "@/lib/escopo/proprios";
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
    escopoOrdens: filtroOrdens(u),
  };
  // E com as OS e os orçamentos (PR 4: lib/whatsapp/os.ts); o escopo "Ver só os próprios" vale aqui também
  const os: PermissoesOs = {
    verOs: pode(u.permissoes, "ordens", "visualizar", r),
    criarOs: pode(u.permissoes, "ordens", "criar", r),
    editarOs: pode(u.permissoes, "ordens", "editar", r),
    verOrcamentos: pode(u.permissoes, "orcamentos", "visualizar", r),
    criarOrcamentos: pode(u.permissoes, "orcamentos", "criar", r),
  };
  const escopo = { ordens: filtroOrdens(u), orcamentos: filtroOrcamentos(u) };
  // Importações (21/12): mandar a foto ou o PDF recebido para a fila de despesas = quem lança no Financeiro
  const importacoes = !u.somenteLeitura && pode(u.permissoes, "financeiro", "fluxoCaixa", r);
  return { erro: false as const, papel, clientes, os, escopo, importacoes, usuarioId: u.id as string, empresaId: u.empresaId as string, nome: u.name ?? "Alguém" };
}
