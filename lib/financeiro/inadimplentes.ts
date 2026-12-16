import { diasAteVencimento } from "@/lib/financeiro-status";
import { saldoDaConta } from "@/lib/financeiro/parcelas";

/**
 * Análise de inadimplentes (decisão 2 da docs/financeiro/paridade-passagem.md; também a primeira do Relatórios ▾ do
 * Contas a receber, como no Conta Azul): as contas a receber VENCIDAS em aberto, por cliente, com os dias de atraso.
 *
 * "Vencida" é a mesma régua do card "Vencidos" do Contas a receber (`condStatusVisualReceber("VENCIDO")`): conta
 * liberada (A_RECEBER/ATRASADO) com o vencimento antes de hoje (dia civil de Brasília). O valor é o SALDO (o que falta
 * receber: a recebida em parte entra só com o que falta). Previsão de contrato, perda, renegociada e cancelada ficam
 * fora, como no card. Sem SQL: só lê.
 */

/** As faixas de atraso, da mais nova para a mais antiga */
export const FAIXAS_ATRASO = [
  { id: "ate30", rotulo: "1 a 30 dias", de: 1, ate: 30 },
  { id: "ate60", rotulo: "31 a 60 dias", de: 31, ate: 60 },
  { id: "ate90", rotulo: "61 a 90 dias", de: 61, ate: 90 },
  { id: "mais90", rotulo: "Mais de 90 dias", de: 91, ate: Infinity },
] as const;
export type FaixaAtraso = (typeof FAIXAS_ATRASO)[number]["id"];

export function faixaDoAtraso(dias: number): FaixaAtraso {
  return (FAIXAS_ATRASO.find((f) => dias >= f.de && dias <= f.ate) ?? FAIXAS_ATRASO[FAIXAS_ATRASO.length - 1]).id;
}

export function ehFaixaAtraso(v: unknown): v is FaixaAtraso {
  return FAIXAS_ATRASO.some((f) => f.id === v);
}

/** A conta como o servidor lê (só da empresa) */
export interface ContaInadimplencia {
  id: string;
  numero: string;
  descricao: string;
  status: string;
  valor: number;
  valorRecebido: number;
  dataVencimento: Date | string | null;
  clienteId: string;
  clienteNome: string;
}

export interface ParcelaVencida {
  id: string;
  numero: string;
  descricao: string;
  /** dia civil (AAAA-MM-DD) */
  vencimento: string;
  dias: number;
  faixa: FaixaAtraso;
  saldo: number;
}

export interface ClienteInadimplente {
  clienteId: string;
  nome: string;
  parcelas: ParcelaVencida[];
  total: number;
  maiorAtraso: number;
  /** % do total vencido (1 casa) */
  percentual: number;
}

export interface ResumoFaixa { id: FaixaAtraso; rotulo: string; valor: number; parcelas: number }

export interface AnaliseInadimplentes {
  total: number;
  parcelas: number;
  clientes: ClienteInadimplente[];
  faixas: ResumoFaixa[];
  /** Média dos dias de atraso pesada pelo saldo (arredondada); 0 sem vencidas */
  atrasoMedio: number;
}

const cent = (v: number) => Math.round(v * 100);

/**
 * As vencidas em aberto agrupadas por cliente: o cliente que mais deve primeiro (empate: o de maior atraso, depois o
 * nome); dentro dele, a parcela mais antiga primeiro. O que não está vencido (por segurança, mesmo que o servidor já
 * filtre) ou não tem saldo fica fora.
 */
