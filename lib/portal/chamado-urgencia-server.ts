/**
 * PORTAL – RODADA 2 (B+C), o servidor: os tipos de problema e os motivos de urgência da empresa (os padrões nascem na
 * 1ª leitura de quem nunca teve nenhum), o "Completar com a lista padrão" e o prazo do contrato que o cliente vê.
 * Quem excluiu todos fica com a lista vazia.
 * Nada aqui altera o que a empresa já cadastrou: só cria o que falta, e só quando não há nada ou quando ela pede.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { regrasDoContrato, jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { regraDaPrioridade, rotuloDaJornada, textoDaRegra } from "@/lib/atendimento/prazo";
import { contratosVigentesDoCliente } from "@/lib/contratos/contrato-do-chamado-server";
import { contratoDoAtendimento } from "@/lib/contratos/contrato-do-chamado";
import { chaveHojeBR } from "@/lib/fuso";
import { tipoDoGrupo } from "@/lib/auditoria/trilha";
import { acaoDeExcluir, grupoDoCadastro } from "@/lib/auditoria/cadastro";
import { CADASTROS } from "@/lib/cadastros/registro";
import {
  MOTIVOS_URGENCIA_PADRAO, PRIORIDADE_DA_URGENCIA, TIPOS_PROBLEMA_PADRAO, URGENCIAS, tipoOsPelaPista, tiposPadraoQueFaltam,
  type NivelMotivo, type UrgenciaCliente,
} from "./chamado-urgencia";

export interface TipoProblemaPortal { id: string; nome: string; urgenciaSugerida: UrgenciaCliente | null }
export interface MotivoUrgenciaPortal { id: string; nome: string; nivel: NivelMotivo }

type Db = Prisma.TransactionClient;
/** Caçada PC5-10: a tabela não tem chave por nome; duas leituras (ou dois cliques) ao mesmo tempo criavam a lista em dobro */
const travarTipos = (tx: Db, empresaId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tipos-problema:${empresaId}`}))`;

/** Cria os tipos padrão que faltam (todos, para quem não tem nenhum), com o tipo de OS achado pelo nome. Devolve quantos criou. */
async function criarTiposPadrao(db: Db, empresaId: string, faltam: typeof TIPOS_PROBLEMA_PADRAO, ordemInicial: number) {
  if (!faltam.length) return 0;
  const tiposOs = await db.tipoOs.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
  const r = await db.tipoProblema.createMany({
    data: faltam.map((t, i) => ({
      empresaId, nome: t.nome, urgenciaSugerida: t.urgencia, tipoOsId: tipoOsPelaPista(t.tipoOs, tiposOs), ordem: ordemInicial + i,
    })),
  });
  return r.count;
}

/** A empresa já excluiu um registro desta lista (fica no histórico de Configurações): vazia, a lista está assim por escolha */
async function jaExcluiu(empresaId: string, entidade: "tipos-problema" | "motivos-urgencia"): Promise<boolean> {
  const acao = acaoDeExcluir(CADASTROS[entidade]);
  return !!(await prisma.empresaEvento.findFirst({
    where: { empresaId, tipo: tipoDoGrupo(grupoDoCadastro(entidade)), detalhe: { startsWith: acao } }, select: { id: true },
  }));
}

/** A 1ª leitura de quem não tem NENHUM tipo (nem inativo) nem excluiu algum cria a lista padrão de climatização */
export async function garantirTiposProblema(empresaId: string) {
  if (await prisma.tipoProblema.count({ where: { empresaId } }) || await jaExcluiu(empresaId, "tipos-problema")) return;
  await prisma.$transaction(async (tx) => {
    await travarTipos(tx, empresaId);
    if (await tx.tipoProblema.count({ where: { empresaId } })) return;
    await criarTiposPadrao(tx, empresaId, TIPOS_PROBLEMA_PADRAO, 1);
  });
}

/** Os tipos ativos, na ordem da lista (ordem e nome) */
export async function tiposProblemaDaEmpresa(empresaId: string): Promise<TipoProblemaPortal[]> {
  await garantirTiposProblema(empresaId);
  const linhas = await prisma.tipoProblema.findMany({
    where: { empresaId, ativo: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true, urgenciaSugerida: true },
  });
  return linhas.map((t) => ({ ...t, urgenciaSugerida: (URGENCIAS as readonly string[]).includes(t.urgenciaSugerida ?? "") ? (t.urgenciaSugerida as UrgenciaCliente) : null }));
}

/**
 * "Completar com a lista padrão" (Configurações › Portal): cria só os tipos padrão que a empresa ainda não tem (pelo
 * nome; os inativos contam como "tem"), depois dos que ela já tem. Os existentes não mudam.
 */
export async function completarTiposPadrao(empresaId: string): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await travarTipos(tx, empresaId);
    const existentes = await tx.tipoProblema.findMany({ where: { empresaId }, select: { nome: true, ordem: true } });
    const maior = existentes.reduce((m, t) => Math.max(m, t.ordem), 0);
    return criarTiposPadrao(tx, empresaId, tiposPadraoQueFaltam(existentes), maior + 1);
  });
}

