/**
 * COBRANÇA C5 — despesas possivelmente duplicadas (o puro: tela, servidor e testes).
 *
 * Duas (ou mais) contas a pagar do MESMO fornecedor, com o MESMO valor e o MESMO vencimento, de lançamentos
 * diferentes (as parcelas de um lançamento nunca são duplicadas entre si), e pelo menos uma ainda em aberto: o
 * risco é pagar duas vezes. Conta cancelada não entra. O fornecedor é o cadastro (fornecedorId); conta antiga sem
 * cadastro compara pelo nome escrito (sem diferença de maiúscula, acento e espaço).
 *
 * "Não são duplicadas" grava, em cada conta do grupo, um evento DUPLICIDADE_CONFERIDA na linha do tempo da despesa.
 * O grupo some do sino quando TODAS as contas dele foram conferidas; uma conta nova igual traz o grupo de volta.
 */

export const URL_DESPESAS_DUPLICADAS = "/financeiro/contas-pagar/duplicadas";
export const API_DESPESAS_DUPLICADAS = "/api/financeiro/despesas-duplicadas";
export const TIPO_DUPLICIDADE_CONFERIDA = "DUPLICIDADE_CONFERIDA";
export const ROTULO_PENDENCIA_DUPLICADAS = "Despesas possivelmente duplicadas";
/** Status em aberto (ainda dá para pagar de novo) */
export const STATUS_ABERTOS_PAGAR = ["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] as const;

/** Uma conta candidata, como sai do banco */
export interface ContaDuplicidade {
  id: string;
  numero: string;
  descricao: string;
  fornecedorId: string | null;
  fornecedor: string;
  valor: number;
  /** "AAAA-MM-DD" (o dia do vencimento) */
  vencimento: string;
  status: string;
  lancamentoId: string | null;
  conferida: boolean;
}

export interface GrupoDuplicidade {
  chave: string;
  fornecedor: string;
  valor: number;
  vencimento: string;
  contas: ContaDuplicidade[];
}

/** O nome do fornecedor para comparar (sem acento, maiúscula nem espaço a mais) */
export const nomeComparavel = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** A chave do grupo: fornecedor (cadastro ou nome) × valor em centavos × dia do vencimento; sem fornecedor = null */
export function chaveDuplicidade(c: Pick<ContaDuplicidade, "fornecedorId" | "fornecedor" | "valor" | "vencimento">): string | null {
  const quem = c.fornecedorId ? `id:${c.fornecedorId}` : nomeComparavel(c.fornecedor) ? `nome:${nomeComparavel(c.fornecedor)}` : null;
  if (!quem || !c.vencimento || !(c.valor > 0)) return null;
  return `${quem}|${Math.round(c.valor * 100)}|${c.vencimento}`;
}

const ehAberta = (status: string) => (STATUS_ABERTOS_PAGAR as readonly string[]).includes(status);

/**
 * Os grupos a conferir: 2+ lançamentos diferentes com a mesma chave, alguma conta em aberto e alguma ainda não
 * conferida. Ordem: o vencimento mais próximo primeiro (o que vai ser pago antes), depois o maior valor.
 */
export function montarGrupos(contas: ContaDuplicidade[]): GrupoDuplicidade[] {
  const porChave = new Map<string, ContaDuplicidade[]>();
  for (const c of contas) {
    if (c.status === "CANCELADO") continue;
    const chave = chaveDuplicidade(c);
    if (!chave) continue;
    porChave.set(chave, [...(porChave.get(chave) ?? []), c]);
  }
  const grupos: GrupoDuplicidade[] = [];
  for (const [chave, lista] of porChave) {
    const lancamentos = new Set(lista.map((c) => c.lancamentoId ?? c.id));
    if (lancamentos.size < 2) continue;
    if (!lista.some((c) => ehAberta(c.status))) continue;
    if (lista.every((c) => c.conferida)) continue;
    const ordenadas = [...lista].sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
    grupos.push({ chave, fornecedor: ordenadas[0].fornecedor, valor: ordenadas[0].valor, vencimento: ordenadas[0].vencimento, contas: ordenadas });
  }
  return grupos.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || b.valor - a.valor || a.chave.localeCompare(b.chave));
}

export const MSG_DUPLICADAS = {
  vazio: "Nenhuma despesa parecida com outra. Quando duas contas do mesmo fornecedor tiverem o mesmo valor e o mesmo vencimento, elas aparecem aqui.",
  conferidas: "Marcadas como não duplicadas.",
  falhou: "Não foi possível marcar agora. Tente de novo.",
  explicacao: "Contas do mesmo fornecedor, com o mesmo valor e o mesmo vencimento, e pelo menos uma ainda em aberto. Confira antes de pagar.",
} as const;

/** O texto do evento na linha do tempo da despesa */
export const detalheConferida = (numeros: string[]) => `Conferida: não é duplicada (comparada com ${numeros.map((n) => `nº ${n}`).join(", ")})`;
