/**
 * A FAIXA DE TEMPERATURA da câmara fria, no cadastro dela (24/12): cada câmara tem a sua (resfriados, congelados), e a
 * faixa do checklist vale para o tipo inteiro. Aqui, em °C, a do equipamento entra no lugar da do item nas medições da
 * temperatura interna; o aviso é o de sempre das medições (lib/checklist/faixas): só alerta, nunca impede a conclusão.
 */
import { avaliarFaixa, converter, faixaNaUnidade, textoFaixa } from "@/lib/checklist/faixas";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** O cadastro mostra a faixa: a câmara (o tipo de fábrica ou um tipo da empresa com "câmara" no nome) ou quem já tem faixa */
export const temFaixaDeTemperatura = (tipo: { chave?: string | null; nome?: string | null }) =>
  tipo.chave === "CAMARA_FRIA" || /\bcamara/.test(semAcento(tipo.nome ?? ""));

/** Limites do campo: abaixo e acima disso é erro de digitação */
export const TEMPERATURA_MIN_C = -90;
export const TEMPERATURA_MAX_C = 60;
export const MSG_TEMPERATURA = `Informe uma temperatura entre ${TEMPERATURA_MIN_C} e ${TEMPERATURA_MAX_C} °C.`;
export const MSG_FAIXA_TROCADA = "A temperatura máxima deve ser maior que a mínima.";
/** O campo digitado ("-18", "2,5"): vazio = null; fora do limite ou sem número = NaN */
export function lerTemperatura(v: unknown): number | null {
  const t = String(v ?? "").trim().replace("−", "-").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= TEMPERATURA_MIN_C && n <= TEMPERATURA_MAX_C ? n : NaN;
}
export const faixaTrocada = (min: number | null | undefined, max: number | null | undefined) => typeof min === "number" && typeof max === "number" && min >= max;

export interface FaixaDoEquipamento { temperaturaMin?: number | null; temperaturaMax?: number | null }
interface ItemMedido { texto: string; tipoResposta: string; unidade: string | null }

/** A medição é da temperatura interna da câmara (e não do ajuste do controlador, nem do ar externo) */
export function medeTemperaturaInterna(item: ItemMedido): boolean {
  if (item.tipoResposta !== "MEDICAO" || converter(0, "°C", item.unidade) === null) return false;
  const t = semAcento(item.texto);
  return /\btemperatura\b/.test(t) && /\b(camara|interna)\b/.test(t) && !/\b(setpoint|ajustad|programad)/.test(t);
}

/** O item com a faixa do equipamento no lugar da dele, na unidade do item (sem faixa no cadastro: o item como é) */
export function itemNaFaixaDoEquipamento<T extends ItemMedido & { valorMin?: unknown; valorMax?: unknown }>(item: T, e: FaixaDoEquipamento): T | (Omit<T, "valorMin" | "valorMax"> & { valorMin: number | null; valorMax: number | null }) {
  const min = e.temperaturaMin ?? null, max = e.temperaturaMax ?? null;
  if ((min === null && max === null) || !medeTemperaturaInterna(item)) return item;
  const naUnidade = (v: number | null) => (v === null ? null : converter(v, "°C", item.unidade));
  return { ...item, valorMin: naUnidade(min), valorMax: naUnidade(max) };
}

/** "-22 a -18 °C" (o cadastro do equipamento) */
export const textoFaixaDoEquipamento = (e: FaixaDoEquipamento) => textoFaixa({ min: e.temperaturaMin ?? null, max: e.temperaturaMax ?? null }, "°C");

/**
 * O aviso no Concluir do app: as câmaras que ficaram fora da faixa. Vale a ÚLTIMA medição da temperatura interna, na
 * ordem do checklist: a que chegou quente e saiu fria não avisa.
 */
export function camarasForaDaFaixa(equipamentos: readonly Pick<EquipamentoTela, "equipamento" | "itens" | "respostas" | "feito">[]): { id: string; texto: string }[] {
  return equipamentos.flatMap((e) => {
    if (!e.feito) return [];
    const ultimo = e.itens.filter((i) => medeTemperaturaInterna({ texto: i.texto, tipoResposta: i.tipoResposta ?? "", unidade: i.unidade ?? null }))
      .filter((i) => typeof e.respostas[i.id]?.valor === "number").at(-1);
    if (!ultimo) return [];
    const r = e.respostas[ultimo.id]!, unidade = r.unidade ?? ultimo.unidade ?? null;
    const faixa = faixaNaUnidade({ valorMin: ultimo.valorMin ?? null, valorMax: ultimo.valorMax ?? null, unidade: ultimo.unidade ?? null }, unidade);
    const s = avaliarFaixa(r.valor, faixa);
    if (s !== "acima" && s !== "abaixo") return [];
    const valor = `${r.valor!.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}${unidade ? ` ${unidade}` : ""}`;
    return [{ id: e.equipamento.id, texto: `${e.equipamento.titulo}: temperatura ${s === "acima" ? "alta" : "baixa"}, ${valor} (esperado ${textoFaixa(faixa, unidade)})` }];
  });
}
