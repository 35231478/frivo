/**
 * Conferência da mudança: o total do sistema anterior (quem confere digita) ao lado do total do Frivo, a diferença e onde
 * procurar o que falta. Módulo PURO (servidor, tela e testes). Só compara: nada aqui muda cadastro nem lançamento.
 */
export type TipoItem = "quantidade" | "valor";
export type GrupoItem = "Cadastros" | "Dinheiro" | "Saldo das contas";

/** Os itens fixos, na ordem da tela. As contas bancárias entram uma a uma (`saldo:<id>`) */
export const ITENS = {
  clientes: { grupo: "Cadastros", rotulo: "Clientes", tipo: "quantidade", modulo: null },
  locais: { grupo: "Cadastros", rotulo: "Locais", tipo: "quantidade", modulo: null },
  equipamentos: { grupo: "Cadastros", rotulo: "Equipamentos", tipo: "quantidade", modulo: "equipamentos" },
  fornecedores: { grupo: "Cadastros", rotulo: "Fornecedores", tipo: "quantidade", modulo: null },
  produtos: { grupo: "Cadastros", rotulo: "Produtos", tipo: "quantidade", modulo: null },
  servicos: { grupo: "Cadastros", rotulo: "Serviços", tipo: "quantidade", modulo: null },
  colaboradores: { grupo: "Cadastros", rotulo: "Colaboradores", tipo: "quantidade", modulo: null },
  contratos: { grupo: "Cadastros", rotulo: "Contratos", tipo: "quantidade", modulo: "contratos" },
  mensalidades: { grupo: "Dinheiro", rotulo: "Valor mensal dos contratos", tipo: "valor", modulo: "contratos" },
  receberAberto: { grupo: "Dinheiro", rotulo: "A receber em aberto", tipo: "valor", modulo: "financeiro" },
  receberVencido: { grupo: "Dinheiro", rotulo: "Vencido a receber", tipo: "valor", modulo: "financeiro" },
  pagarAberto: { grupo: "Dinheiro", rotulo: "A pagar em aberto", tipo: "valor", modulo: "financeiro" },
  pagarVencido: { grupo: "Dinheiro", rotulo: "Vencido a pagar", tipo: "valor", modulo: "financeiro" },
  estoque: { grupo: "Dinheiro", rotulo: "Valor do estoque", tipo: "valor", modulo: "estoque" },
} as const satisfies Record<string, { grupo: GrupoItem; rotulo: string; tipo: TipoItem; modulo: string | null }>;
export type ItemFixo = keyof typeof ITENS;

/** Os que abrem por mês de vencimento */
export const COM_MESES: ReadonlySet<string> = new Set<ItemFixo>(["receberAberto", "pagarAberto"]);
export const SEM_VENCIMENTO = "sem";
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export const itemDoMes = (item: string, mes: string) => `${item}:${mes}`;
export const itemDaConta = (contaId: string) => `saldo:${contaId}`;

/** O item existe? (o que a rota aceita gravar). Os de dinheiro pedem "Financeiro › Visualizar" */
export function lerItem(v: unknown): { item: string; tipo: TipoItem; dinheiro: boolean; contaId?: string } | null {
  if (typeof v !== "string" || v.length > 80) return null;
  const [base, resto, sobra] = v.split(":");
  if (sobra !== undefined) return null;
  if (base === "saldo") return resto && /^[\w-]+$/.test(resto) ? { item: v, tipo: "valor", dinheiro: true, contaId: resto } : null;
  const def = Object.hasOwn(ITENS, base) ? ITENS[base as ItemFixo] : null;
  if (!def) return null;
  if (resto !== undefined && !(COM_MESES.has(base) && (resto === SEM_VENCIMENTO || MES.test(resto)))) return null;
  return { item: v, tipo: def.tipo, dinheiro: def.tipo === "valor" };
}

/** O valor digitado: número finito, no limite da coluna; quantidade é inteira e não negativa (dinheiro pode ser negativo) */
export function lerValor(v: unknown, tipo: TipoItem): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) >= 1e13) return null;
  if (tipo === "quantidade") return Number.isInteger(v) && v >= 0 ? v : null;
  return Math.round(v * 100) / 100;
}

export type Situacao = "confere" | "falta" | "sobra" | "informar";
/** Diferença = Frivo menos o sistema anterior: negativa, falta no Frivo; positiva, sobra. Em centavos, sem erro de soma */
export function comparar(anterior: number | null, frivo: number | null): { diferenca: number | null; situacao: Situacao } {
  if (anterior === null || frivo === null) return { diferenca: null, situacao: "informar" };
  const d = (Math.round(frivo * 100) - Math.round(anterior * 100)) / 100;
  return { diferenca: d, situacao: d === 0 ? "confere" : d < 0 ? "falta" : "sobra" };
}

/** Os números do topo: quantos itens conferem, quantos têm diferença e quantos faltam informar */
export function resumo(linhas: readonly { situacao: Situacao }[]) {
  const n = (s: Situacao) => linhas.filter((l) => l.situacao === s).length;
  return { conferem: n("confere"), comDiferenca: n("falta") + n("sobra"), aInformar: n("informar"), total: linhas.length };
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeDoMes = (mes: string) => (mes === SEM_VENCIMENTO ? "Sem vencimento" : `${MESES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`);

export interface ParteDoMes { mes: string; quantidade: number; valor: number }
/** Soma por mês de vencimento, do mais antigo para o mais novo; sem vencimento, no fim */
export function porMes(contas: readonly { vencimento: Date | null; falta: number }[]): ParteDoMes[] {
  const m = new Map<string, { quantidade: number; centavos: number }>();
  for (const c of contas) {
    const k = c.vencimento ? c.vencimento.toISOString().slice(0, 7) : SEM_VENCIMENTO;
    const x = m.get(k) ?? { quantidade: 0, centavos: 0 };
    x.quantidade++; x.centavos += Math.round(c.falta * 100);
    m.set(k, x);
  }
  return [...m].sort(([a], [b]) => (a === SEM_VENCIMENTO ? 1 : b === SEM_VENCIMENTO ? -1 : a.localeCompare(b)))
    .map(([mes, x]) => ({ mes, quantidade: x.quantidade, valor: x.centavos / 100 }));
}

export interface ContaIgual { id: string; numero: string; nome: string; descricao: string; vencimento: string | null; falta: number }
/**
 * Sobra no Frivo: as contas que podem ter entrado duas vezes (mesma pessoa, mesmo valor e mesmo vencimento). Vem da
 * segunda em diante, que é a candidata a sair. As parcelas de uma venda têm vencimentos diferentes e não contam.
 */
export function repetidas(contas: readonly (ContaIgual & { pessoa: string })[]): ContaIgual[] {
  const vistas = new Set<string>();
  const saida: ContaIgual[] = [];
  for (const { pessoa, ...c } of contas) {
    const k = `${pessoa}|${Math.round(c.falta * 100)}|${c.vencimento ?? ""}`;
    if (vistas.has(k)) saida.push(c); else vistas.add(k);
  }
  return saida;
}
