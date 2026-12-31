/** As linhas do contracheque e o que cada uma é na folha do Frivo. Regras puras, usadas na conta do mês e na tela */
export interface Rubrica { codigo: string; descricao: string; referencia: string | null; vencimento: number; desconto: number }

const cent = (v: number) => Math.round(v * 100);
const reais = (c: number) => c / 100;

/** Sem acento, sem ponto e em minúsculas: "I.N.S.S." e "Sal. Contr. INSS" ficam comparáveis */
export const chaveTexto = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\./g, "").replace(/\s+/g, " ").trim().toLowerCase();

const INSS = /\binss\b/, IRRF = /\birr?f\b|\bimposto de renda\b/;
/** O adiantamento do salário do mês; o de férias e o do 13º, não */
const ADIANTAMENTO = /\b(adiantamentos?|adiant|adto)\b|^vales?$|\bvale salario\b/, OUTRO_ADIANTAMENTO = /ferias|13|decimo|natal/;
const EXTRAS = /\bextras?\b/, PRO_LABORE = /\bpro.?labore\b/;
/** O que a empresa desconta e paga a outro: nem o líquido nem as guias do FGTS e do INSS trazem */
const RETIDOS: readonly (readonly [string, RegExp])[] = [
  ["IRRF descontado", IRRF], ["Pensão alimentícia", /\bpensao\b/], ["Empréstimo consignado", /consignad|\bemprest/], ["Contribuição sindical", /sindic|\bassistencial\b|\bconfederativa\b/],
];
const liquidoDe = (rs: readonly Rubrica[], re: RegExp) => reais(Math.max(0, rs.filter((r) => re.test(chaveTexto(r.descricao))).reduce((s, r) => s + cent(r.desconto) - cent(r.vencimento), 0)));

export interface ResumoDasRubricas { inss: number; adiantamento: number; extras: number; soProLabore: boolean; retidos: { nome: string; valor: number }[] }
export function resumoDasRubricas(rs: readonly Rubrica[]): ResumoDasRubricas {
  const venc = rs.filter((r) => cent(r.vencimento) > 0);
  return {
    inss: liquidoDe(rs, INSS),
    adiantamento: reais(rs.filter((r) => { const d = chaveTexto(r.descricao); return ADIANTAMENTO.test(d) && !OUTRO_ADIANTAMENTO.test(d); }).reduce((s, r) => s + cent(r.desconto), 0)),
    extras: reais(venc.filter((r) => EXTRAS.test(chaveTexto(r.descricao))).reduce((s, r) => s + cent(r.vencimento), 0)),
    soProLabore: venc.length > 0 && venc.every((r) => PRO_LABORE.test(chaveTexto(r.descricao))),
    retidos: RETIDOS.map(([nome, re]) => ({ nome, valor: liquidoDe(rs, re) })).filter((x) => x.valor > 0),
  };
}

/** Palavras que não dizem qual é o item */
const COMUNS = new Set(["salario", "mensal", "extra", "extras", "valor", "premio", "adicional", "fixo", "fixa", "colaborador"]);
const raizes = (s: string) => chaveTexto(s).replace(/pro.?labore/, "prolabore").split(/[^a-z0-9]+/).filter((p) => p.length >= 5 && !COMUNS.has(p)).map((p) => p.slice(0, 6));
/** O item do Frivo já veio pago no contracheque: "Gratificação" e "GRATIFICACAO DE FUNCAO", "Comissão" e "COMISSOES" */
export function jaNoContracheque(nome: string, rs: readonly Rubrica[]): boolean {
  const dele = raizes(nome);
  return dele.length > 0 && rs.some((r) => cent(r.vencimento) > 0 && raizes(r.descricao).some((x) => dele.includes(x)));
}
