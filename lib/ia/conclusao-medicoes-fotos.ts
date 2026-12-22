/**
 * Frivo IA, Fase 4: o rascunho do relatório no Concluir também lê as MEDIÇÕES e as FOTOS da visita, além das respostas
 * (lib/ia/resumo-conclusao). Só o que foi gravado na atividade:
 *  - medição fora da faixa: o equipamento (local), o item, o valor e a faixa, como vieram do checklist;
 *  - as demais medições: só quantas ficaram dentro da faixa (o número de cada uma não vai);
 *  - fotos: quantas, do antes, do depois e do problema, e as legendas digitadas (texto de pessoa: dado, nunca instrução).
 * O texto livre perde telefone, e-mail, valor em reais e os sinais "<" e ">" (ninguém fecha o bloco <dados> por dentro).
 * Puro, sem banco: o servidor busca e passa aqui.
 */
import { curto, limparTexto } from "@/lib/tecnico/antes-de-comecar";

/** Quantas medições fora da faixa e quantas legendas vão no pedido (o resto vira "e mais N") */
export const MAX_FORA_DA_FAIXA_IA = 8;
export const MAX_LEGENDAS_IA = 8;

export interface MedicaoDaVisita {
  /** Onde: a sala ou o nome do equipamento, e o setor */
  onde: string;
  item: string;
  valor: number | null;
  unidade: string | null;
  faixaMin: number | null;
  faixaMax: number | null;
  foraDaFaixa: boolean;
}

export interface FotoDaVisita {
  momento: "ANTES" | "DEPOIS" | string | null;
  problema: boolean;
  legenda: string | null;
}

const texto = (t: string | null | undefined, n = 120) => curto(limparTexto(t).replace(/[<>]/g, ""), n);
const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** "18,5 °C (faixa de 7 a 12 °C)" */
function leitura(m: MedicaoDaVisita): string {
  const u = m.unidade ? ` ${texto(m.unidade, 12)}` : "";
  const valor = m.valor != null ? `${num(m.valor)}${u}` : "sem valor";
  const faixa = m.faixaMin != null && m.faixaMax != null ? ` (faixa de ${num(m.faixaMin)} a ${num(m.faixaMax)}${u})`
    : m.faixaMin != null ? ` (mínimo ${num(m.faixaMin)}${u})` : m.faixaMax != null ? ` (máximo ${num(m.faixaMax)}${u})` : "";
  return `${valor}${faixa}`;
}

/** As linhas das medições e das fotos para o bloco <dados> (vazio = nada a acrescentar) */
export function linhasMedicoesEFotos(medicoes: readonly MedicaoDaVisita[], fotos: readonly FotoDaVisita[]): string[] {
  const linhas: string[] = [];
  const comValor = medicoes.filter((m) => m.valor != null || m.foraDaFaixa);
  const fora = comValor.filter((m) => m.foraDaFaixa);
  if (fora.length) {
    linhas.push("Medições fora da faixa:");
    for (const m of fora.slice(0, MAX_FORA_DA_FAIXA_IA)) linhas.push(`- ${texto(m.onde, 80) || "Equipamento"}: ${texto(m.item, 80)} ${leitura(m)}`);
    if (fora.length > MAX_FORA_DA_FAIXA_IA) linhas.push(`- e mais ${fora.length - MAX_FORA_DA_FAIXA_IA}`);
  }
  const dentro = comValor.length - fora.length;
  if (dentro > 0) linhas.push(`Medições dentro da faixa: ${dentro}`);

  if (fotos.length) {
    const antes = fotos.filter((f) => f.momento === "ANTES").length;
    const depois = fotos.filter((f) => f.momento === "DEPOIS").length;
    const problema = fotos.filter((f) => f.problema).length;
    const partes = [antes && `${antes} do antes`, depois && `${depois} do depois`, problema && `${problema} do problema`].filter(Boolean);
    linhas.push(`Fotos registradas: ${fotos.length}${partes.length ? ` (${partes.join(", ")})` : ""}`);
    const legendas = [...new Set(fotos.map((f) => texto(f.legenda)).filter(Boolean))];
    if (legendas.length) {
      linhas.push("Legendas das fotos:");
      for (const l of legendas.slice(0, MAX_LEGENDAS_IA)) linhas.push(`- ${l}`);
      if (legendas.length > MAX_LEGENDAS_IA) linhas.push(`- e mais ${legendas.length - MAX_LEGENDAS_IA}`);
    }
  }
  return linhas;
}

/** O bloco <dados> das respostas com as linhas das medições e das fotos dentro, antes do fecho */
export function comMedicoesEFotos(dados: string, linhas: readonly string[]): string {
  if (!dados || !linhas.length) return dados;
  const i = dados.lastIndexOf("</dados>");
  return i < 0 ? dados : `${dados.slice(0, i)}${linhas.join("\n")}\n${dados.slice(i)}`;
}
