import { semAcento } from "@/lib/listagem";
import { localEquipamentoQr, nomeEquipamentoQr } from "@/lib/qrcode-rotulos";

/**
 * A lista de QR Codes — PURA (tela e servidor): a linha que a tela mostra, o filtro (vínculo, status e pesquisa) e a
 * prévia "o que será afetado" das ações em massa. A tela carrega a lista toda e filtra aqui; o servidor usa O MESMO
 * filtro para "selecionar todos do filtro" (lib/acoes-massa/server › idsDoFiltro), então os dois nunca divergem.
 */

export type StatusQr = "ativo" | "inativo" | "cancelado";

export interface LinhaQr {
  id: string;
  codigo: string;
  status: StatusQr;
  /** Mantido para quem só olha ativo/inativo (cancelada também é inativa) */
  ativo: boolean;
  criadoEm: string;
  equipamento: { id: string; nome: string; local: string | null } | null;
  /** Inativa: quem, quando e por quê (null nas antigas, inativadas antes de existir o motivo) */
  inativacao: { em: string | null; por: string | null; motivo: string | null } | null;
  /** Cancelada: quem, quando, por quê e de qual equipamento era */
  cancelamento: { em: string; por: string | null; motivo: string | null; equipamento: string | null } | null;
}

/** O que o servidor lê para montar a linha (página e "selecionar todos do filtro") */
export const SELECT_LINHA_QR = {
  id: true, codigo: true, ativo: true, criadoEm: true,
  inativadoEm: true, inativadoPorNome: true, inativacaoMotivo: true,
  canceladoEm: true, canceladoPorNome: true, cancelamentoMotivo: true, canceladoEquipamentoNome: true,
  equipamento: { select: { id: true, nome: true, marca: true, modelo: true, localizacao: true, unidade: { select: { nome: true } } } },
} as const;

type RegistroQr = {
  id: string; codigo: string; ativo: boolean; criadoEm: Date;
  inativadoEm: Date | null; inativadoPorNome: string | null; inativacaoMotivo: string | null;
  canceladoEm: Date | null; canceladoPorNome: string | null; cancelamentoMotivo: string | null; canceladoEquipamentoNome: string | null;
  equipamento: { id: string; nome: string | null; marca: string; modelo: string; localizacao: string | null; unidade: { nome: string } | null } | null;
};

export const statusDoQr = (q: { ativo: boolean; canceladoEm: Date | string | null }): StatusQr =>
  q.canceladoEm ? "cancelado" : q.ativo ? "ativo" : "inativo";

export function paraLinhaQr(q: RegistroQr): LinhaQr {
  const status = statusDoQr(q);
  return {
    id: q.id, codigo: q.codigo, status, ativo: q.ativo, criadoEm: q.criadoEm.toISOString(),
    equipamento: q.equipamento ? { id: q.equipamento.id, nome: nomeEquipamentoQr(q.equipamento), local: localEquipamentoQr(q.equipamento) } : null,
    inativacao: status === "inativo" ? { em: q.inativadoEm?.toISOString() ?? null, por: q.inativadoPorNome, motivo: q.inativacaoMotivo } : null,
    cancelamento: q.canceladoEm
      ? { em: q.canceladoEm.toISOString(), por: q.canceladoPorNome, motivo: q.cancelamentoMotivo, equipamento: q.canceladoEquipamentoNome }
      : null,
  };
}

export const FILTROS_STATUS_QR = [
  { valor: "", rotulo: "Status: ativas e inativas" },
  { valor: "ativo", rotulo: "Ativas" },
  { valor: "inativo", rotulo: "Inativas" },
  { valor: "cancelado", rotulo: "Canceladas" },
] as const;

export interface FiltroQr { vinculo: string; status: string; q: string }

/** Lê o filtro da URL da lista (q, vinculo, status) */
export const lerFiltroQr = (sp: Record<string, string | undefined>): FiltroQr => ({ vinculo: sp.vinculo ?? "", status: sp.status ?? "", q: sp.q ?? "" });

