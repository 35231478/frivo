/**
 * Item 16 (2ª rodada do app) — FOTOS MÍNIMAS POR EQUIPAMENTO. No primeiro relatório real (32 equipamentos), 13 ficaram
 * sem foto de antes e 1 sem nenhuma, e o relatório mostra isso ao cliente. Regra pura, a mesma no aparelho (sem sinal:
 * retrato + fotos da fila) e no servidor (a conclusão que chega pela fila):
 *
 *  - o TIPO DE OS diz quantas fotos de antes e de depois cada equipamento atendido precisa (tipos_os.fotos_antes_minimo
 *    e fotos_depois_minimo; padrão de fábrica 1 e 1; 0 desliga o lado). Cada empresa configura os seus tipos;
 *  - conta a foto do grupo Antes/Depois do equipamento (a do item do checklist não conta: é a prova do item);
 *  - abaixo do mínimo, o equipamento NÃO conta como concluído no contador da OS (a barra, a aba, o bloco e o chip);
 *  - o Próximo do equipamento e o Concluir avisam com a lista das salas sem foto, cada uma um atalho para ela;
 *  - não trava de vez: no Próximo o técnico segue; no Concluir, "Concluir mesmo assim" é de quem tem OS › Concluir sem
 *    as fotos mínimas, e o servidor confere de novo a permissão e grava no histórico da OS quem pulou e as salas.
 *
 * Fica de fora (sem regra = o app como antes deste item): tipo sem antes e depois (vistoria, "Fotos e Checklist"),
 * atividade sem tipo de OS (a mesma saída do equipamento obrigatório: só o tipo exige), tipo com os dois mínimos em 0,
 * o equipamento marcado como não atendido e a atividade já concluída (o que foi concluído não é reavaliado).
 */
import { z } from "zod";
import { temAntesDepois, perfilDoTipoOs, type PerfilTipoOs } from "@/lib/os/perfil-tipo-os";
import { linhaDoEquipamento, ordemNoApp } from "@/lib/tecnico/equipamento-na-lista";
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";

export interface FotosMinimas { antes: number; depois: number }

/** O padrão de fábrica (o DEFAULT das colunas: todo tipo que já existia ficou assim, sem UPDATE) */
export const FOTOS_MINIMAS_PADRAO: FotosMinimas = { antes: 1, depois: 1 };
/** O teto do mínimo (o limite de fotos por equipamento na atividade é 40: lib/checklist/tipo) */
export const MAX_FOTOS_MINIMAS = 10;

const vazio = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim());
/** O campo da API do tipo de OS: inteiro de 0 a 10; vazio = o padrão de fábrica (1) */
export const fotosMinimoSchema = z.preprocess(
  (v) => (vazio(v) ? FOTOS_MINIMAS_PADRAO.antes : typeof v === "string" ? Number(v.trim()) : v),
  z.number({ invalid_type_error: "Fotos mínimas: informe um número de 0 a 10." }).int("Fotos mínimas: informe um número inteiro.")
    .min(0, "Fotos mínimas: de 0 a 10.").max(MAX_FOTOS_MINIMAS, "Fotos mínimas: de 0 a 10."),
);

/** O select do Prisma (tipos_os) */
export const SELECT_FOTOS_MINIMAS = { fotosAntesMinimo: true, fotosDepoisMinimo: true } as const;

const inteiro = (v: unknown, padrao: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? Math.min(v, MAX_FOTOS_MINIMAS) : padrao);

/** O que está gravado no tipo (o que falta ou é estranho fica no padrão de fábrica) */
export function fotosMinimasDoTipo(t: { fotosAntesMinimo?: unknown; fotosDepoisMinimo?: unknown }): FotosMinimas {
  return { antes: inteiro(t.fotosAntesMinimo, FOTOS_MINIMAS_PADRAO.antes), depois: inteiro(t.fotosDepoisMinimo, FOTOS_MINIMAS_PADRAO.depois) };
}

/**
 * A regra que vale na atividade; null = nenhuma (o app como antes): sem tipo de OS, tipo sem antes e depois (vistoria),
 * os dois mínimos em 0, ou retrato guardado antes desta versão (sem `fotosMinimas`)
 */
export function regraDeFotos(tipoOs: ({ fotosMinimas?: FotosMinimas | null } & Partial<Record<keyof PerfilTipoOs, unknown>>) | null | undefined): FotosMinimas | null {
  if (!tipoOs?.fotosMinimas) return null;
  if (!temAntesDepois(perfilDoTipoOs(tipoOs))) return null;
  const r = { antes: inteiro(tipoOs.fotosMinimas.antes, 0), depois: inteiro(tipoOs.fotosMinimas.depois, 0) };
  return r.antes || r.depois ? r : null;
}

