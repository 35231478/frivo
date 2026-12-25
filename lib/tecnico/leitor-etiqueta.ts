/**
 * LEVA DE CAMPO 05/12 — T3 (11): o leitor ÚNICO "Ler etiqueta ou QR" do app. Módulo PURO (aparelho e testes).
 * Tenta, nesta ordem: o QR da Frivo › o código de barras / nº de série › a foto da etiqueta (leitura automática).
 * NADA trava: série é opcional.
 *
 * Correção (campo 05/12, OS com 15 equipamentos, 11 sem série, 8 iguais): a etiqueta sem série, ou com série que não
 * bate, NUNCA dá "não encontrado" se há na OS ou na localização equipamento da mesma marca + modelo (sem modelo:
 * marca + capacidade). Primeiro os da OS (os pendentes antes), depois os da localização; um só, abre direto.
 * Comparação pela regra única de lib/texto/comparar (maiúsculas, acentos, espaços e hífens não contam).
 *
 * O que sai:
 *  - "naOs"        já está nesta OS → abre o equipamento;
 *  - "daUnidade"   é da localização mas não está na OS → oferece "Vincular a esta OS";
 *  - "candidatos"  mais de um que combina → o técnico escolhe pela sala;
 *  - "naoAchou"    NADA na localização combina → "Cadastrar este equipamento" já preenchido.
 * A busca no servidor é sempre restrita à empresa (rota /serie). Sem sinal, vale o que o aparelho tem e o servidor
 * decide na sincronização.
 */
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import { chaveComparacao, mesmaChave } from "@/lib/texto/comparar";
import { tokenDoLink } from "@/lib/tecnico/qr-campo";
import type { EquipamentoInfo, EquipamentoTela, EquipamentoUnidade, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** O valor lido parece uma etiqueta de equipamento (link com o token ou código QR-…)? Senão, é tratado como nº de série/código de barras */
export function ehQrFrivo(valor: string): boolean {
  const v = valor.trim();
  return !!tokenDoLink(v) || /^QR-\d/i.test(v);
}

/** O equipamento da OS como o leitor precisa: o cadastro e se já foi atendido (os pendentes vêm antes) */
export type NaOs = Pick<EquipamentoTela, "equipamento" | "feito">;

export type ResultadoLeitura =
  | { tipo: "naOs"; equipamento: EquipamentoInfo }
  | { tipo: "daUnidade"; equipamento: EquipamentoUnidade; via: "qr" | "serie" }
  | { tipo: "candidatos"; daOs: EquipamentoInfo[]; daLocalizacao: EquipamentoUnidade[] }
  | { tipo: "naoAchou" };

const sala = (e: EquipamentoInfo) => (e.ambiente ?? e.local ?? e.titulo ?? "").trim();
const porSala = (a: EquipamentoInfo, b: EquipamentoInfo) => sala(a).localeCompare(sala(b), "pt-BR", { numeric: true, sensitivity: "base" });

/** A série bate com o equipamento — a dele ou a da unidade externa do mesmo cadastro (split 1 para 1) */
const bateSerie = (serie: string, e: EquipamentoInfo) => mesmaChave(serie, e.numeroSerie) || mesmaChave(serie, e.externa?.numeroSerie);

/** Pelo nº de série, no que o aparelho tem: na OS, na localização, ou nada */
export function porSerie(r: RetratoAtividade, naOs: readonly NaOs[], serie: string): ResultadoLeitura {
  if (!chaveComparacao(serie)) return { tipo: "naoAchou" };
  const daOs = naOs.find((e) => bateSerie(serie, e.equipamento));
  if (daOs) return { tipo: "naOs", equipamento: daOs.equipamento };
  const ids = new Set(naOs.map((e) => e.equipamento.id));
  const daUnidade = r.equipamentosUnidade.find((e) => !ids.has(e.id) && bateSerie(serie, e));
  return daUnidade ? { tipo: "daUnidade", equipamento: daUnidade, via: "serie" } : { tipo: "naoAchou" };
}

/** O que a leitura da foto trouxe e serve para achar o equipamento */
export interface DadosLidos { marca?: string | null; modelo?: string | null; capacidade?: string | null }

const chaveCapacidade = (v: string | null | undefined) => chaveComparacao(formatarCapacidade(v));

/**
 * O equipamento combina com a etiqueta? Marca diferente (as duas preenchidas) nunca combina. Com modelo dos dois
 * lados, o modelo decide. Sem modelo de um dos lados: marca + capacidade, as duas iguais.
 */
export function combinaComEtiqueta(e: Pick<EquipamentoInfo, "marca" | "modelo" | "capacidade">, d: DadosLidos): boolean {
  const marca = chaveComparacao(d.marca), modelo = chaveComparacao(d.modelo), cap = chaveCapacidade(d.capacidade);
  const eMarca = chaveComparacao(e.marca), eModelo = chaveComparacao(e.modelo), eCap = chaveCapacidade(e.capacidade);
  if (marca && eMarca && marca !== eMarca) return false;
  if (modelo && eModelo) return modelo === eModelo;
  return !!marca && marca === eMarca && !!cap && cap === eCap;
}

/** Os que combinam: primeiro os da OS (pendentes antes, depois pela sala), depois os da localização fora da OS (pela sala) */
export function candidatosPorDados(r: RetratoAtividade, naOs: readonly NaOs[], d: DadosLidos): { daOs: EquipamentoInfo[]; daLocalizacao: EquipamentoUnidade[] } {
  const ids = new Set(naOs.map((e) => e.equipamento.id));
  const daOs = naOs.filter((e) => combinaComEtiqueta(e.equipamento, d))
    .sort((a, b) => Number(a.feito) - Number(b.feito) || porSala(a.equipamento, b.equipamento))
    .map((e) => e.equipamento);
  const daLocalizacao = r.equipamentosUnidade.filter((e) => !ids.has(e.id) && combinaComEtiqueta(e, d)).sort(porSala);
  return { daOs, daLocalizacao };
}

/**
 * A leitura da foto → o resultado. As séries candidatas (a do texto, depois os códigos de barras da mesma foto) vêm
 * primeiro; sem nenhuma que bata, a marca/modelo/capacidade. Um candidato só abre direto. `serie` = a série lida
 * (para o cadastro novo e para "Salvar a série no cadastro").
 */
export function porEtiqueta(r: RetratoAtividade, naOs: readonly NaOs[], campos: Record<string, unknown>, series: readonly string[] = []): ResultadoLeitura & { serie: string | null } {
  const lido = (k: string) => (typeof campos[k] === "string" ? (campos[k] as string).trim() : "");
  const todas = [...new Map([lido("numero_serie"), ...series].map((s) => s.trim()).filter((s) => chaveComparacao(s)).map((s) => [chaveComparacao(s), s])).values()];
  const serie = todas[0] ?? null;
  for (const s of todas) {
    const achado = porSerie(r, naOs, s);
    if (achado.tipo !== "naoAchou") return { ...achado, serie: s };
  }
  const cap = lido("capacidade_valor") ? `${lido("capacidade_valor")} ${lido("capacidade_unidade") || "BTU/h"}` : "";
  const c = candidatosPorDados(r, naOs, { marca: lido("marca"), modelo: lido("modelo"), capacidade: cap });
  if (c.daOs.length + c.daLocalizacao.length === 1) {
    return c.daOs.length ? { tipo: "naOs", equipamento: c.daOs[0], serie } : { tipo: "daUnidade", equipamento: c.daLocalizacao[0], via: "serie", serie };
  }
  if (c.daOs.length + c.daLocalizacao.length > 1) return { tipo: "candidatos", ...c, serie };
  return { tipo: "naoAchou", serie };
}

/** "8 equipamentos deste modelo nesta OS" — o cabeçalho da escolha */
export function textoCandidatos(n: number, onde: "os" | "localizacao"): string {
  const qtos = n === 1 ? "1 equipamento deste modelo" : `${n} equipamentos deste modelo`;
  // g3-25: "unidade", a palavra do resto do app (a lista é "Equipamentos da unidade")
  return onde === "os" ? `${qtos} nesta OS` : `${qtos} neste local, fora da OS`;
}

/**
 * Pode oferecer "Salvar a série no cadastro"? Só quando a etiqueta trouxe série e o cadastro escolhido está SEM série
 * (nunca troca uma série que já existe). A série que já é da unidade externa do mesmo cadastro não vai para o
 * equipamento. A MESMA regra no aparelho (oferecer e aplicar sem sinal) e no servidor (gravar).
 */
export function podeGravarSerie(e: { numeroSerie?: string | null; externa?: { numeroSerie?: string | null } | null }, serie: string | null | undefined): boolean {
  return !!chaveComparacao(serie) && !chaveComparacao(e.numeroSerie) && !mesmaChave(serie, e.externa?.numeroSerie);
}

/** A resposta da rota /serie (a busca na EMPRESA, com sinal): o que avisar antes de cadastrar */
export type AvisoServidor = { tipo: "outroLocal"; itens: { titulo: string; local: string | null }[] } | { tipo: "outroCliente"; n: number } | null;
export function avisoDoServidor(d: { doCliente?: { titulo: string; local: string | null }[]; outrosClientes?: number } | null | undefined): AvisoServidor {
  const doCliente = Array.isArray(d?.doCliente) ? d!.doCliente : [];
  if (doCliente.length) return { tipo: "outroLocal", itens: doCliente.map((x) => ({ titulo: x.titulo, local: x.local ?? null })) };
  const n = Number(d?.outrosClientes) || 0;
  return n > 0 ? { tipo: "outroCliente", n } : null;
}

/** O nome do leitor único (botão da OS e título da tela do leitor) */
export const TITULO_LEITOR = "Ler etiqueta ou QR";

export const MSG_OUTRO_LOCAL = "Este nº de série já é de um equipamento deste cliente em outro local.";
export const MSG_OUTRO_CLIENTE = "Este nº de série é de um equipamento de outro cliente.";
export const MSG_NAO_ENCONTRADO = "Nenhum equipamento deste local combina com a etiqueta.";
