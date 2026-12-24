/**
 * Retenções que uma medição NOVA herda dos serviços dos itens (cadastro: "ISS retido" / "Reter …" +
 * alíquota) — a MESMA regra para o "Faturar" (fatura avulsa) e para a medição mensal do contrato.
 * Uma retenção só vale quando todos os serviços com valor a marcam (retencoesDosServicos); item sem
 * serviço não retém, então ela fica de fora (ajuste no "Editar"). Base = o valor da nota
 * (baseRetencoes). Retenção que passaria da base não entra.
 * ISS por município (anotações 01/12, B; 17/12 item 2): o ISS de cada serviço segue a regra do município de incidência
 * (padrão o do prestador; exceção marcada, o local), as federais a da cidade do local (municipiosDasLinhas →
 * servicoNaIncidencia); cidade fora da tabela = o cadastro do serviço.
 */
import { prisma } from "@/lib/prisma";
import { lembrar, type MemoLeituras } from "@/lib/memo-leituras";
import { pendenciasServicoNfse } from "@/lib/nfse/servico";
import { localDePrestacao, localUnico, servicoNaIncidencia, SEM_MUNICIPIOS } from "@/lib/fiscal/iss-municipio";
import { municipioDoPrestador, municipiosDasLinhas, municipiosDosLocais, regrasIssSeHouver, type OrigemLinha } from "@/lib/fiscal/iss-municipio-server";
import { lerRegra, regimeDoCliente, sugestaoComRegra } from "@/lib/financeiro/regra-retencao";
import { baseRetencoes, calcularRetencoes, camposDaMedicao, motivoRetencaoInvalida, retencoesDosServicos, SELECT_RETENCOES_SERVICO } from "@/lib/financeiro/retencoes";

export interface LinhaComServico extends OrigemLinha { tipo: string; valorTotal: number; servicoId?: string | null }

/** O cadastro de cada linha (na mesma ordem; sem serviço = null), já com a regra do município de incidência, e o ISS padrão */
export async function servicosDasLinhas(empresaId: string, linhas: readonly LinhaComServico[], ctx: { clienteId: string; contratoId?: string | null }, memo?: MemoLeituras) {
  const ids = [...new Set(linhas.map((l) => l.servicoId).filter((x): x is string => !!x))].sort();
  const [cadastro, config, regras] = await Promise.all([
    ids.length ? lembrar(memo, `servicos:${empresaId}:${ids.join(",")}`, () => prisma.servico.findMany({ where: { id: { in: ids }, empresaId }, select: SELECT_RETENCOES_SERVICO })) : [],
    lembrar(memo, `config:${empresaId}`, () => prisma.configuracao.findUnique({ where: { empresaId }, select: { issAliquota: true, regraRetencao: true } })),
    municipiosDasLinhas(empresaId, [...linhas], ctx, memo),
  ]);
  const porId = new Map(cadastro.map((s) => [s.id, s]));
  return {
    servicos: linhas.map((l, k) => {
      const s = l.servicoId ? porId.get(l.servicoId) : null;
      return s ? servicoNaIncidencia(s, regras[k]) : null;
    }),
    issPadrao: config?.issAliquota != null ? Number(config.issAliquota) : null,
    regraRetencao: config?.regraRetencao,
  };
}

export async function retencoesHerdadas(
  empresaId: string, m: { valorTotal: number; valorLiquido: number; linhas: LinhaComServico[] }, ctx: { clienteId: string; contratoId?: string | null },
  // `memo`: o "A faturar" calcula centenas de retenções; configuração, cliente, serviços e regras de ISS lidos uma vez
  memo?: MemoLeituras,
) {
  const [{ servicos, issPadrao, regraRetencao }, cliente] = await Promise.all([
    servicosDasLinhas(empresaId, m.linhas, ctx, memo),
    lembrar(memo, chaveDoRegime(empresaId, ctx.clienteId), () => clienteDoRegime(empresaId, ctx.clienteId)),
  ]);
  const doServico = retencoesDosServicos(m.linhas.map((l, k) => ({ tipo: l.tipo, valorTotal: l.valorTotal, servico: servicos[k] })), issPadrao);
  const base = baseRetencoes({ valorTotal: m.valorTotal, valorLiquido: m.valorLiquido, itens: m.linhas });
  // 17/12, item 3: a regra automática da empresa pelo regime do cliente; o "reter" do serviço vale por cima
  const { retencoes } = sugestaoComRegra(doServico, base, regimeDoCliente(cliente), lerRegra(regraRetencao));
  if (motivoRetencaoInvalida(base, retencoes)) return { campos: camposDaMedicao({}), total: 0 };
  return { campos: camposDaMedicao(retencoes), total: calcularRetencoes(base, retencoes).total };
}

