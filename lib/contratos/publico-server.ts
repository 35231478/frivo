import { prisma } from "@/lib/prisma";
import { contratoEhPublico, type ContratoPublicoEntrada, type OrgaoNoDocumento } from "@/lib/contratos/publico";

/** O cliente é órgão público, ou o contrato nasceu de uma licitação ganha (o Sistema S licita e não é órgão público) */
export async function publicoPeloCadastro(empresaId: string, contratoId: string, cliente: { orgaoPublico: boolean }): Promise<boolean> {
  if (cliente.orgaoPublico) return true;
  return !!(await prisma.licitacao.findFirst({ where: { empresaId, contratoId }, select: { id: true } }));
}

/**
 * O contrato é com órgão público ou Sistema S? Vale o que a pessoa marcou no contrato; sem marca, o cadastro. O contrato
 * particular não ganha nada na tela.
 */
export async function contratoPublico(empresaId: string, contratoId: string, cliente: { orgaoPublico: boolean }): Promise<boolean> {
  const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { contratoPublico: true } });
  return contratoEhPublico(c?.contratoPublico, c?.contratoPublico == null && (await publicoPeloCadastro(empresaId, contratoId, cliente)));
}

export class ErroContratoPublico extends Error {
  constructor(public campo: "fiscalContatoId" | "gestorContatoId", mensagem: string) { super(mensagem); }
}

/** O bloco "Contrato público" pronto para gravar: o fiscal e o gestor têm de ser contatos deste cliente */
export async function publicoParaGravar(empresaId: string, clienteId: string, p: ContratoPublicoEntrada) {
  const ids = [p.fiscalContatoId, p.gestorContatoId].filter((x): x is string => !!x);
  if (ids.length) {
    const doCliente = new Set((await prisma.contatoCliente.findMany({ where: { empresaId, clienteId, id: { in: ids } }, select: { id: true } })).map((x) => x.id));
    for (const campo of ["fiscalContatoId", "gestorContatoId"] as const) {
      if (p[campo] && !doCliente.has(p[campo]!)) throw new ErroContratoPublico(campo, "Contato não encontrado neste cliente. Escolha outro.");
    }
  }
  // Desligado, os prazos do contrato público não ficam valendo escondidos. Com um deles, o contrato fica marcado: não
  // deixa de valer se o cadastro do cliente mudar
  const desligado = p.contratoPublico === false;
  const reajusteDataBase = desligado || !p.reajusteDataBase ? null : new Date(`${p.reajusteDataBase}T00:00:00.000Z`);
  const vencimentoDoAteste = !desligado && p.vencimentoDoAteste;
  return { ...p, contratoPublico: p.contratoPublico ?? (reajusteDataBase || vencimentoDoAteste ? true : null), reajusteDataBase, vencimentoDoAteste };
}
export type ContratoPublicoGravar = Awaited<ReturnType<typeof publicoParaGravar>>;

/** O nome (e a matrícula) do fiscal ou do gestor */
export const SELECT_CONTATO_ORGAO = { id: true, nome: true, cargo: true, matricula: true } as const;
export const nomeComMatricula = (c: { nome: string; matricula?: string | null } | null | undefined): string | null =>
  c ? `${c.nome}${c.matricula?.trim() ? `, matrícula ${c.matricula.trim()}` : ""}` : null;

/** O contrato e o processo do órgão no documento da fatura, com o fiscal que confere. null = particular ou nada preenchido */
export async function orgaoDaFatura(empresaId: string, contratoId: string | null): Promise<(OrgaoNoDocumento & { fiscalNome: string | null }) | null> {
  if (!contratoId) return null;
  const c = await prisma.contrato.findFirst({
    where: { id: contratoId, empresaId }, select: { contratoPublico: true, numeroOrgao: true, processoOrgao: true, fiscal: { select: SELECT_CONTATO_ORGAO } },
  });
  if (!c || c.contratoPublico === false || !(c.numeroOrgao || c.processoOrgao || c.fiscal)) return null;
  return { numero: c.numeroOrgao, processo: c.processoOrgao, fiscal: nomeComMatricula(c.fiscal), fiscalNome: c.fiscal?.nome ?? null };
}
