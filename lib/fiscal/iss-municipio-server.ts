/**
 * ISS por município — a parte que lê o banco. Sempre da empresa de quem chama (o id vem da sessão/rotina).
 *  - `regrasIss`: a tabela da empresa, por chave da cidade;
 *  - `locaisDasLinhas`: para cada linha cobrada, a cidade do local de prestação (ou null = desconhecida);
 *  - `municipiosDasLinhas`: para cada linha cobrada, o local de prestação, o município do prestador e a regra de cada um
 *    (o serviço decide a incidência em `servicoNaIncidencia`: padrão o prestador, exceção o local).
 *    Local de prestação, nesta ordem: local da OS → local dos equipamentos da OS (quando todos ficam na mesma
 *    cidade) → local do orçamento (da linha ou o que gerou a OS) → local único do contrato (da linha, da OS ou da
 *    medição) → cidade do cliente. Empresa sem nenhuma cidade na tabela não lê mais nada (o caminho de sempre).
 *
 * Teste de campo 05/12 (R3): OS aberta sem escolher o local, com os equipamentos de uma unidade em outra cidade, caía
 * na cidade do cliente. O local dos equipamentos atendidos passa a valer antes do orçamento e do cliente.
 * O tomador da nota continua com o endereço do cliente (lib/nfse/emissao-server.ts, tomadorDe).
 */
import { lembrar, type MemoLeituras } from "@/lib/memo-leituras";
import { prisma } from "@/lib/prisma";
import {
  chaveMunicipio, localDePrestacao, localUnico, regraDoBanco, regraDoLocal, regraServicoDoBanco, SELECT_REGRA_SERVICO, SEM_MUNICIPIOS,
  type LocalPrestacao, type MunicipiosDaLinha, type RegraIssMunicipio, type RegraServicoMunicipio,
} from "@/lib/fiscal/iss-municipio";
import { cidadeNaLista } from "@/lib/municipios/municipios-server";

const SELECT_REGRA = {
  id: true, uf: true, cidade: true, chave: true, codigoIbge: true, aliquotaISS: true, issRetido: true, issDevidoNoLocal: true,
  retIr: true, retPis: true, retCofins: true, retCsll: true, retInss: true, observacao: true,
} as const;

/**
 * A cidade da regra vem da lista nacional de municípios (IBGE): grava o nome oficial, a UF e o código. Cidade fora da
 * lista é recusada.
 */
export async function regraComMunicipio<D extends { cidade: string; uf: string; codigoIbge?: string | null; chave: string }>(dados: D) {
  const r = await cidadeNaLista({ cidade: dados.cidade, uf: dados.uf, codigoIbge: dados.codigoIbge });
  if (!r.ok) return r;
  const m = r.municipio;
  return { ok: true as const, dados: { ...dados, cidade: m.nome, uf: m.uf, codigoIbge: m.codigoIbge, chave: chaveMunicipio(m.nome, m.uf)! } };
}

export async function listarRegrasIss(empresaId: string): Promise<RegraIssMunicipio[]> {
  const rs = await prisma.issMunicipio.findMany({ where: { empresaId }, select: SELECT_REGRA, orderBy: [{ uf: "asc" }, { chave: "asc" }] });
  return rs.map(regraDoBanco);
}

export async function regrasIss(empresaId: string): Promise<Map<string, RegraIssMunicipio>> {
  const rs = await prisma.issMunicipio.findMany({ where: { empresaId }, select: SELECT_REGRA });
  return new Map(rs.map((r) => [r.chave, regraDoBanco(r)]));
}

/** Frente F, item 7: as cidades com regra própria de um serviço (só da empresa de quem chama) */
export async function listarRegrasDoServico(empresaId: string, servicoId: string): Promise<RegraServicoMunicipio[]> {
  const rs = await prisma.servicoMunicipio.findMany({ where: { empresaId, servicoId }, select: SELECT_REGRA_SERVICO, orderBy: [{ uf: "asc" }, { chave: "asc" }] });
  return rs.map(regraServicoDoBanco);
}

