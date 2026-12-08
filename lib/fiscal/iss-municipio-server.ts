/**
 * ISS por município — a parte que lê o banco. Sempre da empresa de quem chama (o id vem da sessão/rotina).
 *  - `regrasIss`: a tabela da empresa, por chave da cidade;
 *  - `locaisDasLinhas`: para cada linha cobrada, a cidade do local de prestação (ou null = desconhecida);
 *  - `regrasDasLinhas`: para cada linha cobrada, a regra da cidade do local de prestação (ou null = vale o serviço).
 *    Local de prestação, nesta ordem: local da OS → local dos equipamentos da OS (quando todos ficam na mesma
 *    cidade) → local do orçamento (da linha ou o que gerou a OS) → local único do contrato (da linha, da OS ou da
 *    medição) → cidade do cliente. Empresa sem nenhuma cidade na tabela não lê mais nada (o caminho de sempre).
 *
 * Teste de campo 05/12 (R3): OS aberta sem escolher o local, com os equipamentos de uma unidade em outra cidade, caía
 * na cidade do cliente. O local dos equipamentos atendidos passa a valer antes do orçamento e do cliente.
 * O tomador da nota continua com o endereço do cliente (lib/nfse/emissao-server.ts, tomadorDe).
 */
import { prisma } from "@/lib/prisma";
import { chaveMunicipio, localDePrestacao, localUnico, regraDoBanco, regraDoLocal, type LocalPrestacao, type RegraIssMunicipio } from "@/lib/fiscal/iss-municipio";
import { cidadeNaLista } from "@/lib/municipios/municipios-server";

const SELECT_REGRA = {
  id: true, uf: true, cidade: true, chave: true, codigoIbge: true, aliquotaISS: true, issRetido: true,
  retIr: true, retPis: true, retCofins: true, retCsll: true, retInss: true, observacao: true,
} as const;

/**
 * A cidade da regra vem da lista nacional de municípios (IBGE): grava o nome oficial, a UF e o código. Cidade fora da
 * lista é recusada; com a lista ainda não carregada, vale o digitado (como antes).
 */
export async function regraComMunicipio(dados: Omit<RegraIssMunicipio, "id"> & { chave: string }) {
  const r = await cidadeNaLista({ cidade: dados.cidade, uf: dados.uf, codigoIbge: dados.codigoIbge });
  if (!r.ok) return r;
  const m = r.municipio;
  return { ok: true as const, dados: m ? { ...dados, cidade: m.nome, uf: m.uf, codigoIbge: m.codigoIbge, chave: chaveMunicipio(m.nome, m.uf)! } : dados };
}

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

/** O local de prestação de cada linha (mesma ordem); null = nenhum endereço com cidade e UF */
export async function locaisDasLinhas(
  empresaId: string, linhas: readonly OrigemLinha[], ctx: { clienteId: string; contratoId?: string | null },
): Promise<(LocalPrestacao | null)[]> {
  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  const osIds = uniq(linhas.map((l) => l.ordemServicoId));
  const [oss, cliente] = await Promise.all([
    osIds.length
      ? prisma.ordemServico.findMany({
          where: { id: { in: osIds }, empresaId },
          select: {
            id: true, contratoId: true, orcamentoOrigemId: true, unidade: ENDERECO,
            equipamento: { select: { unidade: ENDERECO } },
            // os equipamentos vinculados às visitas que valem (visita cancelada não conta)
            atividades: { where: { status: { not: "CANCELADA" } }, select: { equipamentos: { select: { equipamento: { select: { unidade: ENDERECO } } } } } },
          },
        })
      : [],
    prisma.cliente.findFirst({ where: { id: ctx.clienteId, empresaId }, select: { cidade: true, estado: true } }),
  ]);
  const orcIds = uniq([...linhas.map((l) => l.orcamentoId), ...oss.map((o) => o.orcamentoOrigemId)]);
  const orcs = orcIds.length ? await prisma.orcamento.findMany({ where: { id: { in: orcIds }, empresaId }, select: { id: true, unidade: ENDERECO } }) : [];
  const osPor = new Map(oss.map((o) => [o.id, o]));
  const orcPor = new Map(orcs.map((o) => [o.id, o]));
  // Os equipamentos da OS contam como UM local só quando todos ficam na mesma cidade
  const localEquip = new Map(oss.map((o) => [o.id, localUnico([
    ...o.atividades.flatMap((a) => a.equipamentos.map((v) => v.equipamento.unidade)),
    ...(o.equipamento ? [o.equipamento.unidade] : []),
  ])]));
  const contratoIds = uniq([ctx.contratoId, ...linhas.map((l) => l.contratoId), ...oss.map((o) => o.contratoId)]);
  const contratos = contratoIds.length
    ? await prisma.contrato.findMany({ where: { id: { in: contratoIds }, empresaId }, select: { id: true, unidades: { select: { unidade: ENDERECO } } } })
    : [];
  const localContrato = new Map(contratos.map((c) => [c.id, localUnico(c.unidades.map((u) => u.unidade))]));
  return linhas.map((l) => {
    const os = l.ordemServicoId ? osPor.get(l.ordemServicoId) : undefined;
    const contratoId = l.contratoId ?? os?.contratoId ?? ctx.contratoId ?? null;
    const orcamentoId = l.orcamentoId ?? os?.orcamentoOrigemId ?? null;
    return localDePrestacao([
      os?.unidade,
      os ? localEquip.get(os.id) : null,
      orcamentoId ? orcPor.get(orcamentoId)?.unidade : null,
      contratoId ? localContrato.get(contratoId) : null,
      cliente,
    ]);
  });
}

/** A regra da cidade de cada linha (mesma ordem); sem tabela, tudo null sem ler o resto */
export async function regrasDasLinhas(
  empresaId: string, linhas: readonly OrigemLinha[], ctx: { clienteId: string; contratoId?: string | null },
): Promise<(RegraIssMunicipio | null)[]> {
  const regras = await regrasIss(empresaId);
  if (!regras.size) return linhas.map(() => null);
  const locais = await locaisDasLinhas(empresaId, linhas, ctx);
  return locais.map((local) => regraDoLocal(regras, local));
}
