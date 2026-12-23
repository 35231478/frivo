"use client";

import { Paperclip } from "lucide-react";
import type { PreenchimentoDocumento } from "@/components/financeiro/lancamento/form-lancamento";
import type { DadosLancamento, MaisCamposLancamento } from "@/lib/importacoes/fila";
import type { LadoLancamento } from "@/lib/importacoes/lancamentos";
import type { ImportadoNoFormulario } from "@/lib/importacoes/servidor";

/**
 * IMPORTAÇÕES (23/12): "Parcelar, ratear ou repetir" na fila abre a Nova despesa (ou a Nova receita) de sempre, já
 * preenchida com a leitura, a regra e o que a pessoa trocou na fila. O endereço leva só os ids; o que foi trocado fica
 * na memória desta aba (recarregou a página: vale a leitura). O Salvar cria a conta e tira o lançamento da fila.
 */
export type RascunhoDaFila = DadosLancamento & MaisCamposLancamento;

const rascunhos = new Map<string, RascunhoDaFila>();
const chave = (documentoId: string, lancamentoId: string | null) => `${documentoId}/${lancamentoId ?? ""}`;

export function guardarRascunho(documentoId: string, lancamentoId: string | null, r: RascunhoDaFila) {
  rascunhos.clear();
  rascunhos.set(chave(documentoId, lancamentoId), r);
}

export const hrefFormularioCompleto = (lado: LadoLancamento, documentoId: string, lancamentoId: string | null) =>
  `/financeiro/contas-${lado === "RECEITA" ? "receber" : "pagar"}/nova?importado=${encodeURIComponent(documentoId)}${lancamentoId ? `&lancamento=${encodeURIComponent(lancamentoId)}` : ""}`;

/** Depois do Salvar: o mesmo arquivo, se ele tem outros lançamentos; senão, a fila */
export const hrefDeVolta = (i: ImportadoNoFormulario) => `/financeiro/importacoes?aba=pendentes${i.outrosPendentes ? `&doc=${encodeURIComponent(i.documentoId)}` : ""}`;

/** O que vai no corpo do Salvar: de qual lançamento da fila a conta nasceu */
export const refDoImportado = (i: ImportadoNoFormulario) => ({ importado: { documentoId: i.documentoId, lancamentoId: i.lancamentoId } });

/**
 * O preenchimento do formulário: a leitura (`base`; sem ela, só o que a fila tem), por cima dela a regra de automação e,
 * por cima de tudo, o que a pessoa trocou na fila. O campo trocado à mão perde a marca de "lido do documento".
 */
export function comOsDadosDaFila(base: PreenchimentoDocumento | null, i: ImportadoNoFormulario): PreenchimentoDocumento {
  const r = rascunhos.get(chave(i.documentoId, i.lancamentoId));
  const s = i.sugestao;
  const p: PreenchimentoDocumento = base ?? { campos: {}, destaques: {} };
  const categoriaId = (r ? r.categoriaId : s.categoriaId) ?? p.campos.categoriaId ?? "";
  const destaques = { ...p.destaques };
  const dicas = { ...p.dicas };
  if (r) {
    if (r.valor !== p.campos.valor) delete destaques.valor;
    if (r.vencimento !== p.campos.vencimento) delete destaques.dataVencimento;
    if (r.descricao !== s.descricao) delete destaques.descricao;
    if (r.competencia !== undefined) delete destaques.dataCompetencia;
    if (r.formaPagamento !== undefined) delete destaques.forma;
    if (r.clienteId && r.clienteId !== p.campos.contraparteId) delete destaques.contraparte;
  }
  if (categoriaId !== (p.campos.categoriaId ?? "")) {
    delete dicas.categoria;
    delete destaques.categoria;
    if (categoriaId && categoriaId === s.categoriaId) { destaques.categoria = "sugerido"; dicas.categoria = i.categoriaDe === "regra" ? "Sugerida pela regra de automação" : "Sugerida pelo histórico"; }
  }
  const valor = r ? r.valor : s.valor;
  const vencimento = r ? r.vencimento : s.vencimento;
  // As parcelas do documento só valem com o valor e o vencimento dele
  const parcelas = valor === (p.campos.valor ?? null) && vencimento === (p.campos.vencimento ?? null) ? p.parcelas : undefined;
  return {
    ...p, parcelas, destaques, dicas,
    campos: {
      ...p.campos, descricao: r?.descricao ?? s.descricao, valor, vencimento, categoriaId,
      ...((r?.clienteId ?? s.clienteId) && { contraparteId: (r?.clienteId ?? s.clienteId)! }),
      ...(r?.competencia && { competencia: r.competencia }),
      ...(r?.formaPagamento !== undefined && { forma: r.formaPagamento ?? "" }),
      centroCustoId: (r?.centroCustoId !== undefined ? r.centroCustoId : s.centroCustoId) ?? "",
      ...(r?.contaBancariaId !== undefined && { contaBancariaId: r.contaBancariaId ?? "" }),
    },
  };
}

/** A linha no topo do formulário: de qual arquivo da fila a conta vem */
export function AvisoImportado({ i }: { i: ImportadoNoFormulario }) {
  return (
    <p className="flex items-start gap-1.5 text-sm text-ink-muted" data-aviso-importado>
      <Paperclip className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{i.nome}{i.pagina ? `, página ${i.pagina}` : ""} entra como anexo desta conta.</span>
    </p>
  );
}
