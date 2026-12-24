/** A mesa do RT: a leitura dos planos da empresa (regras em lib/pmoc-mesa-rt). */
import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { mesesDoRelatorio } from "@/lib/pmoc-relatorio-mensal";
import { mesAprovavel, textoDaAprovacao } from "@/lib/pmoc-aprovacao-mes";
import { alteracaoDepoisDaAprovacao, conteudoDosMeses } from "@/lib/pmoc-aprovacao-server";
import { carregarDocumento } from "@/lib/pmoc-documento-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { resumoDosLocais, locaisDoPlano } from "@/lib/pmoc";
import { ACOES_DO_MES, devolucoesDoPlano, mesesDaMesa, resumoDoMes, situacaoDoMes, type DevolucaoDoMes, type LinhaDaMesa } from "@/lib/pmoc-mesa-rt";

/** As devoluções que valem, por plano e mês */
export async function devolucoesDosPlanos(pmocIds: string[]): Promise<Map<string, Map<string, DevolucaoDoMes>>> {
  if (!pmocIds.length) return new Map();
  const linhas = await prisma.pmocHistorico.findMany({
    where: { pmocId: { in: pmocIds }, acao: { in: ACOES_DO_MES } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: { pmocId: true, acao: true, detalhes: true, criadoEm: true, usuario: { select: { nome: true } } },
  });
  const por = new Map<string, typeof linhas>();
  for (const l of linhas) por.set(l.pmocId, [...(por.get(l.pmocId) ?? []), l]);
  return new Map([...por].map(([id, ls]) => [id, devolucoesDoPlano(ls)]));
}

const PUBLICADOS = (empresaId: string, tecnicoId?: string | null) => ({ empresaId, ativo: true, status: "PUBLICADO" as const, ...(tecnicoId ? { responsavelTecnicoId: tecnicoId } : {}) });

/** Quem abriu é RT de algum plano publicado? Então a mesa é a dele; senão, a da empresa toda (o escritório) */
export async function mesaDoRt(empresaId: string, tecnicoId: string | null, agora = new Date()): Promise<{ souRt: boolean; linhas: LinhaDaMesa[] }> {
  const souRt = !!tecnicoId && (await prisma.pmoc.count({ where: PUBLICADOS(empresaId, tecnicoId) })) > 0;
  const planos = await prisma.pmoc.findMany({
    where: PUBLICADOS(empresaId, souRt ? tecnicoId : null), orderBy: [{ cliente: { nome: "asc" } }, { nome: "asc" }],
    select: {
      id: true, nome: true, clienteId: true, unidadeId: true, dataInicio: true, dataExpiracao: true, rtNome: true, responsavelTecnicoId: true, responsavelTecnico: { select: { nome: true } },
      cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } },
      equipamentos: { select: { equipamento: { select: { ativo: true, unidadeId: true, unidade: { select: { nome: true, clienteId: true } } } } } },
      aprovacoesMes: { where: { ativo: true } },
    },
  });
  const hoje = hojeISO(agora);
  const fila = planos.flatMap((p) => {
    const vigencia = { dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! };
    const meses = mesesDaMesa(mesesDoRelatorio(vigencia, hoje).filter((m) => mesAprovavel(m, vigencia, hoje)), hoje);
    return meses.length ? [{ p, meses }] : [];
  });
  const devolucoes = await devolucoesDosPlanos(fila.map((f) => f.p.id));
  const porPlano = new Map<string, LinhaDaMesa[]>();
  // Quatro planos por vez: cada um é uma leitura do documento (a mesma do PDF), para todos os meses dele
  const espera = [...fila];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let f = espera.shift(); f; f = espera.shift()) {
      const { p, meses } = f;
      const doc = await carregarDocumento({ id: p.id, empresaId }, agora);
      const conteudo = doc ? await conteudoDosMeses(doc, meses) : new Map();
      const local = resumoDosLocais(locaisDoPlano(p));
      porPlano.set(p.id, await Promise.all(meses.map(async (mes) => {
        const a = p.aprovacoesMes.find((x) => x.mes === mes), devolucao = devolucoes.get(p.id)?.get(mes);
        const alterado = a ? await alteracaoDepoisDaAprovacao(a, conteudo.get(mes)) : null;
        return {
          id: `${p.id}|${mes}`, pmocId: p.id, mes, plano: p.nome, cliente: nomeExibido(p.cliente), local, ...resumoDoMes(conteudo.get(mes)),
          situacao: situacaoDoMes(!!a, !!alterado, devolucao), rtId: p.responsavelTecnicoId, rt: p.responsavelTecnico?.nome ?? p.rtNome,
          souRt: !!tecnicoId && p.responsavelTecnicoId === tecnicoId, aprovacao: a ? textoDaAprovacao(a) : null, alterado, devolucao: a ? null : devolucao ?? null,
        };
      })));
    }
  }));
  return { souRt, linhas: planos.flatMap((p) => porPlano.get(p.id) ?? []) };
}

export interface PendenciasDaMesa { pmocDevolvidos: number; pmocParaAprovar: number }
/**
 * O Painel de Pendências: os meses devolvidos (o escritório corrige e reenvia) e, para o RT, os do último mês encerrado
 * que esperam a aprovação dele. A aprovação é opcional (D-28): o RT só é lembrado na empresa que já aprova pelo sistema.
 */
export async function pendenciasDaMesa(empresaId: string, tecnicoId: string | null, podeEditar: boolean, agora = new Date()): Promise<PendenciasDaMesa> {
  const planos = await prisma.pmoc.findMany({ where: PUBLICADOS(empresaId), select: { id: true, responsavelTecnicoId: true, dataInicio: true, dataExpiracao: true, aprovacoesMes: { where: { ativo: true }, select: { mes: true } } } });
  const devolucoes = await devolucoesDosPlanos(planos.map((p) => p.id));
  const devolvido = (id: string, mes: string) => !!devolucoes.get(id)?.get(mes)?.devolvido;
  const [a, m] = hojeISO(agora).split("-").map(Number), mes = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
  const usa = planos.some((p) => p.aprovacoesMes.length > 0) || devolucoes.size > 0;
  return {
    pmocDevolvidos: podeEditar ? [...devolucoes.values()].reduce((n, d) => n + [...d.values()].filter((x) => x.devolvido).length, 0) : 0,
    pmocParaAprovar: usa && tecnicoId
      ? planos.filter((p) => p.responsavelTecnicoId === tecnicoId && dataISO(p.dataInicio)!.slice(0, 7) <= mes && dataISO(p.dataExpiracao)!.slice(0, 7) >= mes
        && !p.aprovacoesMes.some((x) => x.mes === mes) && !devolvido(p.id, mes)).length
      : 0,
  };
}
