"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDownUp, Archive, Check, FileUp, Search } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { useJanelasConciliacao } from "@/components/financeiro/conciliacao/janelas";
import {
  avisoAoConciliar, filtrarPendentes, ordenarPendentes, ROTULO_ORDEM, situacaoDoCandidato, tipoDaLinha,
  type CandidatoFrivo, type FiltroTipoPendente, type LinhaBanco, type OrdemPendentes,
} from "@/lib/financeiro/conciliacao";

export interface ParTela { linha: LinhaBanco; par: CandidatoFrivo | null }
export interface ContaOpcao { id: string; nome: string; ativo: boolean }

export interface AbaPendentesProps {
  conta: { id: string; nome: string; ativo: boolean };
  pares: ParTela[];
  resumo: { todos: number; recebimentos: number; pagamentos: number };
  aviso: { mes: string; texto: string } | null;
  /** Já importou extrato nesta conta (sem isso, a aba convida a importar) */
  importou: boolean;
  hoje: string;
  /** As contas da empresa (Nova transferência) */
  contas: ContaOpcao[];
}

/** O lugar do ícone no item de Ordenar que não está escolhido (os textos ficam alinhados) */
const Vazio = ({ className }: { className?: string }) => <span className={className} aria-hidden />;

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const diaSemana = (dia: string) => SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];
const br = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const valorTexto = (v: number) => formatarMoeda(v).replace("R$", "").trim();
/** A descrição do banco vem em maiúsculas; o lançamento novo começa com ela em caixa de frase */
export const descricaoSugerida = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

async function enviar(url: string, corpo: unknown): Promise<{ ok: boolean; erro?: string; campos?: Record<string, string> }> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true } : { ok: false, erro: d.erro ?? "Não foi possível concluir.", campos: d.campos };
  } catch { return { ok: false, erro: "Erro de conexão." }; }
}

/**
 * A aba Conciliações pendentes do detalhe da conta (docs/fluxo-extrato/proposta.md, Parte 7), na ordem do Conta
 * Azul: o aviso de mês anterior, a busca, os contadores que também filtram, Ordenar, e os pares lado a lado: a linha
 * do banco à esquerda, Conciliar no meio e, à direita, o lançamento encontrado ou o Novo lançamento / Nova
 * transferência. Buscar lançamento, a seleção em lote, Editar e Desvincular entram com o F11.
 */
