/**
 * Fase 8 — a simulação de empresa pequena, média e grande, para o dono do Frivo ver a margem dos planos e escolher o
 * limite de uso da IA no teste grátis. Os números do PR saem daqui (tests/unit/custos-simulacao.test.ts).
 *
 * O que é medido e o que é hipótese:
 *  - custo por uso da IA: MEDIDO na prova da Frivo IA (150 perguntas, PR da Fase 7): média US$ 0,0129 e pior caso
 *    US$ 0,0324 por pergunta, com o preço do modelo da tabela da Anthropic. Resumo da OS, orçamento e leitura de
 *    documento ainda não têm medida própria: a simulação usa o mesmo custo por uso (dá para trocar quando o painel
 *    tiver um mês real);
 *  - uso por empresa (perguntas, OS, fotos, notas): HIPÓTESE, escrita aqui para ser conferida com o painel;
 *  - preço de armazenamento, nota, e-mail e banco: A DEFINIR (sem fonte). A simulação mostra a quantidade e deixa
 *    o custo em aberto, como o painel;
 *  - cotação do dólar: a simulação usa uma faixa (R$ 5 a R$ 6) só para a conta do PR; o painel usa a cotação que o
 *    dono cadastrar.
 */

/** Custo por uso da Frivo IA medido na prova (US$) */
export const CUSTO_USO_IA = { medio: 0.0129, maximo: 0.0324 } as const;

export interface Perfil {
  nome: string;
  plano: "Essencial" | "Completo";
  mensalidade: number;
  tecnicos: number;
  /** OS concluídas no mês (cada uma gera o resumo automático da OS no Completo) */
  os: number;
  /** Perguntas ao chat da Frivo IA no mês */
  perguntas: number;
  /** Orçamentos montados com a IA */
  orcamentos: number;
  /** Leituras de documento e foto (despesa, etiqueta, placa, CRLV) */
  leituras: number;
  /** Fotos por OS e o tamanho médio de cada uma (MB, depois de reduzida no aparelho) */
  fotosPorOs: number;
  mbPorFoto: number;
  notas: number;
}

export const PERFIS: Perfil[] = [
  { nome: "Pequena", plano: "Essencial", mensalidade: 397, tecnicos: 4, os: 120, perguntas: 0, orcamentos: 0, leituras: 0, fotosPorOs: 6, mbPorFoto: 0.3, notas: 60 },
  { nome: "Média", plano: "Completo", mensalidade: 697, tecnicos: 10, os: 350, perguntas: 300, orcamentos: 40, leituras: 60, fotosPorOs: 8, mbPorFoto: 0.3, notas: 150 },
  { nome: "Grande", plano: "Completo", mensalidade: 697, tecnicos: 15, os: 700, perguntas: 700, orcamentos: 100, leituras: 150, fotosPorOs: 8, mbPorFoto: 0.3, notas: 300 },
];

export interface Simulacao {
  perfil: Perfil;
  /** Usos da IA no mês (o que o limite do teste conta: chat, orçamento, resumo automático da OS) */
  usosIa: number;
  /** Usos que o próprio sistema faz sozinho (o resumo da OS ao concluir) */
  usosAutomaticos: number;
  iaUsd: { medio: number; maximo: number };
  /** Custo da IA em reais e em % da mensalidade, na faixa de cotação */
  iaReais: { min: number; max: number };
  iaParte: { min: number; max: number };
  /** GB novos guardados no mês (fotos das OS) */
  gbMes: number;
  notas: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10_000) / 10_000;

export function simular(p: Perfil, cotacao: { min: number; max: number } = { min: 5, max: 6 }): Simulacao {
  const temIa = p.plano === "Completo";
  const usosAutomaticos = temIa ? p.os : 0;
  const usosIa = temIa ? p.perguntas + p.orcamentos + p.leituras + usosAutomaticos : 0;
  const iaUsd = { medio: r4(usosIa * CUSTO_USO_IA.medio), maximo: r4(usosIa * CUSTO_USO_IA.maximo) };
  // Faixa: o uso médio na cotação menor até o pior caso na cotação maior
  const iaReais = { min: r2(iaUsd.medio * cotacao.min), max: r2(iaUsd.maximo * cotacao.max) };
  return {
    perfil: p, usosIa, usosAutomaticos, iaUsd, iaReais,
    iaParte: { min: iaReais.min / p.mensalidade, max: iaReais.max / p.mensalidade },
    gbMes: r2((p.os * p.fotosPorOs * p.mbPorFoto) / 1024),
    notas: p.notas,
  };
}

/** O que um limite de usos da IA no teste custa no máximo, em reais e em % da mensalidade do plano com IA */
export function custoDoLimite(limite: number, mensalidade = 697, cotacao: { min: number; max: number } = { min: 5, max: 6 }) {
  const medio = r2(limite * CUSTO_USO_IA.medio * cotacao.min);
  const pior = r2(limite * CUSTO_USO_IA.maximo * cotacao.max);
  return { limite, usdMedio: r4(limite * CUSTO_USO_IA.medio), usdPior: r4(limite * CUSTO_USO_IA.maximo), medio, pior, parteMedia: medio / mensalidade, partePior: pior / mensalidade };
}

/** O limite do teste grátis (pedidos feitos pela pessoa nos 30 dias), decidido pelo Edione em 22/12 */
export const LIMITE_IA_TESTE_RECOMENDADO = 400;

/**
 * O custo de um teste grátis inteiro no plano com IA: os pedidos feitos pela pessoa (no máximo o limite) e o que a IA
 * faz sozinha, que não conta no limite e não tem teto (um resumo por OS concluída). `os` = OS concluídas no teste.
 */
export function custoDoTeste(limite: number, os: number, mensalidade = 697, cotacao: { min: number; max: number } = { min: 5, max: 6 }) {
  const usos = limite + os;
  const medio = r2(usos * CUSTO_USO_IA.medio * cotacao.min);
  const pior = r2(usos * CUSTO_USO_IA.maximo * cotacao.max);
  return { limite, os, usos, medio, pior, parteMedia: medio / mensalidade, partePior: pior / mensalidade };
}