export interface FaltaFotos { antes: { tem: number; minimo: number }; depois: { tem: number; minimo: number } }

/** Fotos do grupo Antes/Depois do equipamento (a do item do checklist não conta) */
type FotoContada = { itemId?: string | null; momento?: string | null };

/** O que falta de foto no equipamento; null = atingiu o mínimo (ou não há regra) */
export function faltaFotos(fotos: readonly FotoContada[], regra: FotosMinimas | null): FaltaFotos | null {
  if (!regra) return null;
  const conta = (m: "ANTES" | "DEPOIS") => fotos.filter((f) => !f.itemId && f.momento === m).length;
  const f = { antes: { tem: conta("ANTES"), minimo: regra.antes }, depois: { tem: conta("DEPOIS"), minimo: regra.depois } };
  return f.antes.tem >= f.antes.minimo && f.depois.tem >= f.depois.minimo ? null : f;
}

const falta = (l: { tem: number; minimo: number }) => Math.max(0, l.minimo - l.tem);

/**
 * Numa linha: "Sem foto de antes", "Sem foto de antes e de depois", "Falta 1 foto de depois", "Sem foto de antes e
 * faltam 2 fotos de depois" (com o padrão 1 e 1, o mesmo texto do aviso de antes: lib/tecnico/fotos-os)
 */
