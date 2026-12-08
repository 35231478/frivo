/**
 * A17 — MATERIAIS NO CONCLUIR (app do técnico). Regras PURAS: as mesmas no aparelho (sem sinal também), no servidor
 * (a trava da conclusão, lib/tecnico/sync) e nos testes.
 *
 *  - O tipo de OS diz o passo "Materiais" do Concluir (tipos_os.materiais_ao_concluir, configuração de cada empresa):
 *      OBRIGATORIO: sem material confirmado nem "Não usei material", a atividade não conclui;
 *      OPCIONAL:    o passo aparece; só trava com material previsto (QA-22: o previsto pede uma das duas respostas);
 *      NAO_USA:     o passo não aparece.
 *    Tipo novo: OBRIGATORIO com a aba Materiais, NAO_USA sem ela. Sem valor gravado (OS sem tipo, ou o tipo antes do
 *    SQL de preenchimento): OPCIONAL — ninguém passa a ser travado sem a empresa ter o padrão gravado.
 *  - A lista do passo nasce do PREVISTO: o material padrão do serviço (por equipamento, pela capacidade; ou a composição
 *    do serviço) × os equipamentos ATENDIDOS — `previstoAoConcluir`, a mesma conta do servidor (o retrato leva as
 *    regras e as capacidades: lib/execucao/material-padrao › materialPadraoParaRetrato).
 *  - "Confirmar o previsto" grava as linhas como material lançado (o caminho de sempre, com client_id); "Não usei
 *    material" grava quem e quando na atividade. Lançar material depois desmarca o "Não usei material".
 */
import { z } from "zod";
import { arred } from "@/lib/estoque/regras";
import { horaBR } from "@/lib/fuso";
import { sugestaoDeMaterial, type MaterialPadraoRetrato } from "@/lib/tecnico/material-padrao";

export const MODOS_MATERIAIS = ["OBRIGATORIO", "OPCIONAL", "NAO_USA"] as const;
export type ModoMateriais = (typeof MODOS_MATERIAIS)[number];
export const ROTULO_MODO_MATERIAIS: Record<ModoMateriais, string> = { OBRIGATORIO: "Obrigatório", OPCIONAL: "Opcional", NAO_USA: "Não usa" };
export const ehModoMateriais = (v: unknown): v is ModoMateriais => (MODOS_MATERIAIS as readonly unknown[]).includes(v);

/** O padrão de um tipo NOVO (e do SQL de preenchimento): com a aba Materiais, obrigatório; sem ela, não usa */
export const materiaisAoConcluirPadrao = (abaMateriais: boolean): ModoMateriais => (abaMateriais ? "OBRIGATORIO" : "NAO_USA");

/** O modo que vale: o gravado no tipo; sem valor (ou inválido), OPCIONAL (mostra sem travar) */
export function modoMateriais(tipo: { materiaisAoConcluir?: unknown } | null | undefined): ModoMateriais {
  return ehModoMateriais(tipo?.materiaisAoConcluir) ? tipo.materiaisAoConcluir : "OPCIONAL";
}

/** O passo "Materiais" aparece no Concluir? */
export const mostraPassoMateriais = (modo: ModoMateriais) => modo !== "NAO_USA";

/** Como o passo está: material lançado (confirmado), "Não usei material" ou ainda a confirmar */
export type EstadoPassoMateriais = "confirmado" | "sem-material" | "a-confirmar";
export function estadoDoPasso(x: { materiais: number; semMaterial: boolean }): EstadoPassoMateriais {
  if (x.materiais > 0) return "confirmado";
  return x.semMaterial ? "sem-material" : "a-confirmar";
}

export const MSG_TRAVA_MATERIAIS = "Materiais: confirme o que usou ou toque em Não usei material.";

/**
 * A TRAVA da conclusão (aparelho e servidor), só sem material lançado (ativo) e sem o "Não usei material":
 *  - OBRIGATORIO: sempre;
 *  - OPCIONAL: QA-22, só com material PREVISTO (`previstos`: as linhas de previstoAoConcluir, por previstosQueTravam):
 *    o previsto não fica sem resposta, pede "Confirmar o previsto" ou "Não usei material". Sem previsto, não trava.
 * null = pode concluir.
 */
