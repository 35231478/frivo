/**
 * ISS por município — a parte que lê o banco. Sempre da empresa de quem chama (o id vem da sessão/rotina).
 *  - `regrasIss`: a tabela da empresa, por chave da cidade;
 *  - `regrasDasLinhas`: para cada linha cobrada, a regra da cidade do local de prestação (ou null = vale o serviço).
 *    Local de prestação, nesta ordem: local da OS → local do orçamento → local único do contrato (da linha, da OS ou da
 *    medição) → cidade do cliente. Empresa sem nenhuma cidade na tabela não lê mais nada (o caminho de sempre).
 */
import { prisma } from "@/lib/prisma";
import { localDePrestacao, localUnico, regraDoBanco, regraDoLocal, type RegraIssMunicipio } from "@/lib/fiscal/iss-municipio";

const SELECT_REGRA = {
  id: true, uf: true, cidade: true, chave: true, codigoIbge: true, aliquotaISS: true, issRetido: true,
  retIr: true, retPis: true, retCofins: true, retCsll: true, retInss: true, observacao: true,
} as const;

export async function listarRegrasIss(empresaId: string): Promise<RegraIssMunicipio[]> {
  const rs = await prisma.issMunicipio.findMany({ where: { empresaId }, select: SELECT_REGRA, orderBy: [{ uf: "asc" }, { chave: "asc" }] });
  return rs.map(regraDoBanco);
}

export async function regrasIss(empresaId: string): Promise<Map<string, RegraIssMunicipio>> {
  const rs = await prisma.issMunicipio.findMany({ where: { empresaId }, select: SELECT_REGRA });
  return new Map(rs.map((r) => [r.chave, regraDoBanco(r)]));
}

export interface OrigemLinha { ordemServicoId?: string | null; orcamentoId?: string | null; contratoId?: string | null }
const ENDERECO = { select: { cidade: true, estado: true } } as const;

/** A regra da cidade de cada linha (mesma ordem); sem tabela, tudo null sem ler o resto */
export async function regrasDasLinhas(
  empresaId: string, linhas: readonly OrigemLinha[], ctx: { clienteId: string; contratoId?: string | null },
): Promise<(RegraIssMunicipio | null)[]> {
  const regras = await regrasIss(empresaId);
  if (!regras.size) return linhas.map(() => null);
  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  const osIds = uniq(linhas.map((l) => l.ordemServicoId));
  const orcIds = uniq(linhas.map((l) => l.orcamentoId));
  const [oss, orcs, cliente] = await Promise.all([
    osIds.length ? prisma.ordemServico.findMany({ where: { id: { in: osIds }, empresaId }, select: { id: true, contratoId: true, unidade: ENDERECO } }) : [],
    orcIds.length ? prisma.orcamento.findMany({ where: { id: { in: orcIds }, empresaId }, select: { id: true, unidade: ENDERECO } }) : [],
    prisma.cliente.findFirst({ where: { id: ctx.clienteId, empresaId }, select: { cidade: true, estado: true } }),
  ]);
  const osPor = new Map(oss.map((o) => [o.id, o]));
  const orcPor = new Map(orcs.map((o) => [o.id, o]));
  const contratoIds = uniq([ctx.contratoId, ...linhas.map((l) => l.contratoId), ...oss.map((o) => o.contratoId)]);
  const contratos = contratoIds.length
    ? await prisma.contrato.findMany({ where: { id: { in: contratoIds }, empresaId }, select: { id: true, unidades: { select: { unidade: ENDERECO } } } })
    : [];
  const localContrato = new Map(contratos.map((c) => [c.id, localUnico(c.unidades.map((u) => u.unidade))]));
  return linhas.map((l) => {
    const os = l.ordemServicoId ? osPor.get(l.ordemServicoId) : undefined;
    const contratoId = l.contratoId ?? os?.contratoId ?? ctx.contratoId ?? null;
    const local = localDePrestacao([
      os?.unidade,
      l.orcamentoId ? orcPor.get(l.orcamentoId)?.unidade : null,
      contratoId ? localContrato.get(contratoId) : null,
      cliente,
    ]);
    return regraDoLocal(regras, local);
  });
}
