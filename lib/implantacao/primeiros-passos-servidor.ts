/** PRIMEIROS PASSOS no servidor: só conta o que existe (lib/implantacao/primeiros-passos decide o que mostrar). */
import { prisma } from "@/lib/prisma";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { pode } from "@/lib/permissoes";
import type { UsuarioDaSessao } from "@/lib/inicio/servidor";
import {
  CHAVE_PRIMEIROS_PASSOS, empresaNova, montarPrimeirosPassos, resumirPrimeirosPassos, type ContagemPrimeirosPassos, type PrimeirosPassos,
} from "@/lib/implantacao/primeiros-passos";

const preenchido = (s: string | null | undefined) => !!s?.trim();

export async function empresaComecouAgora(empresaId: string): Promise<boolean> {
  return empresaNova((await prisma.empresa.findUnique({ where: { id: empresaId }, select: { criadoEm: true } }))?.criadoEm);
}

async function contar(empresaId: string, email: string | null | undefined): Promise<ContagemPrimeirosPassos> {
  const [empresa, colaboradores, logins, orcamento, aguardandoAprovacao, os, visita, osSemVisita, concluida, osACobrar, faturaAReceber, recebida, servico, cliente] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, cnpj: true, endereco: true, cidade: true, logo: true } }),
    prisma.tecnico.findMany({ where: { empresaId, ativo: true }, orderBy: { criadoEm: "asc" }, select: { id: true, email: true, tipoEquipe: true }, take: 200 }),
    prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { email: true }, take: 200 }),
    prisma.orcamento.findFirst({ where: { empresaId }, select: { id: true } }),
    prisma.orcamento.findFirst({ where: { empresaId, status: { in: ["RASCUNHO", "ENVIADO"] } }, orderBy: { criadoEm: "asc" }, select: { id: true } }),
    prisma.ordemServico.findFirst({ where: { empresaId }, select: { id: true } }),
    prisma.atividadeOs.findFirst({ where: { empresaId, OR: [{ dataAgendada: { not: null } }, { iniciadaEm: { not: null } }] }, select: { id: true } }),
    prisma.ordemServico.findFirst({ where: { empresaId, status: { in: ["ABERTA", "AGUARDANDO_ATENDIMENTO"] }, atividades: { none: { dataAgendada: { not: null } } } }, orderBy: { criadoEm: "asc" }, select: { id: true } }),
    prisma.ordemServico.findFirst({ where: { empresaId, status: "CONCLUIDA" }, select: { id: true } }),
    prisma.ordemServico.findFirst({ where: { empresaId, status: "CONCLUIDA", contratoId: null, emGarantia: false, medicaoItens: { none: { medicao: { status: { not: "CANCELADA" } } } } }, orderBy: { criadoEm: "asc" }, select: { id: true } }),
    prisma.medicao.findFirst({ where: { empresaId, avulsa: true, status: { notIn: ["CANCELADA", "PAGO"] } }, orderBy: { criadoEm: "asc" }, select: { id: true } }),
    prisma.contaReceberRecebimento.findFirst({ where: { empresaId }, select: { id: true } }),
    prisma.servico.findFirst({ where: { empresaId }, select: { id: true } }),
    prisma.cliente.findFirst({ where: { empresaId }, select: { id: true } }),
  ]);
  const minusculo = (s: string | null) => (s ?? "").trim().toLowerCase();
  const comLogin = new Set(logins.map((u) => minusculo(u.email)));
  const eu = minusculo(email ?? null);
  const semLogin = colaboradores.find((t) => t.tipoEquipe === "CAMPO" && !comLogin.has(minusculo(t.email)));
  const faltaNaEmpresa = ([["nome", "razão social"], ["cnpj", "CNPJ"], ["endereco", "endereço"], ["cidade", "cidade"]] as const)
    .filter(([k]) => !preenchido(empresa?.[k])).map(([, r]) => r);
  return {
    dadosEmpresa: !faltaNaEmpresa.length, faltaNaEmpresa, temLogo: preenchido(empresa?.logo),
    comApp: colaboradores.some((t) => comLogin.has(minusculo(t.email))),
    semConvite: semLogin ? { id: semLogin.id } : null,
    euAtendo: !!eu && colaboradores.some((t) => minusculo(t.email) === eu),
    orcamento, temServicos: !!servico, temClientes: !!cliente, aguardandoAprovacao, osSemVisita, temOs: !!os, temVisita: !!visita, osConcluida: !!concluida, osACobrar,
    // Só depois da OS concluída: antes, a fatura da aprovação ainda pode mudar
    faturaAReceber: concluida ? faturaAReceber : null, recebeu: !!recebida,
  };
}

/** O cartão do Início para quem configura a empresa nova; null = não aparece (empresa antiga, terminou ou fechou). */
export async function carregarPrimeirosPassos(u: UsuarioDaSessao & { email?: string | null }): Promise<PrimeirosPassos | null> {
  const [nova, fechado] = await Promise.all([
    empresaComecouAgora(u.empresaId),
    prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId: u.id, chave: CHAVE_PRIMEIROS_PASSOS } }, select: { id: true } }),
  ]);
  if (!nova || fechado) return null;
  const [c, desligados] = await Promise.all([contar(u.empresaId, u.email), modulosDesligados(u.empresaId)]);
  const podeAqui = (m: string, a: string) => pode(u.permissoes, m, a as never, u.role ?? undefined);
  return resumirPrimeirosPassos(montarPrimeirosPassos(c, {
    equipe: podeAqui("equipes", "gerenciar"),
    acesso: podeAqui("configuracoes", "gerenciar"),
    orcamentos: empresaTemModulo(desligados, "orcamentos") && podeAqui("orcamentos", "criar"),
    ordens: podeAqui("ordens", "criar"),
    clientes: podeAqui("clientes", "criar"),
    financeiro: empresaTemModulo(desligados, "financeiro") && podeAqui("financeiro", "contasReceber"),
    faturas: podeAqui("financeiro", "medicoes"),
  }));
}