/**
 * O filtro da lista. Sem status escolhido, as CANCELADAS ficam de fora (são etiquetas mortas: só aparecem no filtro
 * "Canceladas", com motivo, quem e quando). Cancelada não tem equipamento: "Vinculados" nunca a mostra.
 */
export function filtrarQrcodes<T extends Pick<LinhaQr, "codigo" | "status" | "equipamento" | "cancelamento">>(lista: T[], f: FiltroQr): T[] {
  const q = semAcento(f.q);
  // Situação que não existe (endereço antigo ou digitado): a lista abre sem ela, como as outras
  const status = FILTROS_STATUS_QR.some((o) => o.valor === f.status) ? f.status : "";
  return lista.filter((x) => {
    if (status === "" ? x.status === "cancelado" : x.status !== status) return false;
    if (f.vinculo === "vinculado" && !x.equipamento) return false;
    if (f.vinculo === "nao" && x.equipamento) return false;
    if (q && !semAcento(`${x.codigo} ${x.equipamento?.nome ?? ""} ${x.equipamento?.local ?? ""} ${x.cancelamento?.equipamento ?? ""}`).includes(q)) return false;
    return true;
  });
}

const n = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`;

/**
 * "Contagem do que será afetado", para a confirmação da ação em massa: quantas mudam, quantas já estavam assim e o
 * efeito nos equipamentos. Mesmas regras de lib/qrcodes/regras (lá é a palavra final, item a item).
 */
export function previaAcaoQr(acao: string, itens: Pick<LinhaQr, "status" | "equipamento">[]): string[] {
  const total = itens.length;
  const ativas = itens.filter((x) => x.status === "ativo");
  const inativas = itens.filter((x) => x.status === "inativo");
  const canceladas = itens.filter((x) => x.status === "cancelado").length;
  const vinculadas = (l: typeof itens) => l.filter((x) => x.equipamento).length;
  const linhas = [n(total, "etiqueta selecionada", "etiquetas selecionadas")];
  if (acao === "inativar") {
    if (ativas.length) {
      const v = vinculadas(ativas);
      linhas.push(`${n(ativas.length, "será inativada", "serão inativadas")}${v ? ` — ${n(v, "vinculada", "vinculadas")}: a leitura deixa de abrir o equipamento (o vínculo fica)` : ""}`);
    }
    if (inativas.length) linhas.push(`${n(inativas.length, "já inativa", "já inativas")} (nada muda)`);
    if (canceladas) linhas.push(`${n(canceladas, "já cancelada", "já canceladas")} (nada muda)`);
  } else if (acao === "reativar") {
    if (inativas.length) linhas.push(`${n(inativas.length, "volta a valer", "voltam a valer")}`);
    if (ativas.length) linhas.push(`${n(ativas.length, "já ativa", "já ativas")} (nada muda)`);
    if (canceladas) linhas.push(`${n(canceladas, "cancelada não volta", "canceladas não voltam")} (cancelamento é definitivo)`);
  } else if (acao === "cancelar") {
    const alvo = [...ativas, ...inativas];
    const v = vinculadas(alvo);
    if (alvo.length) linhas.push(`${n(alvo.length, "será cancelada", "serão canceladas")} para sempre`);
    if (v) linhas.push(`${n(v, "vinculada", "vinculadas")}: ${v === 1 ? "o equipamento fica" : "os equipamentos ficam"} sem etiqueta (pode receber uma nova)`);
    if (alvo.length - v) linhas.push(`${n(alvo.length - v, "livre", "livres")} (sem equipamento)`);
    if (inativas.length) linhas.push(`${n(inativas.length, "delas já estava inativa", "delas já estavam inativas")}`);
    if (canceladas) linhas.push(`${n(canceladas, "já cancelada", "já canceladas")} (nada muda)`);
  }
  return linhas;
}
