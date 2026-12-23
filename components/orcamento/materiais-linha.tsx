"use client";

import { catalogoDoCliente } from "@/lib/precos/catalogo-cliente";
import { useState } from "react";
import { Boxes, ChevronRight, Package, RotateCcw, Trash2 } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { formatarQtd } from "@/lib/estoque/regras";
import { paraEstoque, paraUso, textoQuantidade, usoDoProduto, type ProdutoComUso } from "@/lib/estoque/unidade-uso";
import {
  ajusteDosMateriais, cobradoAParte, diferencaDoMaterial, ehPeca, LABEL_ORIGEM, materialMudado, pecasDosMateriais, resumoMateriais, valorDaLinha, type CobrancaMateriais, type MaterialOrcamento,
} from "@/lib/orcamentos/materiais";
import { CampoNumero } from "@/components/orcamento/itens-tabela";
import { aplicarMetros, marcarAlteracao, metrosDaLinha, temMetros, voltarAoPadrao } from "@/lib/orcamentos/metros-linha";
import { Disponivel } from "@/components/orcamento/estoque-margem";
import type { SituacaoProduto } from "@/lib/orcamentos/estoque-margem";
import { cn, formatarMoeda } from "@/lib/utils";

const uid = () => Math.random().toString(36).slice(2);
const sinal = (v: number) => (v > 0 ? `+${formatarMoeda(v)}` : v < 0 ? `−${formatarMoeda(-v)}` : formatarMoeda(0));

const NOTA_MUDADO_MAO = "Quantidade mudada à mão: não acompanha mais os metros.";
const NOTA_ACOMPANHA = "Acompanha os metros de linha.";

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
 * Estoque E3.3 — painel "Materiais" de uma linha de serviço do orçamento (SÓ na edição interna; o cliente
 * não vê). Snapshot editável: quantidade, valor de venda, tirar (material da composição vira "não usado" e abate o
 * padrão), material avulso. Mostra o detalhamento do ajuste no serviço (por que o total mudou), as peças que vão
 * como linhas de produto e o custo interno (margem). Valor manual: o total digitado na linha vale; "Recalcular"
 * volta a base + ajuste.
 *
 * Anotações 01/12 — formato planilha: RECOLHIDO por padrão (só o resumo: quantos, ajuste, à parte), e aberto em
 * linhas estreitas com as colunas alinhadas (Material · Disp. · Qtd · Venda · No serviço · Custo · ações). Aqui só
 * entra MATERIAL: a troca Material ⇄ Peça saiu e o avulso só oferece material (a peça entra como produto, na
 * lista de Produtos). O padrão da composição ("3 m · 0,585 kg") foi para o ⓘ da quantidade; diferença zero não
 * mostra "R$ 0,00"; o selo "alterado à mão" saiu — fica só o "voltar ao padrão" quando o item foi mudado.
 */
/**
 * O que a orientação "Interno: o cliente vê só a linha do serviço…" dizia em uma linha inteira, agora
 * no ⓘ ao lado de "Materiais e peças" (economiza a linha em cada serviço do orçamento).
 */
const DICA_MATERIAIS = "Só para a equipe. Cópia da composição do serviço feita na hora de orçar (mudar o cadastro depois não altera este orçamento). O material vai dentro do serviço: o cliente vê a lista, sem valor, e o serviço se ajusta pela diferença do padrão ((quantidade − padrão) × venda: exceder soma, usar menos abate, avulso entra inteiro). Peça não entra aqui: adicione na lista de Produtos (a peça que já vem na composição do serviço vai para lá sozinha). O custo é só interno (margem); não entra no preço. Sem baixa de estoque aqui.";
// "Orçamento E2": a mesma ajuda para a empresa que cobra os materiais à parte
const DICA_MATERIAIS_A_PARTE = "Só para a equipe. Cópia da composição do serviço feita na hora de orçar (mudar o cadastro depois não altera este orçamento). Esta empresa cobra os materiais à parte: o material vai em linha própria, com valor, e o serviço fica na base. Peça não entra aqui: adicione na lista de Produtos. O custo é só interno (margem); não entra no preço. Sem baixa de estoque aqui.";

