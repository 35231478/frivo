"use client";

import { useState } from "react";
import { ArrowLeftRight, Boxes, Package, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { PilulaComportamento } from "@/components/estoque/categoria-produto";
import { LABEL_COMPORTAMENTO } from "@/lib/estoque/categoria";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { formatarQtd } from "@/lib/estoque/regras";
import { paraEstoque, paraUso, textoQuantidade, usoDoProduto, type ProdutoComUso } from "@/lib/estoque/unidade-uso";
import {
  ajusteDosMateriais, cobradoAParte, diferencaDoMaterial, ehPeca, LABEL_ORIGEM, resumoMateriais, trocarUso, valorDaLinha, type CobrancaMateriais, type MaterialOrcamento,
} from "@/lib/orcamentos/materiais";
import { CampoNumero } from "@/components/orcamento/itens-tabela";
import { aplicarMetros, marcarAlteracao, metrosDaLinha, temMetros, voltarAoPadrao } from "@/lib/orcamentos/metros-linha";
import { Disponivel } from "@/components/orcamento/estoque-margem";
import type { SituacaoProduto } from "@/lib/orcamentos/estoque-margem";
import { cn, formatarMoeda } from "@/lib/utils";

const uid = () => Math.random().toString(36).slice(2);
const sinal = (v: number) => (v > 0 ? `+${formatarMoeda(v)}` : v < 0 ? `−${formatarMoeda(-v)}` : formatarMoeda(0));

export interface LinhaComMateriais {
  id?: string;
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal?: number | null;
  valorManual?: boolean;
  materiais?: MaterialOrcamento[];
  /** Parte 3 (metros de linha): os metros, o que o kit cobre e o valor do metro adicional */
  metrosLinha?: number | null;
  metrosPadrao?: number | null;
  valorMetroAdicional?: number | null;
}

/**
 * Estoque E3.3 — painel "Materiais e peças" de uma linha de serviço do orçamento (SÓ na edição interna; o cliente
 * não vê). Snapshot editável: quantidade, valor de venda, tirar (material da composição vira "não usado" e abate o
 * padrão), material avulso. Mostra o detalhamento do ajuste no serviço (por que o total mudou), as peças que vão
 * como linhas de produto e o custo interno (margem). Valor manual: o total digitado na linha vale; "Recalcular"
 * volta a base + ajuste.
 */
/**
 * O que a orientação "Interno: o cliente vê só a linha do serviço…" dizia em uma linha inteira, agora
 * no ⓘ ao lado de "Materiais e peças" (economiza a linha em cada serviço do orçamento).
 */
const DICA_MATERIAIS = "Só para a equipe. Cópia da composição do serviço feita na hora de orçar (mudar o cadastro depois não altera este orçamento). MATERIAL vai dentro do serviço: o cliente vê a lista, sem valor, e o serviço se ajusta pela diferença do padrão ((quantidade − padrão) × venda: exceder soma, usar menos abate, avulso entra inteiro). PEÇA vai em linha própria, com valor, cobrada à parte. Material ou Peça se troca aqui, só neste orçamento (ex.: gás cobrado por kg). O custo é só interno (margem); não entra no preço. Sem baixa de estoque aqui.";
// "Orçamento E2": a mesma ajuda para a empresa que cobra os materiais à parte
const DICA_MATERIAIS_A_PARTE = "Só para a equipe. Cópia da composição do serviço feita na hora de orçar (mudar o cadastro depois não altera este orçamento). Esta empresa cobra os materiais à parte: MATERIAL e PEÇA vão em linha própria, com valor, e o serviço fica na base. Material ou Peça se troca aqui, só neste orçamento. O custo é só interno (margem); não entra no preço. Sem baixa de estoque aqui.";

export function MateriaisLinha({ item, clienteId, catalogoProdutos, onChange, somenteLeitura = false, buscarAvulso, verCusto = true, situacao, regra }: {
  item: LinhaComMateriais;
  clienteId: string | null;
  catalogoProdutos: ItemCadastro[];
  onChange: (patch: Partial<LinhaComMateriais>) => void;
  /** Item que veio do orçamento aprovado (OS): mostra, não edita */
  somenteLeitura?: boolean;
  /** De onde vem o material avulso (padrão: a rota do orçamento; a OS usa a dela) */
  buscarAvulso?: (produtoId: string) => Promise<{ material?: MaterialOrcamento; erro?: string }>;
  /** "Orçamentos › Ver custo e margem": sem ela, nenhum custo aparece (e o servidor nem o manda) */
  verCusto?: boolean;
  /** Disponível em estoque por produto (só com o módulo Estoque ligado) */
  situacao?: Record<string, SituacaoProduto>;
  /** "Orçamento E2": regra de cobrança dos materiais (A_PARTE: o Material também vai em linha própria, com valor) */
  regra?: CobrancaMateriais | null;
}) {
  const [aberto, setAberto] = useState(true);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const ms = item.materiais ?? [];
  const v = valorDaLinha(item, regra);
  const r = resumoMateriais(ms, regra);

  const mudar = (id: string, patch: Partial<MaterialOrcamento>) => onChange({ materiais: ms.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  // Parte 3: a quantidade digitada num item que acompanha os metros o deixa "alterado à mão" (não é sobrescrito)
  const mudarQuantidade = (m: MaterialOrcamento, quantidade: number) => onChange({ materiais: ms.map((x) => (x.id === m.id ? marcarAlteracao(x, quantidade) : x)) });
  const comMetros = temMetros(item);
  const metros = comMetros ? metrosDaLinha(item) : 0;
  const mudarMetros = (q: number) => { const v = Math.max(0, q); onChange({ metrosLinha: v, materiais: aplicarMetros(ms, v) }); };
  const tirar = (m: MaterialOrcamento) => {
    // Da composição: fica como "não usado" (quantidade 0) — usar menos abate; avulso some de vez
    if (m.quantidadePadrao > 0) mudar(m.id!, { quantidade: 0 });
    else onChange({ materiais: ms.filter((x) => x.id !== m.id) });
  };
  async function adicionarAvulso(produtoId: string) {
    if (!produtoId) return;
    setCarregando(true); setErro("");
    try {
      const d = buscarAvulso ? await buscarAvulso(produtoId) : await fetch(`/api/orcamentos/materiais-padrao?produtoId=${encodeURIComponent(produtoId)}${clienteId ? `&clienteId=${encodeURIComponent(clienteId)}` : ""}`, { cache: "no-store" }).then(async (r) => (await r.json().catch(() => null)) ?? { erro: "Não foi possível adicionar o material." });
      if (!d?.material) { setErro(d?.erro ?? "Não foi possível adicionar o material."); return; }
      onChange({ materiais: [...ms, { ...d.material, id: uid() }] });
    } catch { setErro("Erro de conexão."); } finally { setCarregando(false); }
  }

  return (
    <div className="mt-1 mb-1 rounded-lg border border-surface-border bg-surface-page/60" data-materiais-linha data-total-materiais={ms.length} data-somente-leitura={somenteLeitura ? "true" : undefined}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <span className="inline-flex items-center gap-1">
          <button type="button" onClick={() => setAberto((a) => !a)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink text-left" aria-expanded={aberto} data-abrir-materiais>
            <Boxes className="w-3.5 h-3.5 text-ink-muted" aria-hidden /> Materiais e peças ({ms.length})
          </button>
          <Dica rotulo="Materiais e peças" texto={regra === "A_PARTE" ? DICA_MATERIAIS_A_PARTE : DICA_MATERIAIS} />
        </span>
        {comMetros && (
          <label className="inline-flex items-center gap-1.5 text-xs text-ink" data-metros-linha>
            <span className="font-semibold">Metros de linha</span>
            <CampoNumero valor={metros} casas={2} onValor={mudarMetros} aria-label="Metros de linha" data-campo-metros className="!bg-white !border-surface-border !py-0.5 w-16 text-xs" disabled={somenteLeitura} />
            <span className="text-[11px] text-ink-muted">padrão {formatarQtd(Number(item.metrosPadrao))} m</span>
          </label>
        )}
        <span className="text-[11px] text-ink-muted tabular-nums">
          Ajuste no serviço: <strong className={cn(r.ajuste > 0 && "text-ink", r.ajuste < 0 && "text-ok-texto")} data-ajuste={r.ajuste}>{sinal(r.ajuste)}</strong>
          {v.ajusteMetros > 0 && <> · Metros a mais: <strong data-ajuste-metros={v.ajusteMetros}>{sinal(v.ajusteMetros)}</strong></>}
          {r.quantasPecas > 0 && <> · {regra === "A_PARTE" ? "À parte" : "Peças à parte"}: <strong data-pecas={r.pecas}>{formatarMoeda(r.pecas)}</strong></>}
        </span>
      </div>
      {aberto && (
        <div className="px-3 pb-3 space-y-2">
          {erro && <p role="alert" className="text-xs text-atrasado-texto">{erro}</p>}
          {ms.length === 0 && <p className="text-xs text-ink-subtle italic" data-sem-materiais>Nenhum material.</p>}
          <div className="space-y-1">
            {ms.map((m) => {
              const peca = ehPeca(m);
              const produtoUso = m.produtoId ? (catalogoProdutos.find((p) => p.id === m.produtoId) as ProdutoComUso | undefined) ?? null : null;
              const uso = usoDoProduto(produtoUso);
              const naoUsado = m.quantidade <= 0 && m.quantidadePadrao > 0;
              const dif = diferencaDoMaterial(m, regra);
              // Vai em linha própria (com valor): a Peça sempre; o Material quando a empresa cobra à parte
              const aParte = cobradoAParte(m, regra);
              return (
                <div key={m.id} className={cn("grid grid-cols-2 sm:grid-cols-[minmax(0,1.4fr)_auto_5rem_5rem_6.5rem_6.5rem_2rem] gap-x-2 gap-y-1 items-center rounded-md bg-white border border-surface-border px-2 py-1.5 text-xs", naoUsado && "opacity-70")}
                  data-material={m.produtoId ?? ""} data-comportamento-material={m.comportamento} data-nao-usado={naoUsado ? "true" : undefined}>
                  <div className="col-span-2 sm:col-span-1 min-w-0 flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-ink truncate">{m.descricao}</span>
                    {m.produtoId && <span className="text-[10px]"><Disponivel quantidade={m.quantidade} situacao={situacao?.[m.produtoId]} compacto /></span>}
                    <span className="text-[10px] text-ink-subtle">{LABEL_ORIGEM[m.origem]}{m.origem === "KIT" && m.kitNome ? ` ${m.kitNome}` : ""}</span>
                    {naoUsado && <span className="text-[10px] font-semibold bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded">não usado</span>}
                    {comMetros && m.escalaComprimento && !m.alteradoMao && <span className="text-[10px] text-ink-subtle" data-acompanha-metros>acompanha os metros</span>}
                    {m.alteradoMao && <span className="text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-1.5 py-0.5 rounded" data-alterado-mao>alterado à mão</span>}
                  </div>
                  {somenteLeitura ? <PilulaComportamento comportamento={m.comportamento} /> : (
                    <button type="button" onClick={() => mudar(m.id!, trocarUso(m))} data-trocar-uso
                      className="inline-flex items-center gap-1 rounded-full border border-surface-border bg-white px-2 py-0.5 text-[10px] font-semibold text-ink-muted hover:border-primary-300 hover:text-primary-700 whitespace-nowrap justify-self-start"
                      aria-label={`Trocar ${m.descricao} para ${peca ? "Material" : "Peça"}`}
                      title={`Trocar para ${peca ? "Material" : "Peça"} só neste orçamento (o cadastro não muda)`}>
                      <span data-comportamento={m.comportamento}>{LABEL_COMPORTAMENTO[m.comportamento]}</span>
                      <ArrowLeftRight className="w-3 h-3" aria-hidden />
                    </button>
                  )}
                  <label className="block">
                    <span className="block text-[10px] text-ink-subtle">Padrão</span>
                    <span className="tabular-nums text-ink-muted" data-qtd-padrao={m.quantidadePadrao}>{uso ? textoQuantidade(m.quantidadePadrao, produtoUso, m.unidade) : `${formatarQtd(m.quantidadePadrao)} ${m.unidade}`}</span>
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-ink-subtle">Qtd{uso ? ` (${uso.unidadeUso})` : ""}</span>
                    {/* ESTOQUE-CONTAGEM (parte 2): com unidade de uso, digita em uso (m) e grava na de estoque (kg) */}
                    <CampoNumero valor={uso ? paraUso(m.quantidade, uso.fator) : m.quantidade} onValor={(q) => mudarQuantidade(m, uso ? paraEstoque(Math.max(0, q), uso.fator) : Math.max(0, q))} aria-label={`Quantidade de ${m.descricao}`} data-qtd-material className="!bg-white !border-surface-border !py-0.5 text-xs" disabled={somenteLeitura} />
                    {uso && <span className="block text-[10px] text-ink-subtle tabular-nums text-right" data-qtd-estoque={m.quantidade}>{formatarQtd(m.quantidade)} {m.unidade}</span>}
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-ink-subtle">Venda (un.)</span>
                    <CampoNumero valor={m.valorVendaUnit} casas={2} onValor={(p) => mudar(m.id!, { valorVendaUnit: Math.max(0, p) })} aria-label={`Valor de venda de ${m.descricao}`} data-venda-material className="!bg-white !border-surface-border !py-0.5 text-xs" disabled={somenteLeitura} />
                  </label>
                  <div className="text-right">
                    <span className="block text-[10px] text-ink-subtle">{aParte ? "À parte" : "No serviço"}</span>
                    <span className={cn("tabular-nums font-semibold", !aParte && dif < 0 && "text-ok-texto")} data-diferenca={aParte ? undefined : dif} data-a-parte={aParte ? "true" : undefined}>
                      {aParte ? formatarMoeda(m.quantidade * m.valorVendaUnit) : sinal(dif)}
                    </span>
                    {verCusto && (
                      <span className="block text-[10px] text-ink-subtle" data-custo-material>
                        {m.custoUnit == null ? "sem custo" : `custo ${formatarMoeda(m.custoUnit * m.quantidade)}`}
                      </span>
                    )}
                  </div>
                  <div className="flex justify-end">
                    {somenteLeitura ? null : m.alteradoMao ? (
                      <button type="button" onClick={() => onChange({ materiais: ms.map((x) => (x.id === m.id ? voltarAoPadrao(x) : x)) })} className="p-1 text-ink-muted hover:text-ink" aria-label={`Voltar ${m.descricao} ao padrão`} title="Voltar ao padrão (acompanha os metros)" data-voltar-padrao><RotateCcw className="w-3.5 h-3.5" /></button>
                    ) : naoUsado ? (
                      <button type="button" onClick={() => mudar(m.id!, { quantidade: m.quantidadePadrao })} className="p-1 text-ink-muted hover:text-ink" aria-label={`Voltar a usar ${m.descricao}`} title="Voltar ao padrão"><Undo2 className="w-3.5 h-3.5" /></button>
                    ) : (
                      <button type="button" onClick={() => tirar(m)} className="p-1 text-ink-muted hover:text-atrasado" aria-label={`Tirar ${m.descricao}`} title={m.quantidadePadrao > 0 ? "Não usar (abate o padrão do serviço)" : "Excluir"}><Trash2 className="w-3.5 h-3.5" /></button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {!somenteLeitura && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-[220px] flex-1 max-w-sm">
                <SeletorCadastro entidade="produtos" itens={catalogoProdutos} valor="" onChange={(v) => void adicionarAvulso(v)} placeholder={carregando ? "Adicionando…" : "+ Material ou peça avulso…"} semCriar disabled={carregando} nome="material-avulso" />
              </div>
            </div>
          )}

          <div className="rounded-md bg-white border border-surface-border px-3 py-2 text-xs space-y-1" data-resumo-materiais>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5">
              <span className="text-ink-muted">Serviço: base {formatarMoeda(v.valorBase ?? 0)} {sinal(ajusteDosMateriais(ms, regra)).startsWith("−") ? "−" : "+"} materiais {formatarMoeda(Math.abs(r.ajuste))}{v.ajusteMetros > 0 ? ` + metros a mais ${formatarMoeda(v.ajusteMetros)}` : ""}</span>
              <span className="tabular-nums">= <strong data-total-linha={v.valorTotal}>{formatarMoeda(v.valorManual ? Math.max(0, (v.valorBase ?? 0) + v.ajuste) : v.valorTotal)}</strong></span>
            </div>
            {v.valorManual && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-atencao-texto" data-valor-manual>
                <span>Valor manual na linha: <strong className="tabular-nums">{formatarMoeda(v.valorTotal)}</strong> (o cálculo acima não está sendo usado)</span>
                {!somenteLeitura && <button type="button" onClick={() => onChange({ valorManual: false, valorTotal: undefined })} className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:text-primary-700" data-recalcular><RotateCcw className="w-3 h-3" /> Recalcular</button>}
              </div>
            )}
            {r.quantasPecas > 0 && <p className="text-ink-muted" data-resumo-a-parte={r.quantasPecas}><Package className="inline w-3 h-3 mr-1" aria-hidden />{r.quantasPecas} {regra === "A_PARTE" ? (r.quantasPecas === 1 ? "item vai" : "itens vão") : (r.quantasPecas === 1 ? "peça vai" : "peças vão")} como linha de produto, cobrada à parte: <strong className="tabular-nums">{formatarMoeda(r.pecas)}</strong></p>}
            {verCusto && <p className="flex items-center gap-1 text-ink-subtle" data-custo-interno={r.custoTotal}>
              <span>Custo interno: {formatarMoeda(r.custoTotal)}{r.semCusto > 0 ? ` · ${r.semCusto} sem custo` : ""}</span>
              <Dica rotulo="Custo interno" texto="Último custo de compra dos materiais. Só para a margem: não entra no preço nem aparece para o cliente." />
            </p>}
          </div>
        </div>
      )}
    </div>
  );
}
