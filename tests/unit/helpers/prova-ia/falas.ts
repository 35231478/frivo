/**
 * As tarefas pelo chat: as três falas de cada tarefa vêm de docs/frivo-ia/tarefas-pelo-chat.csv (o jeito do escritório,
 * com erro de digitação e por voz). `ler` faz a parte do modelo que não depende do Frivo: tira da fala os números (por
 * extenso também) e o trecho do nome, SEM corrigir: "enell" e "bom presso" chegam assim na ferramenta.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export interface TarefaCsv { numero: string; tarefa: string; falas: { jeito: "escritório" | "erro" | "voz"; texto: string }[]; situacaoDepois: string }

export function tarefasDoCsv(): TarefaCsv[] {
  const linhas = readFileSync(path.resolve(__dirname, "../../../../docs/frivo-ia/tarefas-pelo-chat.csv"), "utf8").replace(/^\ufeff/, "").trim().split(/\r?\n/).slice(1);
  return linhas.map((l) => {
    const c = [...l.matchAll(/"((?:[^"]|"")*)"(?:;|$)/g)].map((m) => m[1].replace(/""/g, "\""));
    return { numero: c[0], tarefa: c[2], falas: [{ jeito: "escritório", texto: c[4] }, { jeito: "erro", texto: c[5] }, { jeito: "voz", texto: c[6] }], situacaoDepois: c[12] ?? "" };
  });
}

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const VALE: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15,
  dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900,
};

/** A fala sem acento, com os números por extenso em algarismos ("dois mil setecentos e cinquenta" = 2750) */
export function ler(fala: string): string {
  const saida: string[] = [];
  let soma = 0, grupo = 0, dentro = false;
  const fecha = () => { if (dentro) saida.push(String(soma + grupo)); soma = grupo = 0; dentro = false; };
  const p = sem(fala).replace(/,/g, " , ").split(/\s+/).filter(Boolean);
  p.forEach((w, i) => {
    // "um"/"uma" solto é artigo
    if (w in VALE && !(!dentro && VALE[w] === 1)) { grupo += VALE[w]; dentro = true; }
    else if (w === "mil") { soma += (grupo || 1) * 1000; grupo = 0; dentro = true; }
    else if (w === "e" && dentro && ((p[i + 1] ?? "") in VALE)) { /* "cento e oitenta" */ }
    else { fecha(); saida.push(w); }
  });
  fecha();
  return saida.join(" ").replace(/ ,/g, ",");
}

/** O primeiro trecho que casa (o grupo 1), já sem acento; sem casar, a prova falha: a fala mudou no CSV */
export function trecho(fala: string, re: RegExp): string {
  const m = re.exec(ler(fala));
  if (!m) throw new Error(`Sem ${re} em "${ler(fala)}"`);
  return m[1].trim();
}
export const numero = (fala: string, re: RegExp) => Number(trecho(fala, re));
