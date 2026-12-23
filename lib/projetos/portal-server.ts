/**
 * PROJETOS / OBRAS (O-5, PR B) — as obras no PORTAL DO CLIENTE. O contato vê só as obras do cliente dele, da empresa
 * dele, com o módulo Projetos ligado, e só o que as permissões do portal já liberam:
 *  - as obras, a situação, o avanço, as etapas e as OS: "Ver histórico de OS";
 *  - os documentos marcados como visíveis ao cliente: "Ver documentos";
 *  - as medições (o boletim): "Ver financeiro"; os valores só com "Ver valores"; a aprovação pelo boletim só com
 *    "Aprovar faturas" (sem ela, o PDF do boletim);
 *  - o relatório geral: o mesmo do link, sem as medições para quem não vê o financeiro e os valores.
 * A obra em orçamento, a cancelada e a inativa não aparecem. Nunca custos.
 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { temModulo } from "@/lib/modulos/servidor";
import { chaveDiaBR } from "@/lib/fuso";
import { avancoDosProjetos } from "@/lib/projetos/servidor";
import { dataISO, hojeISO, labelSituacao, labelTipoDocumento, prazoDaObra, textoPrazo, type TipoDocumento } from "@/lib/projetos/regras";
import { caminhoPublicoMedicao, LABEL_SITUACAO_MEDICAO, textoPeriodo, tituloMedicao, type SituacaoMedicao } from "@/lib/projetos/medicao";
import { carregarRelatorio } from "@/lib/projetos/relatorio-server";
import { exigirPortalNaApi, modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";
import { escopoDoLocal, type ContatoComLocais } from "@/lib/portal/escopo-local";

/** As situações da obra que o cliente vê no portal (a em orçamento e a cancelada, não) */
export const SITUACOES_NO_PORTAL = ["APROVADO", "EM_EXECUCAO", "PAUSADO", "ENTREGUE", "ENCERRADO"] as const;
export const PROXIMAS_OS_NO_PORTAL = 5;

/** O contato: a sessão do portal serve direto (com o papel e os locais do Usuário de local, #607) */
export interface AcessoPortal extends ContatoComLocais { empresaId: string; clienteId: string; permissoes: Record<string, boolean> }

const pode = (a: AcessoPortal, chave: string) => !!a.permissoes?.[chave];
// Acessos por local (#607): o Usuário de local só vê as obras dos locais dele (a obra sem local, não)
const filtroObras = (a: AcessoPortal) => ({ empresaId: a.empresaId, clienteId: a.clienteId, ativo: true, situacao: { in: [...SITUACOES_NO_PORTAL] }, ...escopoDoLocal(a) });

/** O contato vê obras no portal? (Ver histórico de OS, o módulo ligado e ao menos uma obra visível) */
export async function temObrasNoPortal(a: AcessoPortal): Promise<boolean> {
  if (!pode(a, "verOS")) return false;
  if (!(await temModulo(a.empresaId, "projetos").catch(() => false))) return false;
  return (await prisma.projeto.count({ where: filtroObras(a) })) > 0;
}

/** A lista de obras do cliente no portal: número, título, local, situação, avanço e prazo */
export async function obrasDoPortal(a: AcessoPortal, agora = new Date()) {
  if (!pode(a, "verOS") || !(await temModulo(a.empresaId, "projetos").catch(() => false))) return null;
  const obras = await prisma.projeto.findMany({
    where: filtroObras(a), orderBy: [{ dataInicio: "desc" }, { criadoEm: "desc" }],
    select: { id: true, numero: true, titulo: true, situacao: true, dataInicio: true, dataFim: true, dataEntrega: true, avancoManual: true, unidade: { select: { nome: true } } },
  });
  const avanco = await avancoDosProjetos(obras);
  const hoje = hojeISO(agora);
  return obras.map((o) => {
    const datas = { situacao: o.situacao, dataInicio: dataISO(o.dataInicio), dataFim: dataISO(o.dataFim), dataEntrega: dataISO(o.dataEntrega) };
    const pz = prazoDaObra(datas, hoje);
    return {
      id: o.id, numero: o.numero, titulo: o.titulo, local: o.unidade?.nome ?? null, situacao: labelSituacao(o.situacao),
      avanco: avanco.get(o.id) ?? 0, avancoEsperado: pz.avancoEsperado, prazo: textoPrazo(pz, datas.dataFim), atrasada: pz.estado === "ATRASADA",
    };
  });
}
export type ObraNoPortal = NonNullable<Awaited<ReturnType<typeof obrasDoPortal>>>[number];