export function analisarInadimplentes(contas: ContaInadimplencia[], agora: Date = new Date()): AnaliseInadimplentes {
  const porCliente = new Map<string, { nome: string; parcelas: ParcelaVencida[]; centavos: number }>();
  for (const c of contas) {
    if (c.status !== "A_RECEBER" && c.status !== "ATRASADO") continue;
    const ate = diasAteVencimento(c.dataVencimento, agora);
    if (ate === null || ate >= 0) continue;
    const saldo = saldoDaConta({ status: c.status, valor: c.valor, valorRecebido: c.valorRecebido });
    if (saldo <= 0) continue;
    const dias = -ate;
    const venc = typeof c.dataVencimento === "string" ? c.dataVencimento : c.dataVencimento!.toISOString();
    const g = porCliente.get(c.clienteId) ?? { nome: c.clienteNome, parcelas: [], centavos: 0 };
    g.parcelas.push({ id: c.id, numero: c.numero, descricao: c.descricao, vencimento: venc.slice(0, 10), dias, faixa: faixaDoAtraso(dias), saldo });
    g.centavos += cent(saldo);
    porCliente.set(c.clienteId, g);
  }
  const totalCent = [...porCliente.values()].reduce((s, g) => s + g.centavos, 0);
  const clientes: ClienteInadimplente[] = [...porCliente.entries()].map(([clienteId, g]) => {
    const parcelas = g.parcelas.sort((a, b) => b.dias - a.dias || a.numero.localeCompare(b.numero, "pt-BR"));
    return {
      clienteId, nome: g.nome, parcelas, total: g.centavos / 100, maiorAtraso: parcelas[0].dias,
      percentual: totalCent ? Math.round((g.centavos / totalCent) * 1000) / 10 : 0,
    };
  }).sort((a, b) => b.total - a.total || b.maiorAtraso - a.maiorAtraso || a.nome.localeCompare(b.nome, "pt-BR"));

  const todas = clientes.flatMap((c) => c.parcelas);
  const faixas: ResumoFaixa[] = FAIXAS_ATRASO.map((f) => {
    const nela = todas.filter((p) => p.faixa === f.id);
    return { id: f.id, rotulo: f.rotulo, parcelas: nela.length, valor: nela.reduce((s, p) => s + cent(p.saldo), 0) / 100 };
  });
  const pesado = todas.reduce((s, p) => s + cent(p.saldo) * p.dias, 0);
  return {
    total: totalCent / 100, parcelas: todas.length, clientes, faixas,
    atrasoMedio: totalCent ? Math.round(pesado / totalCent) : 0,
  };
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * O filtro da tela: a busca (nome do cliente, número ou descrição da conta) e a faixa de atraso (o card clicado).
 * Cliente que fica sem parcela some; o total e o percentual de cada um passam a ser os do filtro.
 */
export function filtrarInadimplentes(a: AnaliseInadimplentes, f: { busca?: string; faixa?: FaixaAtraso | null }): ClienteInadimplente[] {
  const termo = semAcento((f.busca ?? "").trim());
  const filtrados = a.clientes.flatMap((c) => {
    const nomeBate = !termo || semAcento(c.nome).includes(termo);
    const parcelas = c.parcelas.filter((p) =>
      (!f.faixa || p.faixa === f.faixa)
      && (nomeBate || semAcento(p.numero).includes(termo) || semAcento(p.descricao).includes(termo)));
    if (!parcelas.length) return [];
    const centavos = parcelas.reduce((s, p) => s + cent(p.saldo), 0);
    return [{ ...c, parcelas, total: centavos / 100, maiorAtraso: Math.max(...parcelas.map((p) => p.dias)) }];
  });
  const totalCent = filtrados.reduce((s, c) => s + cent(c.total), 0);
  return filtrados
    .map((c) => ({ ...c, percentual: totalCent ? Math.round((cent(c.total) / totalCent) * 1000) / 10 : 0 }))
    .sort((a, b) => b.total - a.total || b.maiorAtraso - a.maiorAtraso || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** A tela da análise */
export const URL_INADIMPLENTES = "/financeiro/relatorios/inadimplentes";

/** As vencidas do cliente na lista do Contas a receber (o mesmo card "Vencidos", em todo o período) */
export const hrefVencidasDoCliente = (clienteId: string) =>
  `/financeiro/contas-receber?clienteId=${encodeURIComponent(clienteId)}&card=VENCIDO&periodo=todos`;

/** A planilha (CSV, ";" e vírgula decimal, como os outros relatórios): uma linha por conta vencida */
export function csvInadimplentes(clientes: ClienteInadimplente[]): string {
  const num = (v: number) => v.toFixed(2).replace(".", ",");
  const campo = (s: string) => (/[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const dia = (iso: string) => iso.split("-").reverse().join("/");
  const linhas = ["Cliente;Número;Descrição;Vencimento;Dias de atraso;Faixa;Saldo em aberto"];
  for (const c of clientes) {
    for (const p of c.parcelas) {
      const faixa = FAIXAS_ATRASO.find((f) => f.id === p.faixa)!.rotulo;
      linhas.push([campo(c.nome), campo(p.numero), campo(p.descricao), dia(p.vencimento), String(p.dias), faixa, num(p.saldo)].join(";"));
    }
  }
  return linhas.join("\n");
}
