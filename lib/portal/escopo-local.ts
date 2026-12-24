/**
 * ACESSOS POR LOCAL (#607, PC2-17): o que cada contato do portal vê, por local. Regra pura (servidor e testes).
 *
 *  - Sem papel (todos os contatos de hoje) e Administrador: todos os locais do cliente, com as permissões marcadas.
 *  - Usuário de local ("LOCAL"): só os locais dele (`contato_cliente_locais`). Tudo o que tem local (OS e chamados,
 *    equipamentos, PMOC, laudos, ART, obras, ocorrências, orçamentos) passa por `escopoDoLocal`. O que não tem local
 *    (fatura, boleto, conta, pedido de compra) é do cliente inteiro e fica só com o Administrador: as permissões
 *    financeiras saem do Usuário de local aqui, num lugar só.
 *  - Usuário de local sem nenhum local: não vê nada que tenha local (lista vazia, e não "todos").
 */

export const PAPEIS_PORTAL = ["ADMINISTRADOR", "LOCAL"] as const;
export type PapelPortal = (typeof PAPEIS_PORTAL)[number];
export const ehPapelPortal = (v: unknown): v is PapelPortal => typeof v === "string" && (PAPEIS_PORTAL as readonly string[]).includes(v);

/** O que o escopo precisa saber do contato (vem da sessão, relida do banco a cada requisição) */
export interface ContatoComLocais {
  papel?: PapelPortal | null;
  /** Os locais do Usuário de local (ids de `unidades`); ignorado nos outros papéis */
  locais?: readonly string[] | null;
}

/** null = todos os locais do cliente; uma lista = só esses (pode ser vazia) */
export function locaisDoContato(u: ContatoComLocais): string[] | null {
  return u.papel === "LOCAL" ? [...(u.locais ?? [])] : null;
}

/**
 * O filtro de local para qualquer consulta de algo que tem local (`unidade`). Vazio para quem vê todos os locais.
 * Usa a RELAÇÃO (`unidade`), e não `unidadeId`: assim soma com o filtro de tela `unidadeId: local` sem sobrescrevê-lo.
 * Sem local (unidadeId vazio), o registro não aparece para o Usuário de local.
 */
export function escopoDoLocal(u: ContatoComLocais): { unidade?: { is: { id: { in: string[] } } } } {
  const locais = locaisDoContato(u);
  return locais ? { unidade: { is: { id: { in: locais } } } } : {};
}

/** O local (de uma OS, de um equipamento...) está entre os que o contato vê? */
export function contatoVeLocal(u: ContatoComLocais, unidadeId: string | null | undefined): boolean {
  const locais = locaisDoContato(u);
  return locais === null || (!!unidadeId && locais.includes(unidadeId));
}

/**
 * As permissões que só o Administrador (ou quem não tem papel) usa: a fatura, o boleto e a conta são do cliente
 * inteiro, e mostrá-los a quem cuida de um local abriria o valor dos outros (#607, item f). "Ver valores" e o pedido
 * de compra também ficam fora do Usuário de local (a empresa poderá ligar "ver valores" por cliente num PR seguinte).
 */
export const PERMISSOES_SO_DO_ADMINISTRADOR = ["verFinanceiro", "verBoletos", "aprovarMedicoes", "verValores", "enviarPedidoCompra"] as const;

/** As permissões que valem para o contato, pelo papel: o Usuário de local perde as do cliente inteiro */
export function permissoesDoPapel(papel: PapelPortal | null | undefined, permissoes: Record<string, boolean>): Record<string, boolean> {
  if (papel !== "LOCAL") return permissoes;
  const efetivas = { ...permissoes };
  for (const p of PERMISSOES_SO_DO_ADMINISTRADOR) delete efetivas[p];
  return efetivas;
}

/** O papel e os locais como a sessão guarda, a partir do cadastro */
export function escopoDoCadastro(c: { papelPortal?: string | null; locaisPortal?: { unidadeId: string; padrao?: boolean }[] | null }): {
  papel: PapelPortal | null; locais: string[]; localPadrao: string | null;
} {
  const papel = ehPapelPortal(c.papelPortal) ? c.papelPortal : null;
  if (papel !== "LOCAL") return { papel, locais: [], localPadrao: null };
  const lista = c.locaisPortal ?? [];
  const locais = [...new Set(lista.map((l) => l.unidadeId))];
  return { papel, locais, localPadrao: lista.find((l) => l.padrao)?.unidadeId ?? locais[0] ?? null };
}

/**
 * O contrato que o Usuário de local vê (o aviso de vigência e o relatório mensal): só o que cobre APENAS os locais
 * dele (decisão 7 do #607). Contrato sem local, ou que cobre outro local, fica fora. Vazio para quem vê todos os locais.
 */
export function escopoDoContrato(u: ContatoComLocais): { unidades?: { some: { unidadeId: { in: string[] } }; every: { unidadeId: { in: string[] } } } } {
  const locais = locaisDoContato(u);
  return locais ? { unidades: { some: { unidadeId: { in: locais } }, every: { unidadeId: { in: locais } } } } : {};
}

/**
 * O contrato de onde sai o relatório mensal pedido: o Usuário de local (o gerente da loja) abre também o contrato que
 * cobre outros locais, mas só o relatório do local DELE (`localId`). Sem local, ou com o local de outro, vale a decisão
 * 7 do #607: só o contrato que cobre apenas os locais dele.
 */
export function escopoDoRelatorioDoContrato(u: ContatoComLocais, localId: string | null | undefined): { unidades?: { some: { unidadeId: { in: string[] } }; every?: { unidadeId: { in: string[] } } } } {
  const locais = locaisDoContato(u);
  return locais && localId && locais.includes(localId) ? { unidades: { some: { unidadeId: { in: [localId] } } } } : escopoDoContrato(u);
}

/**
 * O mesmo filtro, para espalhar DENTRO de um filtro de `unidade` que a consulta já tem
 * (`unidade: { clienteId, ativo: true, ...dentroDoLocal(user) }`). Vazio para quem vê todos os locais.
 */
export function dentroDoLocal(u: ContatoComLocais): { id?: { in: string[] } } {
  const locais = locaisDoContato(u);
  return locais ? { id: { in: locais } } : {};
}