export function AbaPendentes({ conta, pares, resumo, aviso, importou, hoje, contas }: AbaPendentesProps) {
  const janelas = useJanelasConciliacao();
  const onImportar = () => janelas?.abrir("importar");
  const onArquivados = () => janelas?.abrir("arquivados");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState<FiltroTipoPendente>("TODOS");
  const [ordem, setOrdem] = useState<OrdemPendentes>("DATA_ASC");
  const categorias = useCadastro("categorias-financeiras");
  const fornecedores = useCadastro("fornecedores");
  const centros = useCadastro("centros-custo");

  const visiveis = useMemo(() => {
    const porId = new Map(pares.map((p) => [p.linha.id, p]));
    return ordenarPendentes(filtrarPendentes(pares.map((p) => p.linha), tipo, q), ordem).map((l) => porId.get(l.id)!);
  }, [pares, tipo, q, ordem]);

  const hrefAviso = (mes: string) => {
    const p = new URLSearchParams(sp.toString());
    for (const k of ["de", "ate", "periodo", "ref", "pagina"]) p.delete(k);
    p.set("mes", mes); p.set("aba", "pendentes");
    return `${pathname}?${p.toString()}`;
  };

  if (!importou) {
    return (
      <div className="card p-8 text-center space-y-3" data-conciliacao-vazia>
        <FileUp className="w-8 h-8 mx-auto text-ink-subtle" aria-hidden />
        <p className="text-sm text-ink">Importe o extrato do banco (arquivo OFX) para conciliar os lançamentos desta conta.</p>
        <p className="text-xs text-ink-muted">No site ou no aplicativo do banco, exporte o extrato no formato OFX (Money).</p>
        {conta.ativo && <Button onClick={onImportar} data-importar-vazio><FileUp className="w-4 h-4" />Importar extrato (.OFX)</Button>}
      </div>
    );
  }

  const contadores: { chave: FiltroTipoPendente; rotulo: string; n: number; cor: string }[] = [
    { chave: "TODOS", rotulo: "Todos", n: resumo.todos, cor: "text-primary-700" },
    { chave: "RECEBIMENTOS", rotulo: "Recebimentos", n: resumo.recebimentos, cor: "text-ok-texto" },
    { chave: "PAGAMENTOS", rotulo: "Pagamentos", n: resumo.pagamentos, cor: "text-atrasado" },
  ];
  const outras = contas.filter((c) => c.id !== conta.id && c.ativo);

  return (
    <div className="space-y-4" data-aba-pendentes>
      {aviso && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-atencao/40 bg-atencao-claro px-4 py-3 text-sm text-atencao-texto" data-aviso-mes>
          <span>{aviso.texto}</span>
          <Link href={hrefAviso(aviso.mes)} className="inline-flex items-center rounded-lg border border-surface-border bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-alt">Ver conciliações pendentes</Link>
        </div>
      )}

      <div className="card p-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block w-full sm:w-80">
              <span className="block text-sm font-medium text-ink mb-1">Pesquise o lançamento do banco</span>
              <span className="relative block">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" aria-hidden />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Descrição ou valor" data-busca-banco
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </span>
            </label>
            {(q || tipo !== "TODOS") && <button type="button" onClick={() => { setQ(""); setTipo("TODOS"); }} className="h-10 text-sm text-primary-600 hover:underline">Limpar filtros</button>}
          </div>
          <Button variant="outline" onClick={onArquivados} data-ver-arquivados><Archive className="w-4 h-4" />Ver lançamentos arquivados</Button>
        </div>

        <div className="grid grid-cols-3 rounded-card border border-surface-border overflow-hidden" role="tablist" aria-label="Tipo de lançamento do banco">
          {contadores.map((c) => (
            <button key={c.chave} type="button" role="tab" aria-selected={tipo === c.chave} onClick={() => setTipo(c.chave)} data-contador={c.chave}
              className={cn("py-3 text-center border-t-2 transition-colors", tipo === c.chave ? "border-primary-600 bg-white" : "border-transparent bg-surface-alt/40 hover:bg-white",
                c.chave !== "TODOS" && "border-l border-l-surface-border")}>
              <span className="block text-xs text-ink-muted">{c.rotulo}</span>
              <span className={cn("block text-xl font-semibold tabular-nums", c.cor)}>{c.n}</span>
            </button>
          ))}
        </div>

        <div className="flex justify-end border-b border-surface-border pb-3">
          <MenuAcoes rotulo="Ordenar" largura="w-64" dadosGatilho={{ "data-ordenar": "menu" }}
            classeGatilho="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink hover:bg-surface-alt"
            gatilho={<><ArrowDownUp className="w-4 h-4" />Ordenar</>}>
            {(fechar) => (Object.keys(ROTULO_ORDEM) as OrdemPendentes[]).map((o) => (
              <ItemMenu key={o} id={`ordem-${o}`} icone={o === ordem ? Check : Vazio} onClick={() => { fechar(); setOrdem(o); }} className={o === ordem ? "font-semibold text-primary-700" : undefined}>{ROTULO_ORDEM[o]}</ItemMenu>
            ))}
          </MenuAcoes>
        </div>

        {visiveis.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-muted" data-sem-pendentes>
            {pares.length ? "Nenhum lançamento do banco com esses filtros." : "Nenhum lançamento do banco pendente neste mês."}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1.25fr)] gap-4 text-sm font-semibold text-ink">
              <span>Lançamentos do banco</span><span /><span>Lançamentos do Frivo</span>
            </div>
            {visiveis.map((p) => (
              <ParConciliacao key={p.linha.id} conta={conta} par={p} hoje={hoje} outras={outras}
                categorias={categorias.itens} fornecedores={fornecedores.itens} centros={centros.itens} aoMudar={() => router.refresh()} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ParConciliacao({ conta, par, hoje, outras, categorias, fornecedores, centros, aoMudar }: {
  conta: { id: string; nome: string; ativo: boolean };
  par: ParTela;
  hoje: string;
  outras: ContaOpcao[];
  categorias: ItemCadastro[];
  fornecedores: ItemCadastro[];
  centros: ItemCadastro[];
  aoMudar: () => void;
}) {
  const { linha, par: achado } = par;
  const entrada = tipoDaLinha(linha) === "ENTRADA";
  const [aba, setAba] = useState<"novo" | "transferencia">("novo");
  const [descricao, setDescricao] = useState(descricaoSugerida(linha.descricao));
  const [categoriaId, setCategoriaId] = useState("");
  const [contraparteId, setContraparteId] = useState("");
  const [centroCustoId, setCentroCustoId] = useState("");
  const [outraContaId, setOutraContaId] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<"" | "conciliar" | "arquivar">("");

  const pronto = achado ? true
    : aba === "novo" ? !!descricao.trim() && !!categoriaId && (!entrada || !!contraparteId)
    : !!outraContaId;

  async function conciliar() {
    if (ocupado || !conta.ativo) return;
    if (!achado) {
      const c: Record<string, string> = {};
      if (aba === "novo") {
        if (!descricao.trim()) c.descricao = "Informe a descrição.";
        if (!categoriaId) c.categoriaId = "Escolha a categoria.";
        if (entrada && !contraparteId) c.clienteId = "Escolha o cliente.";
      } else if (!outraContaId) c.outraContaId = "Escolha a outra conta da transferência.";
      setErros(c);
      if (Object.keys(c).length) return;
    }
    setOcupado("conciliar");
    const base = `/api/financeiro/conciliacao/${encodeURIComponent(linha.id)}`;
    const r = achado ? await enviar(`${base}/conciliar`, { chave: achado.chave })
      : aba === "novo" ? await enviar(`${base}/novo-lancamento`, { descricao, categoriaId, contraparteId: contraparteId || null, centroCustoId: centroCustoId || null })
      : await enviar(`${base}/transferencia`, { outraContaId, descricao });
    setOcupado("");
    if (!r.ok) { setErros(r.campos ?? {}); toast(r.erro ?? "Não foi possível conciliar.", "erro"); return; }
    toast("Lançamento conciliado.");
    aoMudar();
  }

  async function arquivar() {
    if (ocupado) return;
    setOcupado("arquivar");
    const r = await enviar("/api/financeiro/conciliacao/itens", { acao: "arquivar", ids: [linha.id] });
    setOcupado("");
    if (!r.ok) { toast(r.erro ?? "Não foi possível arquivar.", "erro"); return; }
    toast("Lançamento do banco arquivado.");
    aoMudar();
  }

  const situ = achado ? situacaoDoCandidato(achado, hoje) : null;
  const avisoBaixa = achado ? avisoAoConciliar(linha, achado) : null;
  const campo = "w-full h-10 px-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500";
  const erro = (k: string) => erros[k] && <span className="block mt-1 text-xs text-atrasado">{erros[k]}</span>;

  return (
    <div className="grid gap-3 lg:gap-4 lg:grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1.25fr)] lg:items-stretch" data-par={linha.id}>
      {/* Linha do banco */}
      <div className="rounded-card border border-surface-border bg-white flex flex-col" data-linha-banco>
        <div className="p-4 space-y-1.5 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm"><b className="tabular-nums">{br(linha.dia)}</b> <span className="text-ink-muted">{diaSemana(linha.dia)}</span></span>
            <b className={cn("text-lg tabular-nums", entrada ? "text-ok-texto" : "text-atrasado")} data-valor-banco>{valorTexto(linha.valor)}</b>
          </div>
          <p className="text-sm text-ink break-words">{linha.descricao}</p>
          {linha.documento && <p className="text-xs text-ink-muted">Documento {linha.documento}</p>}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-surface-border px-4 py-2.5">
          <span className="rounded bg-surface-alt px-2 py-0.5 text-xs text-ink-muted">Arquivo OFX</span>
          <Button variant="outline" size="sm" onClick={arquivar} loading={ocupado === "arquivar"} disabled={!!ocupado} data-arquivar>Arquivar</Button>
        </div>
      </div>

      {/* Conciliar, no meio (no celular, embaixo do par) */}
      <div className="order-last lg:order-none flex items-center justify-center">
        <Button onClick={conciliar} loading={ocupado === "conciliar"} disabled={!!ocupado || !pronto || !conta.ativo} className="w-full lg:w-auto" data-conciliar>Conciliar</Button>
      </div>

      {/* Lançamento do Frivo */}
      <div className="rounded-card border border-surface-border bg-white flex flex-col" data-lado-frivo={achado ? "encontrado" : aba}>
        {achado ? (
          <div className="p-4 space-y-3">
            <span className="inline-flex rounded-lg bg-primary-600 px-3 py-1 text-xs font-semibold text-white">Lançamento encontrado</span>
            <div className="rounded-lg border border-primary-300 bg-primary-50/60 p-3 space-y-1" data-encontrado={achado.chave}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-ink-muted tabular-nums">{br(achado.dia)}</span>
                {situ && <StatusPill tom={situ.tom === "ok" ? "ok" : situ.tom === "atrasado" ? "atrasado" : situ.tom === "aberto" ? "atencao" : "previsto"} tamanho="sm">{situ.texto}</StatusPill>}
              </div>
              <p className="text-sm font-medium text-ink">
                {achado.href ? <Link href={achado.href} className="hover:underline">{achado.descricao}</Link> : achado.descricao}
              </p>
              <p className="text-xs text-ink-muted">{[achado.nome, achado.origem === "TRANSFERENCIA" ? null : conta.nome].filter(Boolean).join(" · ")}</p>
              <p className="text-sm font-semibold tabular-nums">{valorTexto(achado.valor)}</p>
              {avisoBaixa && <p className="text-xs text-ink-muted" data-aviso-baixa>{avisoBaixa}</p>}
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="inline-flex rounded-lg border border-surface-border p-0.5" role="tablist" aria-label="Lançamento do Frivo">
              {([["novo", "Novo lançamento"], ["transferencia", "Nova transferência"]] as const).map(([k, r]) => (
                <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => { setAba(k); setErros({}); }} data-aba-frivo={k}
                  className={cn("rounded-md px-3 py-1 text-xs font-semibold", aba === k ? "bg-primary-600 text-white" : "text-ink hover:bg-surface-alt")}>{r}</button>
              ))}
            </div>
            {aba === "novo" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="block text-sm font-medium text-ink mb-1">Descrição <span className="text-atrasado">*</span></span>
                  <input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={300} className={campo} data-campo-conc="descricao" />
                  {erro("descricao")}
                </label>
                <div>
                  <span className="block text-sm font-medium text-ink mb-1">Categoria <span className="text-atrasado">*</span></span>
                  <SeletorCategoria tipo={entrada ? "RECEITA" : "DESPESA"} valor={categoriaId} onChange={setCategoriaId} itens={categorias} placeholder="Selecione…" nome="categoriaId" />
                  {erro("categoriaId")}
                </div>
                <div>
                  <span className="block text-sm font-medium text-ink mb-1">{entrada ? <>Cliente <span className="text-atrasado">*</span></> : "Fornecedor"}</span>
                  {entrada
                    ? <ClienteCombobox value={contraparteId} onChange={(v) => setContraparteId(v)} error={!!erros.clienteId} />
                    : <SeletorCadastro entidade="fornecedores" valor={contraparteId} itens={fornecedores} vazio="Opcional" onChange={(v) => setContraparteId(v)} nome="fornecedorId" />}
                  {erro(entrada ? "clienteId" : "fornecedorId")}
                </div>
                <div>
                  <span className="block text-sm font-medium text-ink mb-1">Centro de custo</span>
                  <SeletorCadastro entidade="centros-custo" valor={centroCustoId} itens={centros} vazio="Opcional" onChange={(v) => setCentroCustoId(v)} nome="centroCustoId" />
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="block text-sm font-medium text-ink mb-1">{entrada ? "Conta de origem" : "Conta de destino"} <span className="text-atrasado">*</span></span>
                  <select value={outraContaId} onChange={(e) => setOutraContaId(e.target.value)} className={campo} data-campo-conc="outraContaId">
                    <option value="">Selecione…</option>
                    {outras.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                  {erro("outraContaId")}
                  {!outras.length && <span className="block mt-1 text-xs text-ink-muted">Cadastre outra conta financeira para transferir.</span>}
                </label>
                <label className="block">
                  <span className="block text-sm font-medium text-ink mb-1">Descrição</span>
                  <input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={300} className={campo} />
                </label>
                <p className="sm:col-span-2 text-xs text-ink-muted">
                  {entrada ? `Entrou em ${conta.nome}` : `Saiu de ${conta.nome}`} em {br(linha.dia)}, {formatarMoeda(Math.abs(linha.valor))}. Na outra conta, o lançamento do banco dela acha esta transferência.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
