/**
 * PMOC PR C (C1) — a guarda das rotas de PMOC do portal: a sessão do contato (sem troca de senha pendente) e a permissão
 * "Ver documentos (PMOC, ART, contratos)". Devolve a empresa e o cliente da sessão: toda consulta filtra pelos dois.
 * Acessos por local (#607): devolve também o contato (papel e locais) e `locais` (null = todos os locais do cliente):
 * o plano, a ART, o laudo e o contrato de outro local dão 404 ao Usuário de local.
 */
import { NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { locaisDoContato, type ContatoComLocais } from "@/lib/portal/escopo-local";

export async function guardaPortalDocumentos(
  /** O módulo da empresa que a rota pede além do portal (rodada 3, PR 3: o relatório do contrato pede "contratos") */
  modulo: "pmoc" | "contratos" = "pmoc",
): Promise<{ resposta: Response } | {
  resposta: null; empresaId: string; clienteId: string; permissoes: Record<string, boolean>; contato: ContatoComLocais; locais: string[] | null;
}> {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return { resposta: NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 }) };
  if (sessao.user.trocarSenha) return { resposta: NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 }) };
  if (!sessao.user.permissoes?.verDocumentos) return { resposta: NextResponse.json({ erro: "Sem permissão para ver os documentos. Fale com a empresa." }, { status: 403 }) };
  // Loja de Módulos: o portal e o módulo da rota (o PMOC para as rotas do plano) ligados na empresa do contato
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId, modulo);
  if (semModulo) return { resposta: semModulo };
  const contato: ContatoComLocais = { papel: sessao.user.papel ?? null, locais: sessao.user.locais ?? [] };
  return {
    resposta: null, empresaId: sessao.user.empresaId, clienteId: sessao.user.clienteId, permissoes: sessao.user.permissoes ?? {},
    contato, locais: locaisDoContato(contato),
  };
}
