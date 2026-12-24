"use client";

import { useMemo, useState } from "react";
import type { ItemTabela } from "@/components/orcamento/itens-tabela";
import { Dica } from "@/components/ui/dica";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { cn, formatarMoeda } from "@/lib/utils";
import { round2 } from "@/lib/arredondar";
import { COLUNAS_COLAR, MAX_LINHAS_COLADAS, interpretarColagem, lerTextoColado, sugerirColunas, type Colunas, type DoCadastro, type ItemColado } from "@/lib/orcamentos/colar-itens";
import { rotuloDoGrupo } from "@/lib/orcamentos/grupos";

/**
 * Colar itens copiados do Excel ou do Google Planilhas: o que é cada coluna, a conferência com o preço que vale no
 * orçamento (o da tabela do cliente, quando há) e o que não entra, com a linha e o motivo. Só o botão muda o orçamento.
 */
const NA_TELA = 50;
const ERROS_NA_TELA = 5;

export function ColarPlanilha({ inicial, cadastro, linhaDe, totalDe, onAdicionar, onFechar }: {
  /** O que foi colado na busca; vazio abre o campo para colar */
  inicial: string;
  cadastro: readonly DoCadastro[];
  /** A linha do orçamento que o item vira, com o preço que vale */
  linhaDe: (i: ItemColado) => ItemTabela;
  totalDe: (l: ItemTabela) => number;
  onAdicionar: (linhas: { linha: ItemTabela; item: ItemColado }[]) => void;
  onFechar: () => void;
}) {
  const [linhas, setLinhas] = useState<string[][]>(() => lerTextoColado(inicial));
  const [ajuste, setAjuste] = useState<{ colunas: Colunas; comCabecalho: boolean } | null>(null);
  const [tipoPadrao, setTipoPadrao] = useState<"SERVICO" | "PRODUTO">("SERVICO");
  const [agrupar, setAgrupar] = useState(true);
  const lido = linhas.length > 0, demais = linhas.length > MAX_LINHAS_COLADAS;
  const sugestao = useMemo(() => sugerirColunas(linhas), [linhas]);
  const { colunas, comCabecalho } = ajuste ?? sugestao;
  const colagem = useMemo(() => interpretarColagem(demais ? [] : linhas, colunas, { comCabecalho, tipoPadrao, cadastro }), [linhas, demais, colunas, comCabecalho, tipoPadrao, cadastro]);
  const prontas = useMemo(() => colagem.itens.map((i) => {
    const item = agrupar ? i : { ...i, pavimento: null, ambiente: null };
    return { item, linha: linhaDe(item) };
  }), [colagem, agrupar]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = round2(prontas.reduce((s, x) => s + totalDe(x.linha), 0));
  const trocarColuna = (i: number, v: Colunas[number]) => setAjuste({ comCabecalho, colunas: colunas.map((c, k) => (k === i ? v : c === v ? "" : c)) });
  const ler = (texto: string) => { setLinhas(lerTextoColado(texto)); setAjuste(null); };
  const exemplo = (i: number) => linhas.slice(comCabecalho ? 1 : 0).map((l) => l[i]).find(Boolean) ?? "";

  return (
    <Modal aberto onFechar={onFechar} titulo="Colar de planilha" tamanho="grande">
      <div className="space-y-4" data-colar-planilha>
        {!lido ? (
          <label className="block text-sm font-medium text-ink">
            Linhas copiadas do Excel ou do Google Planilhas
            <textarea autoFocus rows={8} defaultValue="" onChange={(e) => { if (/[\t\n]/.test(e.target.value.trim())) ler(e.target.value); }} data-campo-colar
              onBlur={(e) => { if (e.target.value.trim()) ler(e.target.value); }} className="input-base mt-1 font-normal" />
          </label>
        ) : (
          <>
            <fieldset>
              <legend className="mb-1.5 flex items-center gap-1 text-sm font-semibold text-ink">Colunas <Dica rotulo="Colunas" texto="Cada coluna colada, com um exemplo do que há nela. A coluna sem nome não entra no orçamento." /></legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {colunas.map((c, i) => (
                  <label key={i} className="min-w-0 text-xs text-ink-muted">
                    <span className="block truncate" title={exemplo(i)}>{(comCabecalho && linhas[0][i]) || `Coluna ${i + 1}`}{exemplo(i) && `: ${exemplo(i)}`}</span>
                    <select value={c} onChange={(e) => trocarColuna(i, e.target.value as Colunas[number])} data-coluna-colada={i} className="input-base select-seta mt-0.5 py-1.5 pr-9">
                      <option value="">Não entra</option>
                      {COLUNAS_COLAR.map((x) => <option key={x.id} value={x.id}>{x.rotulo}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink">
              <label className="inline-flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={comCabecalho} onChange={(e) => setAjuste({ colunas, comCabecalho: e.target.checked })} className="h-4 w-4" data-com-cabecalho /> A primeira linha é o cabeçalho
              </label>
              {colagem.grupos > 0 && (
                <label className="inline-flex min-h-11 items-center gap-2">
                  <input type="checkbox" checked={agrupar} onChange={(e) => setAgrupar(e.target.checked)} className="h-4 w-4" data-agrupar-colados /> Separar por pavimento
                </label>
              )}
              <label className="inline-flex min-h-11 items-center gap-2">
                Item sem cadastro entra como
                <select value={tipoPadrao} onChange={(e) => setTipoPadrao(e.target.value as "SERVICO" | "PRODUTO")} data-tipo-padrao className="h-11 rounded-lg border border-surface-border bg-white px-2 sm:h-9">
                  <option value="SERVICO">Serviço</option><option value="PRODUTO">Produto</option>
                </select>
              </label>
            </div>
            {demais && <p className="text-sm text-atrasado" role="alert">São {linhas.length} linhas. Cabem até {MAX_LINHAS_COLADAS} por vez.</p>}
            {!demais && !colunas.includes("descricao") && <p className="text-sm text-atrasado" role="alert">Falta indicar a coluna da descrição.</p>}
            {colagem.erros.length > 0 && (
              <div className="rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="alert" data-erros-colados={colagem.erros.length}>
                <p className="font-semibold">{colagem.erros.length === 1 ? "1 linha não entra" : `${colagem.erros.length} linhas não entram`}</p>
                <ul>{colagem.erros.slice(0, ERROS_NA_TELA).map((e) => <li key={`${e.linha}-${e.campo}`}>Linha {e.linha}: {e.mensagem}</li>)}</ul>
                {colagem.erros.length > ERROS_NA_TELA && <p>E mais {colagem.erros.length - ERROS_NA_TELA}.</p>}
              </div>
            )}
            {prontas.length > 0 && (
              <ul className="divide-y divide-surface-border rounded-lg border border-surface-border" data-itens-colados={prontas.length}>
                {prontas.slice(0, NA_TELA).map(({ item, linha }) => (
                  <li key={item.linha} className="px-3 py-2 text-sm sm:flex sm:items-baseline sm:gap-3" data-item-colado={item.linha}>
                    <span className="min-w-0 flex-1 text-ink [overflow-wrap:anywhere]">
                      {item.descricao}
                      <span className="block text-xs text-ink-muted">
                        {[agrupar && rotuloDoGrupo(item), linha.grupo === "PRODUTO" ? "Produto" : "Serviço", item.cadastroId ? "do cadastro" : "sem cadastro", linha.bloqueado && "preço da tabela do cliente"].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="block whitespace-nowrap text-xs text-ink-muted tabular-nums sm:text-sm">{linha.quantidade.toLocaleString("pt-BR")} × {formatarMoeda(linha.valorUnitario)}</span>
                    <span className={cn("block whitespace-nowrap text-right font-semibold tabular-nums sm:w-28", linha.valorUnitario ? "text-ink" : "text-atencao-texto")}>{formatarMoeda(totalDe(linha))}</span>
                  </li>
                ))}
                {prontas.length > NA_TELA && <li className="px-3 py-2 text-xs text-ink-muted">E mais {prontas.length - NA_TELA} itens.</li>}
              </ul>
            )}
            <RodapeJanela className="flex-wrap">
              <p className="mr-auto text-sm text-ink">Total: <strong className="tabular-nums" data-total-colado>{formatarMoeda(total)}</strong></p>
              <button type="button" onClick={() => { setLinhas([]); setAjuste(null); }} className="btn-secondary min-h-11 sm:min-h-9" data-colar-outra>Colar outra vez</button>
              <button type="button" disabled={!prontas.length} onClick={() => onAdicionar(prontas)} className="btn-primary min-h-11 sm:min-h-9" data-adicionar-colados>
                {prontas.length === 1 ? "Adicionar 1 item" : `Adicionar ${prontas.length} itens`}
              </button>
            </RodapeJanela>
          </>
        )}
      </div>
    </Modal>
  );
}
