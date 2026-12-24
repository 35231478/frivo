/**
 * O QUE O PLANO DA EMPRESA PERMITE — um lugar só para os recursos (Frivo IA, Licitações), as vagas (técnicos e
 * usuários de escritório) e o uso da IA durante o teste grátis.
 *
 * Sem assinatura ou isenta: nada muda (como antes desta leva). Com assinatura, vale o plano dela (no teste, o plano do
 * teste). Os números e os recursos vêm do cadastro do plano no painel do dono do Frivo: nada fica fixo aqui.
 *
 * O limite nunca tira ninguém: quem já está cadastrado continua (a empresa que passou do limite, por troca de plano ou
 * por cadastro anterior, segue usando), as OS em andamento seguem. Só o cadastro NOVO acima do limite é recusado,
 * com o aviso e o caminho para mudar de plano.
 */
import { cobrancaLigada } from "@/lib/assinatura/ligada";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { IA_AUTOMATICA_NO_TESTE, ORIGENS_AUTOMATICAS_NO_TESTE, faseIaNoTeste, msgIaTesteAcabou, msgIaTesteAviso, type FaseIaNoTeste } from "@/lib/assinatura/regras";

type Db = Prisma.TransactionClient | typeof prisma;

export interface PlanoDaEmpresa {
  situacao: string;
  criadoEm: Date;
  testeDesde: Date | null;
  testeAte: Date | null;
  primeiroPagamentoEm: Date | null;
  plano: {
    nome: string;
    limiteTecnicos: number | null;
    limiteUsuariosEscritorio: number | null;
    frivoIa: boolean;
    licitacoes: boolean;
    limiteIaTeste: number | null;
  };
}

/** O plano que vale para a empresa; null = sem restrição (cobrança desligada, sem assinatura, isenta ou sem plano). */
export async function planoDaEmpresa(empresaId: string, db: Db = prisma): Promise<PlanoDaEmpresa | null> {
  if (!cobrancaLigada()) return null;
  const a = await db.assinaturaFrivo.findUnique({
    where: { empresaId },
    select: {
      situacao: true, criadoEm: true, testeDesde: true, testeAte: true, primeiroPagamentoEm: true,
      plano: { select: { nome: true, limiteTecnicos: true, limiteUsuariosEscritorio: true, frivoIa: true, licitacoes: true, limiteIaTeste: true } },
    },
  });
  if (!a || a.situacao === "ISENTA" || !a.plano) return null;
  return a as PlanoDaEmpresa;
}

/* ───────────────────────── Recursos ───────────────────────── */

/** Os módulos do catálogo que dependem do plano (o id do módulo → o campo do plano). */
export const MODULOS_DO_PLANO = { frivoIa: "frivoIa", licitacoes: "licitacoes" } as const;

/** Os módulos que o plano NÃO inclui (ficam desligados para a empresa, mesmo que alguém os ligue). */
export function modulosForaDoPlano(p: PlanoDaEmpresa | null): string[] {
  if (!p) return [];
  return Object.entries(MODULOS_DO_PLANO).filter(([, campo]) => !p.plano[campo]).map(([modulo]) => modulo);
}

/** Os módulos que o plano inclui (ligados por padrão para a empresa, até ela desligar). */
export function modulosDoPlano(p: PlanoDaEmpresa | null): string[] {
  if (!p) return [];
  return Object.entries(MODULOS_DO_PLANO).filter(([, campo]) => p.plano[campo]).map(([modulo]) => modulo);
}

export const msgModuloForaDoPlano = (nomeModulo: string, plano: string) =>
  `${nomeModulo} não faz parte do plano ${plano}. Para usar, mude de plano em Configurações › Plano e faturamento.`;

/* ───────────────────────── Vagas ───────────────────────── */

export type TipoVaga = "tecnicos" | "usuarios";

/** Técnicos que ocupam vaga: colaboradores de campo ativos. */
const ondeTecnico = (empresaId: string): Prisma.TecnicoWhereInput => ({ empresaId, ativo: true, tipoEquipe: "CAMPO" });

/**
 * Usuários de escritório que ocupam vaga: login ativo que não é o do app do colaborador (TECNICO), nem do dono do
 * Frivo, nem de contador (o contador tem as vagas próprias, fora do plano).
 */
const ondeUsuario = (empresaId: string): Prisma.UsuarioWhereInput => ({
  empresaId, ativo: true, role: { notIn: ["TECNICO", "SUPER_ADMIN"] },
  OR: [{ perfilAcessoId: null }, { perfilAcesso: { tipo: { not: "CONTADOR" } } }],
});

export async function ocupadas(empresaId: string, tipo: TipoVaga, db: Db = prisma, exceto?: string): Promise<number> {
  if (tipo === "tecnicos") return db.tecnico.count({ where: { ...ondeTecnico(empresaId), ...(exceto && { id: { not: exceto } }) } });
  return db.usuario.count({ where: { ...ondeUsuario(empresaId), ...(exceto && { id: { not: exceto } }) } });
}

