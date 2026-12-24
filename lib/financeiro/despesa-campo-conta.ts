/**
 * DESPESA DE CAMPO PAGA PELA EMPRESA → conta a pagar JÁ PAGA (decisão do dono do produto, 12/12). Regras PURAS: a tela
 * de aprovação, o servidor e os testes usam as mesmas.
 *
 * Quando o escritório aprova a despesa da OS paga com dinheiro ou cartão DA EMPRESA, nasce sozinha uma conta a pagar
 * já paga, na conta ou no cartão usado (caixa, conta bancária ou cartão de crédito), com a categoria da despesa, o
 * centro de custo, o vínculo com a OS (a própria despesa, ligada 1-1) e o comprovante anexado. No cartão, o pagamento
 * sai do cartão: entra na fatura dele e depois é conciliado com o extrato, como qualquer despesa paga no cartão.
 * A despesa conta uma vez só: o custo da OS e a conta a pagar são o mesmo registro ligado.
 */
import { MEIOS_DESPESA, NOME_CATEGORIA, numeroDaOs, type CategoriaDespesa } from "@/lib/tecnico/despesas";

/** Como a empresa pagou, quando o técnico disse no app (as mesmas opções do app) */
export const MEIOS_EMPRESA = MEIOS_DESPESA;
export type MeioEmpresa = (typeof MEIOS_EMPRESA)[number];
export const ehMeioEmpresa = (v: unknown): v is MeioEmpresa => typeof v === "string" && (MEIOS_EMPRESA as readonly string[]).includes(v);

/** Uma conta financeira ativa da empresa, como o seletor mostra */
export interface ContaDaEmpresa { id: string; nome: string; tipo: string | null }

/** O meio que a conta escolhida representa: cartão de crédito é cartão; caixa e conta bancária, dinheiro */
export const meioDaConta = (tipo: string | null | undefined): MeioEmpresa => (tipo === "CARTAO_CREDITO" ? "CARTAO" : "DINHEIRO");

/**
 * A conta que vem marcada na aprovação (e a que a aprovação em massa usa):
 *  1. a gravada na despesa (o escritório escolheu ao lançar pela OS), se ainda está ativa;
 *  2. pelo que o técnico marcou no app: cartão → o único cartão de crédito; dinheiro → o único caixa;
 *  3. sem o meio (despesa de antes): a única conta ativa da empresa.
 * Mais de uma possível: nenhuma (o escritório escolhe, para o pagamento não cair na conta errada).
 */
export function contaSugerida(contas: readonly ContaDaEmpresa[], d: { contaBancariaId?: string | null; meio?: string | null }): string | null {
  if (d.contaBancariaId && contas.some((c) => c.id === d.contaBancariaId)) return d.contaBancariaId;
  const unica = (l: readonly ContaDaEmpresa[]) => (l.length === 1 ? l[0].id : null);
  if (d.meio === "CARTAO") return unica(contas.filter((c) => c.tipo === "CARTAO_CREDITO"));
  if (d.meio === "DINHEIRO") return unica(contas.filter((c) => c.tipo === "CAIXINHA"));
  return unica(contas);
}

/** O grupo de cada conta no seletor (cartões por último, como "Cartões de crédito") */
export function gruposDoSeletor(contas: readonly ContaDaEmpresa[]): { rotulo: string; contas: ContaDaEmpresa[] }[] {
  const caixas = contas.filter((c) => c.tipo === "CAIXINHA");
  const cartoes = contas.filter((c) => c.tipo === "CARTAO_CREDITO");
  const bancos = contas.filter((c) => c.tipo !== "CAIXINHA" && c.tipo !== "CARTAO_CREDITO");
  return [
    { rotulo: "Caixa", contas: caixas },
    { rotulo: "Contas bancárias", contas: bancos },
    { rotulo: "Cartões de crédito", contas: cartoes },
  ].filter((g) => g.contas.length > 0);
}

/** A descrição da conta a pagar: "Combustível – OS nº 1234" (e a descrição do técnico, quando há) */
export function descricaoDespesaEmpresa(d: { categoria: CategoriaDespesa; osNumero?: string | null; descricao?: string | null }): string {
  // "OS-1180" → "OS nº 1180" (o mesmo número da descrição do reembolso)
  const base = `${NOME_CATEGORIA[d.categoria] ?? d.categoria} – ${d.osNumero?.trim() ? `OS nº ${numeroDaOs(d.osNumero)}` : "despesa de campo"}`;
  const extra = (d.descricao ?? "").trim();
  return (extra ? `${base} · ${extra}` : base).slice(0, 300);
}

/** O favorecido (texto) da conta: quem gastou em campo, para a lista de contas a pagar não ficar em branco */
export const favorecidoDespesaEmpresa = (colaborador: string) => `Despesa de campo — ${colaborador}`.slice(0, 200);

/** A observação da conta: de onde ela veio */
export function observacaoDespesaEmpresa(d: { colaborador: string; data: string; osNumero?: string | null; meio?: string | null }): string {
  const [a, m, dd] = d.data.split("-");
  const como = d.meio === "CARTAO" ? "cartão da empresa" : d.meio === "DINHEIRO" ? "dinheiro da empresa" : "a empresa";
  return `Despesa de campo de ${d.colaborador} em ${dd}/${m}/${a}${d.osNumero ? `, na OS ${d.osNumero}` : ""}, paga com ${como}. Gerada na aprovação; a despesa e esta conta são o mesmo registro.`;
}

/** A frase da aprovação (antes do clique) */
export function previaDespesaEmpresa(conta: ContaDaEmpresa | null | undefined, dia: string): string {
  const [a, m, dd] = dia.split("-");
  if (!conta) return "Escolha a conta ou o cartão que pagou.";
  return conta.tipo === "CARTAO_CREDITO"
    ? `A conta a pagar é criada como paga no cartão ${conta.nome}, em ${dd}/${m}/${a}: entra na fatura do cartão, com o comprovante.`
    : `A conta a pagar é criada como paga em ${conta.nome}, em ${dd}/${m}/${a}, com o comprovante.`;
}

export const MSG_ESCOLHA_CONTA = "Escolha a conta ou o cartão da empresa que pagou.";
export const MSG_CONTA_INVALIDA = "A conta escolhida não está ativa nesta empresa.";
