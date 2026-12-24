/**
 * Frivo IA, Fase 7 — "sem inventar", conferido depois do modelo: todo valor em reais, toda contagem ("3 contas",
 * "5 OS"), porcentagem, data e código de registro (OS-107, CT-001) que a resposta cita tem de estar no que as
 * ferramentas devolveram ou na conversa. O que sobrar não veio do sistema: o assistente pede a correção uma vez e,
 * se continuar, a frase não vai para a tela. Puro, sem banco.
 */
import { chaveDiaBR } from "@/lib/fuso";
import { semAcento } from "@/lib/ia/entender";

/** "R$ 1.234,56" → 1234.56 */
const reais = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

const DINHEIRO = /R\$\s?(-?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|-?\d+(?:,\d{1,2})?)/g;
const UNIDADES = "contas?|os|ordens?|clientes?|atividades?|visitas?|pendencias?|equipamentos?|contratos?|tecnicos?|faturas?|titulos?|boletos?|chamados?|planos?|pmocs?";
// na mesma linha, e não o fim de uma data ("01/03/2027" e, embaixo, "Equipamentos")
const CONTAGEM = new RegExp(`(?<![\\d/.,-])(\\d{1,3}(?:\\.\\d{3})+|\\d{1,6})[ \\t\\u00a0]+(?:${UNIDADES})\\b`, "g");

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

const PORCENTO = /(-?\d{1,3}(?:,\d{1,2})?)\s?%/g;
const DATA_BR = /(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?![\d/])/g;
const CODIGO = /\b(OS|ORC|CT|OBR|CHM|PMOC)-(\d[\d-]*)/g;
const doisDigitos = (s: string) => s.padStart(2, "0");

/** As datas que os dados trazem, com ano ("2026-12-15") e sem ("12-15"); e os vizinhos de hoje ("amanhã, 16/12") */
function datasDosDados(texto: string, agora: Date): Set<string> {
  const saida = new Set<string>();
  const por = (a: string | undefined, m: string, d: string) => { const md = `${doisDigitos(m)}-${doisDigitos(d)}`; saida.add(md); if (a) saida.add(`${a}-${md}`); };
  for (const m of texto.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) por(m[1], m[2], m[3]);
  // a hora gravada em UTC pode cair no dia anterior de Brasília
  for (const m of texto.matchAll(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g)) por(...(chaveDiaBR(new Date(m[0])).split("-") as [string, string, string]));
  for (const m of texto.matchAll(DATA_BR)) por(m[3], m[2], m[1]);
  for (let i = -7; i <= 7; i++) por(...(chaveDiaBR(new Date(agora.getTime() + i * 86_400_000)).split("-") as [string, string, string]));
  return saida;
}

/** Os trechos da resposta com número, data ou código que não veio das ferramentas nem da conversa (vazio = tudo confere) */
export function numerosSemFonte(resposta: string, dados: unknown[], pergunta = "", agora = new Date()): string[] {
  const conhecidos = numerosDosDados([dados, pergunta]);
  const tem = (n: number) => [...conhecidos].some((k) => Math.abs(k - n) < 0.005);
  const sobra: string[] = [];
  // -340 nos dados é "-R$ 340,00" ou "prejuízo de R$ 340,00" na frase
  for (const m of resposta.matchAll(DINHEIRO)) if (!tem(reais(m[1])) && !tem(-reais(m[1]))) sobra.push(m[0]);
  for (const m of semAcento(resposta.toLowerCase()).matchAll(CONTAGEM)) {
    const n = reais(m[1]);
    // "1 conta", "nenhuma" e o zero não enganam ninguém
    if (n > 1 && !tem(n)) sobra.push(m[0]);
  }
  // "46%" vale para 46, 46,2 e 0,462
  for (const m of resposta.matchAll(PORCENTO)) {
    const n = Number(m[1].replace(",", ".")), casas = m[1].includes(",") ? 0.06 : 0.51;
    if (n !== 0 && n !== 100 && ![...conhecidos].some((k) => Math.abs(k - n) < casas || Math.abs(k * 100 - n) < casas)) sobra.push(m[0]);
  }
  const bruto = `${JSON.stringify(dados)}\n${pergunta}`;
  const datas = datasDosDados(bruto, agora);
  for (const m of resposta.matchAll(DATA_BR)) {
    const md = `${doisDigitos(m[2])}-${doisDigitos(m[1])}`;
    if (Number(m[1]) < 1 || Number(m[1]) > 31 || Number(m[2]) < 1 || Number(m[2]) > 12 || m[0] === "24/7") continue;
    if (!datas.has(m[3] ? `${m[3]}-${md}` : md)) sobra.push(m[0]);
  }
  // o número da OS como a pessoa disse ("a 107") também vale
  for (const m of resposta.matchAll(CODIGO)) if (!bruto.includes(m[0]) && !new RegExp(`(?<!\\d)${m[2].replace(/-$/, "")}(?!\\d)`).test(bruto)) sobra.push(m[0]);
  return [...new Set(sobra)];
}