const ROTULO_VAGA: Record<TipoVaga, [string, string]> = { tecnicos: ["técnico", "técnicos"], usuarios: ["usuário de escritório", "usuários de escritório"] };

export const msgSemVaga = (tipo: TipoVaga, limite: number, plano: string) =>
  `O plano ${plano} vai até ${limite} ${ROTULO_VAGA[tipo][limite === 1 ? 0 : 1]}. Quem já está cadastrado continua; para cadastrar mais, mude de plano em Configurações › Plano e faturamento.`;

/**
 * Cabem `novos` cadastros (ou reativações) a mais? null = cabe; senão, a mensagem do limite. `exceto` = o registro que
 * está sendo reativado ou trocado (não conta duas vezes).
 */
export async function conferirVaga(empresaId: string, tipo: TipoVaga, novos = 1, db: Db = prisma, exceto?: string): Promise<string | null> {
  const p = await planoDaEmpresa(empresaId, db);
  const limite = p ? (tipo === "tecnicos" ? p.plano.limiteTecnicos : p.plano.limiteUsuariosEscritorio) : null;
  if (limite === null || novos <= 0) return null;
  const agora = await ocupadas(empresaId, tipo, db, exceto);
  return agora + novos > limite ? msgSemVaga(tipo, limite, p!.plano.nome) : null;
}

/** As vagas do plano para a tela de assinatura: usadas e o limite (null = sem limite). */
export async function vagasDaEmpresa(empresaId: string) {
  const p = await planoDaEmpresa(empresaId);
  const [tecnicos, usuarios] = await Promise.all([ocupadas(empresaId, "tecnicos"), ocupadas(empresaId, "usuarios")]);
  return {
    tecnicos: { usados: tecnicos, limite: p?.plano.limiteTecnicos ?? null },
    usuarios: { usados: usuarios, limite: p?.plano.limiteUsuariosEscritorio ?? null },
  };
}

/** As vagas de técnico para a lista de Colaboradores; null = plano sem limite (nada a mostrar). */
export async function vagasDeTecnico(empresaId: string): Promise<{ usados: number; limite: number } | null> {
  const limite = (await planoDaEmpresa(empresaId))?.plano.limiteTecnicos ?? null;
  return limite === null ? null : { usados: await ocupadas(empresaId, "tecnicos"), limite };
}

/* ───────────────────────── A IA no teste ───────────────────────── */

/**
 * No teste (ainda sem pagar) com limite de uso da IA: quantos pedidos a empresa já fez, o limite e a fase (livre, aviso
 * a partir de 80% ou acabou). null = sem limite agora. Só contam os pedidos feitos pela pessoa que deram certo: o que a
 * IA faz sozinha (IA_AUTOMATICA_NO_TESTE, como o resumo da OS ao concluir) e as falhas não gastam o limite.
 */
export async function iaNoTeste(empresaId: string): Promise<{ usados: number; limite: number; fase: FaseIaNoTeste } | null> {
  const p = await planoDaEmpresa(empresaId);
  if (!p || p.primeiroPagamentoEm || p.plano.limiteIaTeste === null || !p.testeAte) return null;
  // Vale do primeiro ao último dia do teste; pagou, acabou o limite. O que a empresa pediu antes do teste (uso livre, ou
  // um teste anterior) não gasta os pedidos deste
  const desde = p.testeDesde ? new Date(`${chaveDiaCivil(p.testeDesde)}T00:00:00-03:00`) : p.criadoEm;
  const usados = await prisma.iaUso.count({
    where: {
      empresaId, sucesso: true, criadoEm: { gte: desde },
      NOT: { OR: [
        ...IA_AUTOMATICA_NO_TESTE.map((inicio) => ({ pergunta: { startsWith: inicio } })),
        { origem: { in: [...ORIGENS_AUTOMATICAS_NO_TESTE] } },
      ] },
    },
  });
  const limite = p.plano.limiteIaTeste;
  return { usados, limite, fase: faseIaNoTeste(usados, limite) };
}

/** null = pode usar a IA agora; senão, o texto de que os pedidos do teste acabaram. */
export async function conferirIaNoTeste(empresaId: string): Promise<string | null> {
  const t = await iaNoTeste(empresaId);
  return t?.fase === "acabou" ? msgIaTesteAcabou(t.limite) : null;
}

/** O aviso a partir de 80% dos pedidos do teste (para ir junto da resposta da IA); null = nada a avisar. */
export async function avisoIaNoTeste(empresaId: string): Promise<string | null> {
  const t = await iaNoTeste(empresaId).catch(() => null);
  if (!t || t.fase === "livre") return null;
  return t.fase === "acabou" ? msgIaTesteAcabou(t.limite) : msgIaTesteAviso(t.usados, t.limite);
}