export function travaMateriais(x: { modo: ModoMateriais; materiais: number; semMaterial: boolean; previstos?: number }): string | null {
  const trava = x.modo === "OBRIGATORIO" || (x.modo === "OPCIONAL" && (x.previstos ?? 0) > 0);
  if (!trava) return null;
  return estadoDoPasso(x) === "a-confirmar" ? MSG_TRAVA_MATERIAIS : null;
}

/**
 * QA-22: quantas linhas previstas contam para a trava. Só o tipo com "Opcional" GRAVADO: sem valor (OS sem tipo, ou o
 * tipo antes do preenchimento) continua sem travar ninguém, como no A17.
 */
export const previstosQueTravam = (tipo: { materiaisAoConcluir?: unknown } | null | undefined, previstos: number) =>
  (tipo?.materiaisAoConcluir === "OPCIONAL" ? previstos : 0);

/** "Não usei material" (marca ou desmarca), na fila do aparelho */
export const semMaterialSchema = z.object({ marcar: z.boolean() }).strict();
export type DadosSemMaterial = z.infer<typeof semMaterialSchema>;

/** A marca como o app mostra: quem (null = quem está com o aparelho, ainda não enviado) e quando (ISO) */
export interface SemMaterialTela { por: string | null; em: string; pendente?: boolean }

/** "Ana Souza 14:32" (sem nome: só a hora) */
export const textoSemMaterial = (s: SemMaterialTela) => [s.por, horaBR(s.em)].filter(Boolean).join(" ");

/* ───────── unidades contínuas: o + e o − com fração ───────── */

const normal = (u: string) => u.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[\s.]/g, "");
/** Unidades que se medem (litro, metro, quilo…): o + e o − andam de meio em meio */
const CONTINUAS = new Set(["l", "lt", "lts", "litro", "litros", "m", "mt", "mts", "metro", "metros", "ml", "m2", "m²", "m3", "m³", "kg", "kgs", "quilo", "g", "gr", "cm", "mm"]);
export const unidadeContinua = (unidade: string) => CONTINUAS.has(normal(unidade || "un"));
/** O passo do + e do − na unidade: 0,5 nas contínuas (L, m, kg…), 1 nas outras (un, pç, cx…) */
export const passoDaUnidade = (unidade: string) => (unidadeContinua(unidade) ? 0.5 : 1);

/**
 * + (dir = 1) ou − (dir = −1) na quantidade: anda um passo da unidade. O − nunca chega a zero (para tirar o item há o
 * botão próprio): fica no menor valor positivo do passo (ou no que já estava, se for menor).
 */
export function maisMenos(quantidade: number, unidade: string, dir: 1 | -1): number {
  const passo = passoDaUnidade(unidade);
  const q = Number.isFinite(quantidade) ? quantidade : 0;
  if (dir > 0) return arred(q + passo);
  const menos = arred(q - passo);
  return menos > 0 ? menos : Math.min(q > 0 ? q : passo, passo);
}

/* ───────── o previsto ───────── */

/** Uma linha do passo: um produto num equipamento (null = geral da atividade) */
export interface LinhaPrevista {
  chave: string;
  equipamentoId: string | null; equipamento: string | null;
  produtoId: string; nome: string; unidade: string;
  quantidade: number;
}

/**
 * O PREVISTO ao concluir: o material padrão × cada equipamento ATENDIDO (pela capacidade; o não atendido fica fora);
 * a atividade sem equipamento nenhum, o previsto dela (composição × quantidade da linha da OS). A mesma conta no
 * aparelho e no servidor.
 */
export function previstoAoConcluir(mp: MaterialPadraoRetrato | null | undefined, equipamentos: readonly { id: string; titulo: string; feito: boolean }[]): LinhaPrevista[] {
  if (!mp) return [];
  if (!equipamentos.length) {
    return (mp.semEquipamento ?? []).filter((l) => l.quantidade > 0).map((l) => ({
      chave: `geral|${l.produtoId}`, equipamentoId: null, equipamento: null, produtoId: l.produtoId, nome: l.nome, unidade: l.unidade, quantidade: arred(l.quantidade),
    }));
  }
  return sugestaoDeMaterial(mp, equipamentos.filter((e) => e.feito).map((e) => ({ id: e.id, titulo: e.titulo })));
}