/** Os motivos de urgência; a 1ª leitura de quem não tem nenhum nem excluiu algum cria os padrões */
export async function motivosUrgenciaDaEmpresa(empresaId: string): Promise<MotivoUrgenciaPortal[]> {
  if (!(await prisma.motivoUrgencia.count({ where: { empresaId } })) && !(await jaExcluiu(empresaId, "motivos-urgencia"))) {
    await prisma.motivoUrgencia.createMany({ data: MOTIVOS_URGENCIA_PADRAO.map((m, i) => ({ empresaId, ...m, ordem: i + 1 })), skipDuplicates: true });
  }
  const linhas = await prisma.motivoUrgencia.findMany({
    where: { empresaId, ativo: true, nivel: { in: ["URGENTE", "CRITICO"] } }, orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { id: true, nome: true, nivel: true },
  });
  return linhas.map((m) => ({ ...m, nivel: m.nivel as NivelMotivo }));
}

/** O prazo que vale para cada urgência num local: o contrato (número) e o texto da promessa, ou null sem promessa */
export interface PrazoDoLocal { contrato: string; prazos: Partial<Record<UrgenciaCliente, string>> }

/**
 * O prazo do contrato que o cliente vê no formulário, por local ("" = sem local escolhido). Só quando o contrato do
 * local é um só (a regra de lib/contratos/contrato-do-chamado: "travado"): com mais de um, quem decide é o escritório
 * no aceite, e o portal não promete um prazo que pode não valer.
 */
export async function prazosDoChamadoPortal(empresaId: string, clienteId: string, unidadeIds: readonly string[]): Promise<Record<string, PrazoDoLocal>> {
  const porLocal: Record<string, PrazoDoLocal> = {};
  const regrasCache = new Map<string, Awaited<ReturnType<typeof regrasDoContrato>>>();
  let horario: string | null = null;
  const hoje = chaveHojeBR();
  const contratos = await contratosVigentesDoCliente(empresaId, clienteId, prisma, hoje);
  if (!contratos.length) return porLocal;
  for (const unidadeId of ["", ...unidadeIds]) {
    const c = contratoDoAtendimento(contratos, unidadeId || null, hoje);
    if (c.modo !== "travado" || !c.contratoId) continue;
    if (!regrasCache.has(c.contratoId)) regrasCache.set(c.contratoId, await regrasDoContrato(prisma, c.contratoId));
    const regras = regrasCache.get(c.contratoId)!;
    const prazos: PrazoDoLocal["prazos"] = {};
    for (const u of URGENCIAS) {
      const r = regraDaPrioridade(regras, PRIORIDADE_DA_URGENCIA[u]);
      if (!r) continue;
      if (r.soHorarioComercial && horario === null) horario = rotuloDaJornada(await jornadaDaEmpresa(prisma, empresaId));
      const texto = textoDaRegra(r, horario ?? "");
      if (texto) prazos[u] = texto;
    }
    if (Object.keys(prazos).length) porLocal[unidadeId] = { contrato: c.opcoes[0].numero, prazos };
  }
  return porLocal;
}
