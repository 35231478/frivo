/**
 * Os VALORES que a OS leva para o navegador (a página da central e GET /api/ordens/[id]). Ver a OS não abre o
 * financeiro nem os orçamentos: a aba Cobrança já some para quem não vê o financeiro, e aqui o dado nem sai do servidor.
 *  - cobrança (medições, contas, faturado e saldo): Financeiro › Visualizar, Contas a receber ou Medições;
 *  - orçamento (valor e o link público): Orçamentos › Visualizar e, com "Ver só os próprios", só os da pessoa.
 * O que a tela precisa sem valor continua: se a OS já foi faturada (trava a edição) e o código e a situação do orçamento.
 */
import { pode } from "@/lib/permissoes";
import { soProprios, type QuemVe } from "@/lib/escopo/proprios";

export const veCobrancaDaOs = (u: QuemVe) =>
  (["visualizar", "contasReceber", "medicoes"] as const).some((a) => pode(u.permissoes ?? null, "financeiro", a, u.role ?? undefined));

export const veOrcamentos = (u: QuemVe) => pode(u.permissoes ?? null, "orcamentos", "visualizar", u.role ?? undefined);

/** A fatura que trava a tela: sem os valores, só qual é (sem o link público) */
export function faturaSemValor<F extends { id: string; numero: string; avulsa: boolean | null }>(f: F | null) {
  return f && { id: f.id, numero: f.numero, avulsa: f.avulsa };
}

type Ligado = { orcamento: { totalGeral?: unknown; valorMensal?: unknown; tokenPublico?: string | null; vendedorId?: string | null } };
/** Os orçamentos ligados à OS: sem permissão (ou de outro vendedor), vão sem o valor e sem o link público */
export function orcamentosVisiveis<T extends Ligado>(ligados: T[], u: QuemVe): T[] {
  const ve = veOrcamentos(u);
  const so = soProprios(u, "orcamentos");
  return ligados.map((l) => {
    const { vendedorId, ...orcamento } = l.orcamento;
    if (ve && (!so || vendedorId === u.id)) return { ...l, orcamento };
    const { totalGeral: _t, valorMensal: _v, tokenPublico: _k, ...resto } = orcamento;
    return { ...l, orcamento: { ...resto, semAcesso: true } };
  }) as T[];
}

/** O orçamento que gerou a OS: as observações internas dele só para quem abre aquele orçamento */
export function origemVisivel<T extends { observacao?: string | null; vendedorId?: string | null }>(o: T, u: QuemVe): Omit<T, "vendedorId"> {
  const { vendedorId, ...resto } = o;
  return veOrcamentos(u) && (!soProprios(u, "orcamentos") || vendedorId === u.id) ? resto : { ...resto, observacao: null };
}
