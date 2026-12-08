/**
 * A27 — o equipamento chamado PELA SALA, como o técnico acha o aparelho no local: "Diretoria · Split 9.000". A sala
 * primeiro, depois o tipo curto e a capacidade; sem travessão e sem o "(parede)" do tipo. Puro (servidor e aparelho).
 *  - tipo curto: o rótulo do tipo sem o que vem entre parênteses e sem o "Hi-Wall" (o split comum é só "Split");
 *  - capacidade curta: o número sem "BTU/h" ("9.000"); em TR fica "5 TR";
 *  - sem sala: o nome cadastrado; sem nome, o tipo curto e a capacidade.
 */
import { formatarCapacidade, rotuloTipoEquipamento } from "@/lib/equipamento-descricao";

const limpo = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

/** "Split Hi-Wall (parede)" → "Split"; "Piso-Teto" fica; "Câmara Fria/Refrigeração" fica */
export function tipoCurto(rotulo: string | null | undefined): string {
  return limpo(limpo(rotulo).replace(/\([^)]*\)/g, " ").replace(/\bhi[-\s]?wall\b/gi, " "));
}

/** "9000" ou "9.000 BTU/h" → "9.000"; "5 TR" → "5 TR"; texto livre fica como está */
export function capacidadeCurta(capacidade: string | null | undefined): string | null {
  const f = formatarCapacidade(capacidade);
  return f ? f.replace(/\s*BTU\/h$/i, "") : null;
}

export interface EquipamentoComSala {
  nome?: string | null; tipo?: string | null; tipoEquipamento?: { nome: string } | null; capacidade?: string | null;
  /** A sala/ambiente (cadastro: localização) */
  localizacao?: string | null;
  /** O setor/bloco (cadastro: setor); sem sala, ele faz as vezes da sala */
  setor?: string | null;
}

/** A sala do equipamento: o ambiente; sem ele, o setor; nada: null */
export const salaDoEquipamento = (e: Pick<EquipamentoComSala, "localizacao" | "setor">): string | null => limpo(e.localizacao) || limpo(e.setor) || null;

/** O bloco (o setor) quando a sala é outra coisa; null quando não há ou quando o setor já é a "sala" */
export const blocoDoEquipamento = (e: Pick<EquipamentoComSala, "localizacao" | "setor">): string | null => (limpo(e.localizacao) && limpo(e.setor)) || null;

/**
 * QA-16: "Bloco A · Sala 3", o setor e a sala juntos para mostrar. Quando o cadastro repetiu o mesmo local nos dois
 * campos ("Bloco novo" e "Bloco novo"), ele vai uma vez. Sem nenhum dos dois: null. Um lugar só para essa junção.
 */
export function setorESala(e: Pick<EquipamentoComSala, "localizacao" | "setor">, separador = " · "): string | null {
  const setor = limpo(e.setor);
  const sala = limpo(e.localizacao);
  const mesmo = !!setor && !!sala && setor.toLocaleLowerCase("pt-BR") === sala.toLocaleLowerCase("pt-BR");
  return (mesmo ? [setor] : [setor, sala]).filter(Boolean).join(separador) || null;
}

/** "Split 9.000" (o que é, curto) */
export function equipamentoCurto(e: EquipamentoComSala): string {
  const temTipo = !!(e.tipoEquipamento?.nome || e.tipo);
  const tipo = temTipo ? tipoCurto(rotuloTipoEquipamento({ tipo: e.tipo ?? "", tipoEquipamento: e.tipoEquipamento })) : "";
  return [tipo, capacidadeCurta(e.capacidade)].filter(Boolean).join(" ");
}

/** "Diretoria · Split 9.000"; sem sala, o nome ou o equipamento curto */
export function rotuloPorSala(e: EquipamentoComSala): string {
  const sala = salaDoEquipamento(e);
  const curto = equipamentoCurto(e);
  if (sala) return [sala, curto].filter(Boolean).join(" · ");
  return limpo(e.nome) || curto || "Equipamento";
}
