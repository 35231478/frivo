/**
 * Quem entra na folha de um mês ("AAAA-MM"). Regra pura, usada pela lista do Custo de pessoal, pela foto do mês, pelo
 * relatório e pelos lançamentos do mês.
 *
 *  - quem foi admitido DEPOIS do mês não entra (sem data de admissão, entra);
 *  - quem está ativo entra;
 *  - quem foi demitido depois do fim do mês trabalhou o mês inteiro: entra, mesmo já inativo hoje;
 *  - quem foi demitido durante o mês entra, com a marca "demitido neste mês" e a hora extra lançada antes (D-42). Em
 *    Lançar no financeiro ele vem desmarcado, porque o acerto é pago na rescisão;
 *  - quem foi admitido durante o mês entra com o salário do mês inteiro e vem desmarcado lá, com o proporcional ao lado.
 */
type Pessoa = { ativo: boolean; dataAdmissao: Date | null; dataDemissao: Date | null };

/** O primeiro instante do mês seguinte. As datas do cadastro são o dia em UTC */
export function mesSeguinte(competencia: string): Date {
  const [ano, mes] = competencia.split("-").map(Number);
  return new Date(Date.UTC(ano, mes, 1));
}

const inicioDoMes = (competencia: string) => new Date(`${competencia}-01T00:00:00Z`);

export const DEMITIDO_NO_MES = "demitido neste mês";
/** Demitido durante o mês da folha. Quem foi readmitido volta sem a data da demissão */
export const demitidoNoMes = (p: { ativo: boolean; dataDemissao: Date | null }, competencia: string) =>
  !p.ativo && !!p.dataDemissao && p.dataDemissao >= inicioDoMes(competencia) && p.dataDemissao < mesSeguinte(competencia);

/**
 * Admitido depois do dia 1º da folha: o dia da admissão ("AAAA-MM-DD"); null = trabalhou o mês desde o começo. A folha
 * calcula o mês inteiro; em Lançar no financeiro o salário dele vem desmarcado, com o proporcional para conferir.
 */
export function admissaoNoMeio(dataAdmissao: Date | null | undefined, competencia: string): string | null {
  const dia = dataAdmissao?.toISOString().slice(0, 10) ?? null;
  return dia && dia.slice(0, 7) === competencia && dia.slice(8) !== "01" ? dia : null;
}

/** O salário proporcional da admissão: os dias trabalhados sobre 30. Com 30 dias ou mais, o salário é o do mês inteiro (null) */
export function proporcionalDaAdmissao(salario: number, admitidoEm: string): { dias: number; valor: number } | null {
  const [ano, mes, dia] = admitidoEm.split("-").map(Number);
  const dias = new Date(Date.UTC(ano, mes, 0)).getUTCDate() - dia + 1;
  return dias >= 30 || !(salario > 0) ? null : { dias, valor: Math.round((salario * 100 * dias) / 30) / 100 };
}

/** O filtro do Prisma (Tecnico). Quem usa junta o empresaId */
export function quemEntraNaFolha(competencia: string) {
  const depois = mesSeguinte(competencia);
  return {
    AND: [
      { OR: [{ dataAdmissao: null }, { dataAdmissao: { lt: depois } }] },
      { OR: [{ ativo: true }, { dataDemissao: { gte: inicioDoMes(competencia) } }] },
    ],
  };
}

/** Por que a pessoa não entra na folha do mês; null = entra. A mesma regra do filtro */
export function motivoForaDaFolha(p: Pessoa, competencia: string): string | null {
  const depois = mesSeguinte(competencia);
  if (p.dataAdmissao && p.dataAdmissao >= depois) return "A admissão é depois deste mês: não entra na folha dele.";
  if (!p.ativo && !(p.dataDemissao && p.dataDemissao >= inicioDoMes(competencia))) return "Colaborador inativo não entra na folha deste mês. Reative para lançar.";
  return null;
}