/** A obra no portal (null = não é do cliente, não está visível ou sem permissão) */
export async function obraDoPortal(a: AcessoPortal, projetoId: string, origem: string | null, agora = new Date()) {
  if (!pode(a, "verOS") || !(await temModulo(a.empresaId, "projetos").catch(() => false))) return null;
  const p = await prisma.projeto.findFirst({ where: { id: projetoId, ...filtroObras(a) }, select: { id: true } });
  if (!p) return null;
  // Loja de Módulos: Financeiro desligado = as medições da obra somem do portal (o boletim público continua pelo link)
  const verFinanceiro = pode(a, "verFinanceiro") && (await temModulo(a.empresaId, "financeiro")), verValores = pode(a, "verValores");
  const relatorio = (await carregarRelatorio({ empresaId: a.empresaId, projetoId }, origem, { de: null, ate: null }, agora, { semFinanceiro: true }))!;
  const hoje = chaveDiaBR(agora);
  const proximas = relatorio.os.filter((o) => !o.concluida && o.status !== "CANCELADA" && (!o.data || o.data >= hoje)).slice(0, PROXIMAS_OS_NO_PORTAL);
  const [documentos, medicoes] = await Promise.all([
    pode(a, "verDocumentos") ? prisma.projetoDocumento.findMany({
      where: { empresaId: a.empresaId, projetoId, ativo: true, visivelCliente: true }, orderBy: { criadoEm: "desc" },
      select: { id: true, tipo: true, descricao: true, arquivoNome: true, arquivoTamanho: true, criadoEm: true },
    }) : Promise.resolve(null),
    verFinanceiro ? prisma.projetoMedicao.findMany({
      where: { empresaId: a.empresaId, projetoId, situacao: { notIn: ["RASCUNHO", "CANCELADA"] } }, orderBy: { numero: "desc" },
      select: { numero: true, situacao: true, periodoInicio: true, periodoFim: true, valorLiquido: true, tokenPublico: true },
    }) : Promise.resolve(null),
  ]);
  const aprova = pode(a, "aprovarMedicoes");
  return {
    relatorio, proximas,
    documentos: documentos?.map((d) => ({
      id: d.id, tipo: labelTipoDocumento(d.tipo as TipoDocumento), nome: d.descricao || d.arquivoNome, arquivo: d.arquivoNome, tamanho: d.arquivoTamanho,
      data: chaveDiaBR(d.criadoEm), href: `/api/portal/obras/${projetoId}/documentos/${d.id}`,
    })) ?? null,
    medicoes: medicoes?.map((m) => {
      const aguardando = m.situacao === "ENVIADA";
      return {
        titulo: tituloMedicao(m.numero), periodo: textoPeriodo(dataISO(m.periodoInicio)!, dataISO(m.periodoFim)!),
        situacao: LABEL_SITUACAO_MEDICAO[m.situacao as SituacaoMedicao] ?? m.situacao, aguardando,
        valor: verValores ? Number(m.valorLiquido) : null,
        // Quem aprova abre o boletim com a aprovação; os demais, o PDF do boletim
        href: aguardando && aprova ? caminhoPublicoMedicao(m.tokenPublico) : `${caminhoPublicoMedicao(m.tokenPublico)}/pdf`,
        aprovar: aguardando && aprova,
      };
    }) ?? null,
    relatorioPdf: `/api/portal/obras/${projetoId}/relatorio`,
  };
}
export type ObraDetalhePortal = NonNullable<Awaited<ReturnType<typeof obraDoPortal>>>;

/** As medições e o recebido no PDF do relatório do portal: a opção da obra e as permissões Ver financeiro e Ver valores */
export const portalVeFinanceiroDoRelatorio = (a: AcessoPortal) => pode(a, "verFinanceiro") && pode(a, "verValores");

/** A guarda das rotas de obra do portal: a sessão do contato (sem troca de senha pendente) */
export async function guardaPortalObras(): Promise<{ resposta: Response } | { resposta: null; acesso: AcessoPortal }> {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return { resposta: NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 }) };
  if (sessao.user.trocarSenha) return { resposta: NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 }) };
  // Loja de Módulos: portal desligado pela empresa = 403 com o módulo (Projetos desligado já esconde a obra: null → 404)
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return { resposta: semModulo };
  // As permissões efetivas: a do módulo desligado (o financeiro no PDF do relatório) vale false
  const permissoes = permissoesComModulos(sessao.user.permissoes, await modulosDoPortal(sessao.user.empresaId));
  return { resposta: null, acesso: { empresaId: sessao.user.empresaId, clienteId: sessao.user.clienteId, permissoes, papel: sessao.user.papel ?? null, locais: sessao.user.locais ?? [] } };
}

/** O arquivo de um documento visível ao cliente, de uma obra visível no portal (null = não pode) */
export async function documentoDoPortal(a: AcessoPortal, projetoId: string, documentoId: string) {
  if (!pode(a, "verOS") || !pode(a, "verDocumentos")) return null;
  if (!(await temModulo(a.empresaId, "projetos").catch(() => false))) return null;
  const d = await prisma.projetoDocumento.findFirst({
    where: { id: documentoId, projetoId, empresaId: a.empresaId, ativo: true, visivelCliente: true, projeto: filtroObras(a) },
    select: { conteudo: true, chaveArquivo: true, arquivoTipo: true, arquivoNome: true, arquivoTamanho: true },
  });
  return d ? { conteudo: d.conteudo, chaveArquivo: d.chaveArquivo, tipo: d.arquivoTipo, nome: d.arquivoNome, tamanho: d.arquivoTamanho } : null;
}