/**
 * Prévia da cobrança mensal do contrato com o serviço padrão escolhido: "Cobrança R$ X − retenções
 * R$ Y = cobrado R$ Z", pela MESMA regra da medição (um item de serviço = a mensalidade), e o que
 * ainda falta no cadastro do serviço para a NFS-e sair (código LC 116, alíquota de ISS).
 * Serviço de outra empresa → null. Com o cliente e os locais escolhidos no contrato, vale a regra da cidade do local
 * (ISS por município: local único do contrato → cidade do cliente), a mesma da medição.
 */
export async function previaCobrancaContrato(
  empresaId: string, servicoId: string, valor: number, local: { clienteId?: string | null; unidadeIds?: string[] } = {},
) {
  const [doCadastro, config, regra, cliente] = await Promise.all([
    prisma.servico.findFirst({
      where: { id: servicoId, empresaId },
      select: { ...SELECT_RETENCOES_SERVICO, nome: true, codigo: true, ativo: true, codigoLc116: true, nfseTributacao: true },
    }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { issAliquota: true, regraRetencao: true } }),
    regraDoContratoNovo(empresaId, local),
    local.clienteId ? clienteDoRegime(empresaId, local.clienteId) : null,
  ]);
  if (!doCadastro) return null;
  const servico = servicoNaIncidencia(doCadastro, regra);
  const issPadrao = config?.issAliquota != null ? Number(config.issAliquota) : null;
  const bruto = Math.max(0, Number.isFinite(valor) ? valor : 0); // calcularRetencoes trabalha no centavo
  const { retencoes } = sugestaoComRegra(
    retencoesDosServicos([{ tipo: "SERVICO", valorTotal: bruto, servico }], issPadrao), bruto, regimeDoCliente(cliente), lerRegra(config?.regraRetencao),
  );
  const det = calcularRetencoes(bruto, motivoRetencaoInvalida(bruto, retencoes) ? {} : retencoes);
  const aliquotaISS = servico.aliquotaISS != null ? Number(servico.aliquotaISS) : null;
  return {
    servico: { id: servico.id, nome: servico.nome, codigo: servico.codigo, ativo: servico.ativo },
    municipioIss: servico.municipioIss ?? null,
    ...det,
    pendenciasNfse: pendenciasServicoNfse({ nome: servico.nome, codigoLc116: servico.codigoLc116, nfseTributacao: servico.nfseTributacao, aliquotaISS }, issPadrao),
  };
}

/** Os municípios do contrato que está sendo montado: o local único dos locais escolhidos, senão a cidade do cliente */
async function regraDoContratoNovo(empresaId: string, local: { clienteId?: string | null; unidadeIds?: string[] }) {
  if (!local.clienteId) return SEM_MUNICIPIOS;
  const regras = await regrasIssSeHouver(empresaId);
  if (!regras) return SEM_MUNICIPIOS;
  const [cliente, unidades] = await Promise.all([
    prisma.cliente.findFirst({ where: { id: local.clienteId, empresaId }, select: { id: true, cidade: true, estado: true } }),
    local.unidadeIds?.length
      ? prisma.unidade.findMany({ where: { id: { in: local.unidadeIds }, clienteId: local.clienteId, empresaId }, select: { cidade: true, estado: true } })
      : [],
  ]);
  if (!cliente) return SEM_MUNICIPIOS;
  const [m] = await municipiosDosLocais(regras, [localDePrestacao([localUnico(unidades), cliente])], await municipioDoPrestador(empresaId));
  return m;
}

/** O regime do cliente (só da empresa de quem chama): Simples, Regime normal ou Órgão público */
const chaveDoRegime = (empresaId: string, clienteId: string) => `regimeCliente:${empresaId}:${clienteId}`;

/** Quem já tem o cliente lido (da empresa) deixa o regime dele na memória: o mesmo que clienteDoRegime leria */
export function lembrarRegimeDoCliente(memo: MemoLeituras, empresaId: string, c: { id: string; empresaId: string; optanteSimples: boolean | null; orgaoPublico: boolean }) {
  if (c.empresaId !== empresaId) return;
  memo.set(chaveDoRegime(empresaId, c.id), Promise.resolve({ optanteSimples: c.optanteSimples, orgaoPublico: c.orgaoPublico }));
}

export async function clienteDoRegime(empresaId: string, clienteId: string) {
  return prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { optanteSimples: true, orgaoPublico: true } });
}