export function textoFaltaFotos(f: FaltaFotos): string {
  const lados = (["antes", "depois"] as const).filter((l) => falta(f[l]) > 0);
  if (lados.length === 2 && !f.antes.tem && !f.depois.tem) return "Sem foto de antes e de depois";
  const partes = lados.map((l) => {
    const n = falta(f[l]);
    if (!f[l].tem) return `sem foto de ${l}`;
    return n === 1 ? `falta 1 foto de ${l}` : `faltam ${n} fotos de ${l}`;
  });
  const t = partes.join(" e ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** O equipamento na tela/servidor (só o que a regra lê) */
type EquipamentoParaFotos = { feito: boolean; observacao?: string | null; fotos: readonly FotoContada[]; equipamento: Pick<EquipamentoInfo, "id" | "titulo" | "descricao" | "tag" | "local" | "marca" | "setor" | "ambiente"> & Partial<Pick<EquipamentoInfo, "tipo" | "capacidade">> };

/** Marcado como não atendido (o motivo é a marca): sem regra de foto (a mesma regra de lib/tecnico/offline/estado) */
const naoAtendido = (e: { feito: boolean; observacao?: string | null }) => !e.feito && !!(e.observacao ?? "").trim();

/** Atividade concluída (ou cancelada): o que foi concluído não é reavaliado */
export const semReavaliar = (status: string | null | undefined) => status === "CONCLUIDA" || status === "CANCELADA";

/**
 * No APARELHO (lib/tecnico/offline/estado › recalcular): cada equipamento ganha `fotosFaltam` (null = ok), lido pelo
 * contador da OS, pelo chip e pelo Próximo. Sem regra, ou com a atividade concluída, todos ficam null (como antes)
 */
export function comFaltaDeFotos<E extends EquipamentoParaFotos & { fotosFaltam?: FaltaFotos | null }>(
  equipamentos: readonly E[], tipoOs: Parameters<typeof regraDeFotos>[0], status: string,
): E[] {
  const regra = semReavaliar(status) ? null : regraDeFotos(tipoOs);
  return equipamentos.map((e) => {
    const f = naoAtendido(e) ? null : faltaFotos(e.fotos, regra);
    return (e.fotosFaltam ?? null) === f ? e : { ...e, fotosFaltam: f };
  });
}

export interface SalaSemFoto<E> { equipamentoId: string; sala: string; falta: FaltaFotos; e: E }

/**
 * As salas sem as fotos mínimas, na ordem da lista (bloco e sala): os equipamentos ATENDIDOS (os que vão ao relatório)
 * e, no Próximo, também o que está aberto (`incluir`, prestes a ser marcado como atendido)
 */
export function salasSemFotos<E extends EquipamentoParaFotos>(equipamentos: readonly E[], regra: FotosMinimas | null, incluir: string | null = null): SalaSemFoto<E>[] {
  if (!regra) return [];
  return ordemNoApp(equipamentos)
    .filter((e) => (e.feito || e.equipamento.id === incluir) && !naoAtendido(e))
    .flatMap((e) => {
      const f = faltaFotos(e.fotos, regra);
      return f ? [{ equipamentoId: e.equipamento.id, sala: linhaDoEquipamento(e.equipamento).sala, falta: f, e }] : [];
    });
}

/**
 * P-18 (varredura g2-02): as salas que o "N de M" já conta (atendidas e completas no checklist) e ainda sem as fotos
 * mínimas, na ordem da lista — a pendência que aparece embaixo do contador. Lê o `fotosFaltam` do aparelho (recalcular),
 * que já sabe a regra do tipo de OS e não reavalia a atividade concluída.
 */
export function salasContadasSemFotos<E extends EquipamentoParaFotos & { completo: boolean; fotosFaltam?: FaltaFotos | null }>(equipamentos: readonly E[]): SalaSemFoto<E>[] {
  return ordemNoApp(equipamentos)
    .filter((e) => e.feito && e.completo && !!e.fotosFaltam && !naoAtendido(e))
    .map((e) => ({ equipamentoId: e.equipamento.id, sala: linhaDoEquipamento(e.equipamento).sala, falta: e.fotosFaltam!, e }));
}
/** P-18: "Sem as fotos mínimas: Sala 101 e Sala 102" (as mesmas palavras do Concluir); vazio = nenhuma */
export const textoSemFotos = (salas: readonly { sala: string }[]) => (salas.length ? `Sem as fotos mínimas: ${listaSalas(salas)}` : "");

/** O mínimo do tipo, como o técnico e o escritório leem ("1 de antes e 1 de depois") */
export function textoRegra(r: FotosMinimas): string {
  const p = [r.antes && `${r.antes} de antes`, r.depois && `${r.depois} de depois`].filter(Boolean);
  return `${p.join(" e ")} por equipamento`;
}

export const TITULO_AVISO_FOTOS = "Faltam fotos";
export const ROTULO_SEGUIR_SEM_FOTO = "Seguir sem foto";
/** Quem não tem a permissão de concluir sem as fotos: elas são pedidas de novo no fim, e o botão já diz isso */
export const ROTULO_FOTOS_DEPOIS = "Tirar as fotos depois";
export const ROTULO_CONCLUIR_MESMO_ASSIM = "Concluir mesmo assim";
/** g2-38: o pedido do tipo em frase curta: "1 foto de antes e 1 de depois" */
export function textoPedidoFotos(r: FotosMinimas): string {
  const fotos = (n: number) => (n === 1 ? "1 foto" : `${n} fotos`);
  const antes = r.antes ? `${fotos(r.antes)} de antes` : null;
  const depois = r.depois ? `${antes ? r.depois : fotos(r.depois)} de depois` : null;
  return [antes, depois].filter(Boolean).join(" e ");
}
/** g2-38: o (i) curto (antes, a explicação inteira com "Toque na sala para tirar") */
export const DICA_FOTOS_MINIMAS = (r: FotosMinimas) => `Este tipo de OS pede ${textoPedidoFotos(r)}.`;
/** g2-38: quem não tem a permissão lê no mesmo (i) por que não há "Concluir mesmo assim" */
export const DICA_SEM_PERMISSAO_FOTOS = "Concluir sem elas pede a permissão “Concluir sem as fotos mínimas”.";
/** g2-38: o botão principal de quem não pode pular as fotos — abre a primeira sala que falta */
export const ROTULO_TIRAR_AS_FOTOS = "Tirar as fotos";

/** Recusa do servidor: quem não tem a permissão e chegou com sala sem foto (a fila não conclui) */
export function msgSemPermissaoFotos(salas: readonly { sala: string }[]): string {
  return `Faltam fotos em ${listaSalas(salas)}: tire as fotos para concluir. Concluir sem elas é de quem tem a permissão “Concluir sem as fotos mínimas”.`;
}

/** "Sala 101, Sala 102 e mais 3" */
export function listaSalas(salas: readonly { sala: string }[], max = 5): string {
  const nomes = salas.slice(0, max).map((s) => s.sala);
  const resto = salas.length - nomes.length;
  return resto > 0 ? `${nomes.join(", ")} e mais ${resto}` : nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes.join("");
}

/** O histórico da OS (quem pulou é o usuário da linha) */
export const ACAO_HISTORICO_FOTOS = "Concluída sem as fotos mínimas";
export function detalheHistoricoFotos(titulo: string, regra: FotosMinimas, salas: readonly { sala: string; falta: FaltaFotos }[]): string {
  const lista = salas.map((s) => `${s.sala} (${textoFaltaFotos(s.falta).toLowerCase()})`).join("; ");
  return `"${titulo}": concluída no app sem as fotos mínimas do tipo de OS (${textoRegra(regra)}). ${salas.length === 1 ? "1 equipamento" : `${salas.length} equipamentos`}: ${lista}`.slice(0, 1000);
}
