import { empresaTemModulo, moduloDaPermissao, moduloDaRotaModular, permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";
import { ITENS_CONFIGURACOES, SECOES_CONFIGURACOES, podeVerItemConfig, type ItemConfig, type SecaoConfig } from "@/lib/navegacao/configuracoes";
import type { Permissoes } from "@/lib/permissoes";

/**
 * O módulo desligado que fecha um item de Configurações (null = nenhum). Duas portas para o mesmo "não": a rota antiga
 * do item é de um módulo desligado, ou a PERMISSÃO própria do item é (ex.: Comissões → "Desempenho › Gerenciar").
 * A mesma regra na página de Configurações e na gaveta do cabeçalho.
 */
export function moduloQueFecha(i: ItemConfig, desligados: ModulosDesligados | null): string | null {
  const m = moduloDaRotaModular(i.href.split("#")[0]);
  if (m && desligados && !empresaTemModulo(desligados, m)) return m;
  if (i.modulo && permissaoDeModuloDesligado(desligados, i.modulo, i.acao ?? "visualizar")) return moduloDaPermissao(i.modulo, i.acao ?? "visualizar");
  return null;
}

/** Os itens que a pessoa abre: a permissão dela e os módulos ligados */
export const itensAbertos = (permissoes: Permissoes | null | undefined, role: string | undefined, desligados: ModulosDesligados | null): ItemConfig[] =>
  ITENS_CONFIGURACOES.filter((i) => podeVerItemConfig(i, permissoes, role) && moduloQueFecha(i, desligados) === null);

/**
 * Os grupos com só esses itens; o grupo sem nenhum some. "Plano e faturamento" depende da assinatura da empresa, que só
 * o servidor confere (lib/assinatura/servidor › assinaturaDaEmpresaAparece): sem `planoAparece`, fica de fora.
 */
export function secoesAbertas(permissoes: Permissoes | null | undefined, role: string | undefined, desligados: ModulosDesligados | null, planoAparece = false): SecaoConfig[] {
  const ids = new Set(itensAbertos(permissoes, role, desligados).map((i) => i.id).filter((id) => planoAparece || id !== "assinatura"));
  return SECOES_CONFIGURACOES
    .map((s) => ({ ...s, subgrupos: s.subgrupos.map((g) => ({ ...g, itens: g.itens.filter((i) => ids.has(i.id)) })).filter((g) => g.itens.length > 0) }))
    .filter((s) => s.subgrupos.length > 0);
}

/**
 * Os três blocos de links com que a gaveta do cabeçalho abre, como no Conta Azul: a empresa e quem entra; o fiscal e os
 * bancos; vendas, avisos e estoque. O resto fica em "Mais configurações".
 */
const BLOCOS_DA_GAVETA = [
  ["empresa", "usuarios", "perfis", "assinatura"],
  ["dados-fiscais", "nfe-produto", "numeracao", "banco-inter"],
  ["orcamento", "email", "locais-estoque"],
];

/** Os blocos com só o que a pessoa abre (`secoes` já vem filtrada); o bloco sem nenhum link some */
export function blocosDaGaveta(secoes: SecaoConfig[]): ItemConfig[][] {
  const abertos = new Map(secoes.flatMap((s) => s.subgrupos.flatMap((g) => g.itens)).map((i) => [i.id, i]));
  return BLOCOS_DA_GAVETA.map((ids) => ids.flatMap((id) => abertos.get(id) ?? [])).filter((b) => b.length > 0);
}