/** Algum serviço da empresa tem regra própria por cidade? (sem nenhuma e sem a tabela da empresa, nada a ler) */
export async function temRegraPorServico(empresaId: string): Promise<boolean> {
  return !!(await prisma.servicoMunicipio.findFirst({ where: { empresaId }, select: { id: true } }));
}

/** A tabela da empresa, ou null quando nem ela nem os serviços têm regra por cidade (o caminho de sempre) */
export async function regrasIssSeHouver(empresaId: string): Promise<Map<string, RegraIssMunicipio> | null> {
  const regras = await regrasIss(empresaId);
  if (regras.size) return regras;
  return (await temRegraPorServico(empresaId)) ? regras : null;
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

type FiscalPrestador = { codigoMunicipio?: string | null; municipioNome?: string | null; municipioUf?: string | null } | null | undefined;

/**
 * O município do prestador: o dos Dados fiscais (o que vai na nota); sem ele, a cidade do cadastro da empresa.
 * `fiscal` já lido por quem chama evita outra leitura.
 */
export async function municipioDoPrestador(empresaId: string, fiscal?: FiscalPrestador): Promise<MunicipiosDaLinha["prestador"]> {
  const f = fiscal !== undefined ? fiscal : await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { codigoMunicipio: true, municipioNome: true, municipioUf: true } });
  const doFiscal = localDePrestacao([{ cidade: f?.municipioNome, estado: f?.municipioUf }]);
  if (doFiscal) return { ...doFiscal, codigoIbge: f?.codigoMunicipio ?? null };
  const e = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { cidade: true, estado: true, codigoIbge: true } });
  const doCadastro = localDePrestacao([e]);
  return doCadastro ? { ...doCadastro, codigoIbge: e?.codigoIbge ?? null } : null;
}

/** O código IBGE do local (lista nacional, sem rede); fora da lista = null */
async function codigoIbgeDoLocal(local: LocalPrestacao | null): Promise<string | null> {
  if (!local) return null;
  const r = await cidadeNaLista({ cidade: local.cidade, uf: local.uf });
  return r.ok ? r.municipio.codigoIbge : null;
}

/** Monta os municípios de cada local (mesma ordem), com a regra de cada um e o código IBGE do local */
export async function municipiosDosLocais(
  regras: ReadonlyMap<string, RegraIssMunicipio>, locais: readonly (LocalPrestacao | null)[], prestador: MunicipiosDaLinha["prestador"],
): Promise<MunicipiosDaLinha[]> {
  const codigos = new Map<string, string | null>();
  for (const l of locais) if (l && !codigos.has(l.chave)) codigos.set(l.chave, await codigoIbgeDoLocal(l));
  const regraPrestador = regraDoLocal(regras, prestador);
  return locais.map((local) => ({
    local, prestador, regraLocal: regraDoLocal(regras, local), regraPrestador, codigoIbgeLocal: local ? codigos.get(local.chave) ?? null : null,
  }));
}

/**
 * Os municípios de cada linha (mesma ordem). Sem nenhuma cidade na tabela (nem a do prestador nem a do local) e sem
 * regra por cidade em nenhum serviço, o ISS é o do cadastro do serviço de qualquer jeito: devolve vazio sem ler o resto.
 */
export async function municipiosDasLinhas(
  empresaId: string, linhas: readonly OrigemLinha[], ctx: { clienteId: string; contratoId?: string | null },
  memo?: MemoLeituras,
): Promise<MunicipiosDaLinha[]> {
  // `memo` (lib/memo-leituras): as regras e o município do prestador lidos uma vez por empresa
  const regras = await lembrar(memo, `regrasIss:${empresaId}`, () => regrasIssSeHouver(empresaId));
  if (!regras) return linhas.map(() => SEM_MUNICIPIOS);
  const [locais, prestador] = await Promise.all([locaisDasLinhas(empresaId, linhas, ctx), lembrar(memo, `prestador:${empresaId}`, () => municipioDoPrestador(empresaId))]);
  return municipiosDosLocais(regras, locais, prestador);
}