/** Colunas da planilha (computador): Material | Disp. | Qtd | Venda (un.) | No serviço | Custo | ações */
const COLUNAS_COM_CUSTO = "sm:grid-cols-[minmax(0,1fr)_5.5rem_6rem_6rem_6rem_5.5rem_3.25rem]";
const COLUNAS_SEM_CUSTO = "sm:grid-cols-[minmax(0,1fr)_5.5rem_6rem_6rem_6rem_3.25rem]";
const rotuloCelular = "sm:sr-only text-[10px] text-ink-subtle";

export function MateriaisLinha({ item, clienteId, tabelaDoClienteId = null, catalogoProdutos, onChange, somenteLeitura = false, buscarAvulso, verCusto = true, situacao, regra, mostrarFalta = true, abertoInicial = false }: {
  item: LinhaComMateriais;
  clienteId: string | null;
  /** Anotações 03/12: a tabela ligada ao cliente (null = sem tabela) — o avulso não oferece produto exclusivo de outra tabela */
  tabelaDoClienteId?: string | null;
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
  /** Anotações 01/12: o "faltam N" só depois que o cliente aprova (antes, só o disponível, discreto) */
  mostrarFalta?: boolean;
  /** Anotações 01/12: recolhido por padrão (só o resumo) */
  abertoInicial?: boolean;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const ms = item.materiais ?? [];
  const v = valorDaLinha(item, regra);
  const r = resumoMateriais(ms, regra);
  // Aqui só entra material: o avulso não oferece peça (a peça entra como produto, na lista de Produtos). Anotações 03/12:
  // nem o exclusivo da tabela de outro cliente; os da tabela do cliente vêm primeiro (lib/precos/catalogo-cliente)
  const soMateriais = catalogoDoCliente(catalogoProdutos.filter((p) => p.uso !== "PECA"), tabelaDoClienteId).todos;
  const colunas = verCusto ? COLUNAS_COM_CUSTO : COLUNAS_SEM_CUSTO;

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
    <div className="mt-0.5 mb-1 rounded-md border border-surface-border bg-surface-page/60" data-materiais-linha data-total-materiais={ms.length} data-aberto={aberto ? "true" : "false"} data-somente-leitura={somenteLeitura ? "true" : undefined}>
      {/* Resumo (sempre visível): abre e fecha a planilha */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2 py-1">
        <span className="inline-flex items-center gap-1">
          <button type="button" onClick={() => setAberto((a) => !a)} className="inline-flex items-center gap-1 rounded text-xs font-semibold text-ink text-left hover:text-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-acento/30" aria-expanded={aberto} data-abrir-materiais
            title={aberto ? "Recolher os materiais" : "Expandir os materiais"}>
            <ChevronRight className={cn("w-3.5 h-3.5 text-ink-muted transition-transform", aberto && "rotate-90")} aria-hidden />
            <Boxes className="w-3.5 h-3.5 text-ink-muted" aria-hidden /> Materiais ({ms.length})
            <span className="sr-only">{aberto ? " — recolher" : " — expandir"}</span>
          </button>
          <Dica rotulo="Materiais" texto={regra === "A_PARTE" ? DICA_MATERIAIS_A_PARTE : DICA_MATERIAIS} />
        </span>
        {comMetros && (
          <label className="inline-flex items-center gap-1.5 text-xs text-ink" data-metros-linha data-metros-padrao={Number(item.metrosPadrao)}>
            <span className="font-semibold">Metros de linha</span>
            <CampoNumero valor={metros} casas={2} onValor={mudarMetros} aria-label="Metros de linha" data-campo-metros className="!bg-white !border-surface-border !py-0.5 w-16 text-xs" disabled={somenteLeitura} />
            <Dica rotulo="Metros de linha" texto={`O kit cobre ${formatarQtd(Number(item.metrosPadrao))} m. Os materiais que acompanham os metros mudam junto; o metro a mais soma no serviço.`} />
          </label>
        )}
        <span className="ml-auto text-[11px] text-ink-muted tabular-nums" data-resumo-linha>
          Ajuste no serviço: <strong className={cn(r.ajuste > 0 && "text-ink", r.ajuste < 0 && "text-ok-texto")} data-ajuste={r.ajuste}>{sinal(r.ajuste)}</strong>
          {v.ajusteMetros > 0 && <> · Metros a mais: <strong data-ajuste-metros={v.ajusteMetros}>{sinal(v.ajusteMetros)}</strong></>}
          {r.quantasPecas > 0 && <> · {regra === "A_PARTE" ? "À parte" : "Peças à parte"}: <strong data-pecas={r.pecas}>{formatarMoeda(r.pecas)}</strong></>}
        </span>
      </div>
      {aberto && (
        <div className="px-2 pb-2 space-y-1.5" data-planilha-materiais>
          {erro && <p role="alert" className="text-xs text-atrasado-texto">{erro}</p>}
          {ms.length === 0 ? <p className="text-xs text-ink-subtle italic px-1" data-sem-materiais>Nenhum material.</p> : (
            <div className="rounded border border-surface-border bg-white text-xs" role="table" aria-label="Materiais do serviço">
              <div role="row" className={cn("hidden sm:grid gap-x-2 border-b border-surface-border bg-surface-alt px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted", colunas)}>
                <span role="columnheader">Material</span>
                <span role="columnheader" className="text-right">Disp.</span>
                <span role="columnheader" className="text-right">Qtd</span>
                <span role="columnheader" className="text-right">Venda (un.)</span>
                <span role="columnheader" className="text-right">{regra === "A_PARTE" ? "À parte" : "No serviço"}</span>
                {verCusto && <span role="columnheader" className="text-right">Custo</span>}
                <span role="columnheader" className="sr-only">Ações</span>
              </div>
              {ms.map((m) => {
                const peca = ehPeca(m);
                const produtoUso = m.produtoId ? (catalogoProdutos.find((p) => p.id === m.produtoId) as ProdutoComUso | undefined) ?? null : null;
                const uso = usoDoProduto(produtoUso);
                const naoUsado = m.quantidade <= 0 && m.quantidadePadrao > 0;
                const dif = diferencaDoMaterial(m, regra);
                // Vai em linha própria (com valor): a Peça sempre; o Material quando a empresa cobra à parte
                const aParte = cobradoAParte(m, regra);
                const valorCelula = aParte ? pecasDosMateriais([m], regra)[0]?.valorTotal ?? 0 : dif;
                const mudado = materialMudado(m);
                const textoPadrao = uso ? textoQuantidade(m.quantidadePadrao, produtoUso, m.unidade) : `${formatarQtd(m.quantidadePadrao)} ${m.unidade}`;
                const origem = `${LABEL_ORIGEM[m.origem]}${m.origem === "KIT" && m.kitNome ? ` ${m.kitNome}` : ""}`;
                const notaMetros = comMetros && m.escalaComprimento ? (m.alteradoMao ? NOTA_MUDADO_MAO : NOTA_ACOMPANHA) : null;
                const dicaQtd = m.quantidadePadrao > 0
                  ? [`Padrão do serviço: ${textoPadrao}.`, `Origem: ${origem}.`, notaMetros].filter(Boolean).join(" ")
                  : "Avulso: não estava na composição (entra inteiro).";
                return (
                  <div key={m.id} role="row" className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 items-center border-b border-surface-linha last:border-b-0 px-2 py-0.5 hover:bg-surface-alt/40", colunas, naoUsado && "text-ink-muted")}
                    data-material={m.produtoId ?? ""} data-comportamento-material={m.comportamento} data-nao-usado={naoUsado ? "true" : undefined} data-mudado={mudado ? "true" : undefined}>
                    <div role="cell" className="col-span-2 sm:col-span-1 min-w-0 flex items-center gap-1.5">
                      <span className={cn("truncate text-ink", naoUsado && "line-through decoration-ink-subtle")} title={m.descricao}>{m.descricao}</span>
                      {naoUsado && <span className="shrink-0 text-[10px] font-semibold text-ink-muted">não usado</span>}
                      {/* Peça que já veio na composição (ou de um orçamento antigo): não se troca aqui; vai para Produtos */}
                      {peca && <span className="shrink-0 text-[10px] font-semibold text-acento" data-comportamento={m.comportamento} title="Peça: vai como linha de produto, cobrada à parte">Peça · em Produtos</span>}
                    </div>
                    <div role="cell" className="text-right">
                      <span className={rotuloCelular}>Disp. </span>
                      {m.produtoId ? <Disponivel quantidade={m.quantidade} situacao={situacao?.[m.produtoId]} compacto mostrarFalta={mostrarFalta} semRotulo /> : <span className="text-ink-subtle">—</span>}
                    </div>
                    <label role="cell" className="flex items-center justify-end gap-0.5">
                      <span className={rotuloCelular}>Qtd{uso ? ` (${uso.unidadeUso})` : ""}</span>
                      {/* ESTOQUE-CONTAGEM (parte 2): com unidade de uso, digita em uso (m) e grava na de estoque (kg) */}
                      <CampoNumero valor={uso ? paraUso(m.quantidade, uso.fator) : m.quantidade} onValor={(q) => mudarQuantidade(m, uso ? paraEstoque(Math.max(0, q), uso.fator) : Math.max(0, q))} aria-label={`Quantidade de ${m.descricao}`} data-qtd-material
                        title={uso ? `${formatarQtd(m.quantidade)} ${m.unidade} no estoque` : undefined} data-qtd-estoque={uso ? m.quantidade : undefined}
                        className="!bg-transparent !py-0 text-xs" disabled={somenteLeitura} />
                      <span className="shrink-0 text-[10px] text-ink-subtle w-5 text-left">{uso ? uso.unidadeUso : m.unidade}</span>
                      <span className="shrink-0 text-ink-subtle" data-qtd-padrao={m.quantidadePadrao} data-texto-padrao={textoPadrao}><Dica rotulo={`Padrão de ${m.descricao}`} texto={dicaQtd} lado="esquerda" /></span>
                    </label>
                    <label role="cell" className="block">
                      <span className={rotuloCelular}>Venda (un.)</span>
                      <CampoNumero valor={m.valorVendaUnit} casas={2} onValor={(p) => mudar(m.id!, { valorVendaUnit: Math.max(0, p) })} aria-label={`Valor de venda de ${m.descricao}`} data-venda-material className="!bg-transparent !py-0 text-xs" disabled={somenteLeitura} />
                    </label>
                    <div role="cell" className="text-right tabular-nums">
                      <span className={rotuloCelular}>{aParte ? "À parte " : "No serviço "}</span>
                      {/* Diferença zero não mostra "R$ 0,00" (nada muda no serviço) */}
                      {valorCelula === 0 ? <span className="text-ink-subtle" data-diferenca={aParte ? undefined : 0} data-a-parte={aParte ? "true" : undefined} aria-label="sem diferença">—</span> : (
                        <span className={cn("font-semibold", !aParte && dif < 0 && "text-ok-texto")} data-diferenca={aParte ? undefined : dif} data-a-parte={aParte ? "true" : undefined}>
                          {aParte ? formatarMoeda(valorCelula) : sinal(dif)}
                        </span>
                      )}
                    </div>
                    {verCusto && (
                      <div role="cell" className="text-right tabular-nums text-ink-subtle">
                        <span className={rotuloCelular}>Custo </span>
                        <span data-custo-material>{m.custoUnit == null ? "sem custo" : formatarMoeda(m.custoUnit * m.quantidade)}</span>
                      </div>
                    )}
                    <div role="cell" className="flex justify-end gap-0.5">
                      {!somenteLeitura && mudado && (
                        <button type="button" onClick={() => onChange({ materiais: ms.map((x) => (x.id === m.id ? voltarAoPadrao(x) : x)) })} className="p-0.5 text-ink-muted hover:text-ink rounded" aria-label={`Voltar ${m.descricao} ao padrão`} title={`Voltar ao padrão (${textoPadrao})`} data-voltar-padrao><RotateCcw className="w-3.5 h-3.5" /></button>
                      )}
                      {!somenteLeitura && !naoUsado && (
                        <button type="button" onClick={() => tirar(m)} className="p-0.5 text-ink-muted hover:text-atrasado rounded" aria-label={`Tirar ${m.descricao}`} title={m.quantidadePadrao > 0 ? "Não usar (abate o padrão do serviço)" : "Excluir"} data-tirar-material><Trash2 className="w-3.5 h-3.5" /></button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {!somenteLeitura && (
            <div className="min-w-[220px] max-w-sm">
              <SeletorCadastro entidade="produtos" itens={soMateriais} valor="" onChange={(v) => void adicionarAvulso(v)} placeholder={carregando ? "Adicionando…" : "+ Material avulso…"} semCriar disabled={carregando} nome="material-avulso" />
            </div>
          )}

          <div className="rounded border border-surface-border bg-white px-2 py-1 text-xs space-y-0.5" data-resumo-materiais>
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
