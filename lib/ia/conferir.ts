/**
 * Frivo IA, Fase 7 — "sem inventar", conferido depois do modelo: todo valor em reais e toda contagem ("3 contas",
 * "5 OS") que a resposta cita tem de estar no que as ferramentas devolveram ou na própria pergunta. O que sobrar não
 * veio do sistema. Puro, sem banco: o assistente chama no fim de cada resposta e o registro guarda o que sobrou.
 */
import { semAcento } from "@/lib/ia/entender";

/** "R$ 1.234,56" → 1234.56 */
const reais = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

const DINHEIRO = /R\$\s?(-?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|-?\d+(?:,\d{1,2})?)/g;
const UNIDADES = "contas?|os|ordens?|clientes?|atividades?|visitas?|pendencias?|equipamentos?|contratos?|tecnicos?|faturas?|titulos?|boletos?|chamados?|planos?|pmocs?";
const CONTAGEM = new RegExp(`\\b(\\d{1,6})\\s+(?:${UNIDADES})\\b`, "g");

/** Todos os números que os dados trazem (os números e os que aparecem dentro dos textos) */
function numerosDosDados(dados: unknown, saida = new Set<number>()): Set<number> {
  if (typeof dados === "number" && Number.isFinite(dados)) saida.add(Math.round(dados * 100) / 100);
  else if (typeof dados === "string") {
    for (const m of dados.matchAll(DINHEIRO)) saida.add(reais(m[1]));
    // datas e horas não contam: o "12" de 15/12 não pode confirmar "12 contas"
    const semDatas = dados.replace(DINHEIRO, " ").replace(/\b\d{4}-\d{2}(?:-\d{2})?\b/g, " ").replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ").replace(/\b\d{1,2}:\d{2}\b/g, " ");
    for (const m of semDatas.matchAll(/-?\d+(?:,\d+)?/g)) saida.add(Math.round(Number(m[0].replace(",", ".")) * 100) / 100);
  } else if (Array.isArray(dados)) {
    saida.add(dados.length);
    for (const x of dados) numerosDosDados(x, saida);
  } else if (dados && typeof dados === "object") for (const v of Object.values(dados)) numerosDosDados(v, saida);
  return saida;
}

/**
 * Os trechos da resposta com número que não veio das ferramentas nem da pergunta (vazio = tudo confere). Datas, horas
 * e números de OS não entram: só dinheiro e contagem, que é onde um número inventado engana.
 */
export function numerosSemFonte(resposta: string, dados: unknown[], pergunta = ""): string[] {
  const conhecidos = numerosDosDados([dados, pergunta]);
  const tem = (n: number) => [...conhecidos].some((k) => Math.abs(k - n) < 0.005);
  const sobra: string[] = [];
  for (const m of resposta.matchAll(DINHEIRO)) if (!tem(reais(m[1]))) sobra.push(m[0]);
  for (const m of semAcento(resposta.toLowerCase()).matchAll(CONTAGEM)) {
    const n = Number(m[1]);
    // "1 conta", "nenhuma" e o zero não enganam ninguém
    if (n > 1 && !tem(n)) sobra.push(m[0]);
  }
  return [...new Set(sobra)];
}
