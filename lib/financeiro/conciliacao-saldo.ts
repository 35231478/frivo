/**
 * Conciliação bancária, PR4: o saldo do dia, banco x Frivo. Regra pura (o servidor e os testes usam as mesmas).
 *
 * O saldo do banco vem do arquivo OFX (<LEDGERBAL>, guardado na importação): é exato no dia que o banco informa.
 * Os dias antes dele saem do próprio extrato, andando para trás: o saldo do fim do dia D menos as linhas do banco
 * depois de D até o dia do saldo. Isso só vale dentro do período do arquivo que trouxe o saldo (fora dele, faltariam
 * linhas). A linha arquivada não entra: arquivar é dizer que ela não é movimento de verdade (repetida ou de teste).
 * Depois do último saldo informado, o banco não tem saldo (fica "—").
 *
 * O saldo do Frivo é o mesmo do "Saldo atual no Frivo" (lib/financeiro/movimentos, saldosNoDia), no fim de cada dia.
 */
import { somarDias } from "@/lib/financeiro/conciliacao";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

/** Um saldo informado pelo banco: o da importação, com o período do arquivo */
export interface AncoraSaldoBanco {
  /** "AAAA-MM-DD": o fim do dia do saldo */
  dia: string;
  saldo: number;
  /** O primeiro dia do período do arquivo */
  inicio: string;
}

export interface LinhaParaSaldo { dia: string; valor: number }

export interface SaldoBancoNoDia {
  saldo: number;
  /** true: o próprio banco informou este saldo (o dia do arquivo); false: calculado pelas linhas */
  doArquivo: boolean;
}

/**
 * O saldo do banco no fim do dia `dia`, pela âncora mais próxima depois dele cujo arquivo cobre o dia (com o dia
 * anterior ao início do período: o saldo de abertura). As âncoras vêm da importação mais nova para a mais velha: no
 * empate de dia, vale a mais nova. null = nenhum arquivo cobre o dia.
 */
export function saldoDoBancoNoDia(ancoras: AncoraSaldoBanco[], linhas: LinhaParaSaldo[], dia: string): SaldoBancoNoDia | null {
  let a: AncoraSaldoBanco | null = null;
  for (const x of ancoras) {
    if (x.dia < dia || somarDias(x.inicio, -1) > dia) continue;
    if (!a || x.dia < a.dia) a = x;
  }
  if (!a) return null;
  const depois = linhas.reduce((s, l) => (l.dia > dia && l.dia <= a!.dia ? s + cent(l.valor) : s), 0);
  return { saldo: reais(cent(a.saldo) - depois), doArquivo: a.dia === dia };
}

export interface SaldoDoDia {
  dia: string;
  /** null = o banco não tem saldo neste dia */
  banco: number | null;
  frivo: number;
  /** banco − Frivo; null sem o saldo do banco */
  diferenca: number | null;
  doArquivo: boolean;
}

/**
 * Os dias para comparar, de `de` até `ate`: os que tiveram linha do banco, movimento do Frivo na conta ou saldo
 * informado pelo banco. O primeiro e o último dia do período entram sempre (o ponto de partida e o fechamento).
 */
export function diasParaComparar(de: string, ate: string, dias: string[]): string[] {
  if (ate < de) return [];
  return [...new Set([de, ate, ...dias.filter((d) => d >= de && d <= ate)])].sort();
}

export function saldosPorDia(ancoras: AncoraSaldoBanco[], linhas: LinhaParaSaldo[], frivo: (dia: string) => number, dias: string[]): SaldoDoDia[] {
  return dias.map((dia) => {
    const b = saldoDoBancoNoDia(ancoras, linhas, dia);
    const f = frivo(dia);
    return { dia, banco: b?.saldo ?? null, frivo: f, diferenca: b ? reais(cent(b.saldo) - cent(f)) : null, doArquivo: b?.doArquivo ?? false };
  });
}

/** O primeiro dia comparado em que o saldo do Frivo não bate com o do banco: onde começar a procurar */
export function primeiroDiaDiferente(dias: SaldoDoDia[]): string | null {
  return dias.find((d) => d.diferenca !== null && cent(d.diferenca) !== 0)?.dia ?? null;
}

export const MSG_SALDO_BANCO = {
  explica: "O saldo do banco vem do arquivo OFX; os dias antes dele saem das linhas do extrato. Linha arquivada não entra.",
  semSaldo: "Sem saldo do banco neste dia: importe um extrato que cubra o período.",
  bate: "Bate com o Frivo",
  comecou: "Primeiro dia com diferença",
  /** "Frivo" é nome próprio: o rótulo fica aqui (o detector de Title Case olha o JSX) */
  colunaFrivo: "Saldo no Frivo",
} as const;
