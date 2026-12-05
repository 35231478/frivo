/**
 * LEVA DE CAMPO 05/12 — T3 (11): o leitor ÚNICO "Ler etiqueta ou QR" do app. Módulo PURO (aparelho e testes).
 * Tenta, nesta ordem: o QR da Frivo › o código de barras / nº de série › a foto da etiqueta (leitura automática).
 * NADA trava: série é opcional; sem série, filtra por marca/modelo/capacidade e o técnico escolhe pela sala.
 *
 * O que sai:
 *  - "naOs"        já está nesta OS → abre o equipamento;
 *  - "daUnidade"   é do cliente (está no aparelho) mas não está na OS → oferece "Vincular a esta OS";
 *  - "candidatos"  sem série que bata: os da unidade com a mesma marca/modelo/capacidade, para escolher pela sala;
 *  - "naoAchou"    → abre "Novo equipamento" pré-preenchido (com sinal, antes o servidor diz se é de outro local/cliente).
 * A busca no servidor é sempre restrita à empresa (rota /serie). Sem sinal, vale o que o aparelho tem e o servidor
 * decide na sincronização.
 */
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import { mesmaSerie } from "@/lib/tecnico/cadastro-equipamento";
import type { EquipamentoInfo, EquipamentoUnidade, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** O valor lido parece um QR da Frivo (link …/qr/<token> ou código QR-…)? Senão, é tratado como nº de série/código de barras */
export function ehQrFrivo(valor: string): boolean {
  const v = valor.trim();
  return /\/qr\/[^/?#\s]+/.test(v) || /^QR-\d/i.test(v);
}

export type ResultadoLeitura =
  | { tipo: "naOs"; equipamento: EquipamentoInfo }
  | { tipo: "daUnidade"; equipamento: EquipamentoUnidade; via: "qr" | "serie" }
  | { tipo: "candidatos"; lista: EquipamentoUnidade[] }
  | { tipo: "naoAchou" };

const norm = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR");
const capacidade = (v: string | null | undefined) => norm(formatarCapacidade(v));

/** A série bate com o equipamento — a dele ou a da unidade externa do mesmo cadastro (split 1 para 1) */
const bateSerie = (serie: string, e: EquipamentoInfo) => mesmaSerie(serie, e.numeroSerie) || mesmaSerie(serie, e.externa?.numeroSerie);

/** Pelo nº de série, no que o aparelho tem: na OS, na unidade, ou nada */
export function porSerie(r: RetratoAtividade, naOs: readonly EquipamentoInfo[], serie: string): ResultadoLeitura {
  const s = serie.trim();
  if (!s) return { tipo: "naoAchou" };
  const daOs = naOs.find((e) => bateSerie(s, e));
  if (daOs) return { tipo: "naOs", equipamento: daOs };
  const ids = new Set(naOs.map((e) => e.id));
  const daUnidade = r.equipamentosUnidade.find((e) => !ids.has(e.id) && bateSerie(s, e));
  return daUnidade ? { tipo: "daUnidade", equipamento: daUnidade, via: "serie" } : { tipo: "naoAchou" };
}

/** O que a leitura da foto trouxe e serve para achar o equipamento */
export interface DadosLidos { marca?: string | null; modelo?: string | null; capacidade?: string | null }

/**
 * Sem série que bata: os equipamentos da unidade (fora da OS) com a mesma MARCA e, quando lidos, o mesmo modelo e a
 * mesma capacidade. Sem marca lida, só pelo modelo. Ordenados pela sala (o técnico escolhe pela sala). Nenhum → [].
 */
export function candidatosPorDados(r: RetratoAtividade, naOs: readonly EquipamentoInfo[], d: DadosLidos): EquipamentoUnidade[] {
  const marca = norm(d.marca), modelo = norm(d.modelo), cap = capacidade(d.capacidade);
  if (!marca && !modelo) return [];
  const ids = new Set(naOs.map((e) => e.id));
  return r.equipamentosUnidade
    .filter((e) => !ids.has(e.id)
      && (!marca || norm(e.marca) === marca)
      // sem a marca lida, o modelo é o que identifica: tem de bater (o cadastro sem modelo não entra)
      && (!modelo || (!marca ? norm(e.modelo) === modelo : !norm(e.modelo) || norm(e.modelo) === modelo))
      && (!cap || !capacidade(e.capacidade) || capacidade(e.capacidade) === cap))
    .sort((a, b) => norm(a.ambiente ?? a.local).localeCompare(norm(b.ambiente ?? b.local), "pt-BR", { numeric: true }));
}

/** A leitura da foto da etiqueta → o resultado: primeiro a série; sem ela (ou sem achar), os candidatos */
export function porEtiqueta(r: RetratoAtividade, naOs: readonly EquipamentoInfo[], campos: Record<string, unknown>): ResultadoLeitura & { serie: string | null } {
  const lido = (k: string) => (typeof campos[k] === "string" ? (campos[k] as string).trim() : "");
  const serie = lido("numero_serie") || null;
  if (serie) {
    const r1 = porSerie(r, naOs, serie);
    if (r1.tipo !== "naoAchou") return { ...r1, serie };
  }
  const cap = lido("capacidade_valor") ? `${lido("capacidade_valor")} ${lido("capacidade_unidade") || "BTU/h"}` : "";
  const lista = candidatosPorDados(r, naOs, { marca: lido("marca"), modelo: lido("modelo"), capacidade: cap });
  return lista.length ? { tipo: "candidatos", lista, serie } : { tipo: "naoAchou", serie };
}

/** A resposta da rota /serie (a busca na EMPRESA, com sinal): o que avisar antes de cadastrar */
export type AvisoServidor = { tipo: "outroLocal"; itens: { titulo: string; local: string | null }[] } | { tipo: "outroCliente"; n: number } | null;
export function avisoDoServidor(d: { doCliente?: { titulo: string; local: string | null }[]; outrosClientes?: number } | null | undefined): AvisoServidor {
  const doCliente = Array.isArray(d?.doCliente) ? d!.doCliente : [];
  if (doCliente.length) return { tipo: "outroLocal", itens: doCliente.map((x) => ({ titulo: x.titulo, local: x.local ?? null })) };
  const n = Number(d?.outrosClientes) || 0;
  return n > 0 ? { tipo: "outroCliente", n } : null;
}

export const MSG_OUTRO_LOCAL = "Este nº de série já é de um equipamento deste cliente em outro local.";
export const MSG_OUTRO_CLIENTE = "Este nº de série é de um equipamento de outro cliente.";
