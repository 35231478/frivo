"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Pencil } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Kpi } from "@/components/ui/kpi";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { ITEM_POR_CHAVE } from "@/lib/custos/itens";
import type { LinhaCusto } from "@/lib/custos/calculo";
import type { LinhaCustos, PainelCustos, PrecoTela } from "@/lib/custos/servidor";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brl = (v: number) => BRL.format(v);
const usd = (v: number) => `US$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 4 : 2 })}`;
const pct = (v: number) => `${Math.round(v * 1000) / 10}`.replace(".", ",") + "%";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const textoNumero = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

/** O número de uso de um item, com a unidade */
function quantidadeDoItem(l: LinhaCusto): string {
  const def = ITEM_POR_CHAVE.get(l.item as never);
  if (l.quantidade === null) return "—";
  if (l.item === "banco") return l.quantidade > 0 ? `1/${Math.round(1 / l.quantidade)} do plano` : "—";
  if (l.item === "armazenamento") return `${l.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} GB`;
  return `${l.quantidade.toLocaleString("pt-BR")} ${def?.unidade ?? ""}`.trim();
}

/** O custo de um item: valor, ou por que não entra na soma */
function CustoDoItem({ l }: { l: LinhaCusto }) {
  if (l.fora === "empresa") return <span className="text-ink-muted">Conta da empresa</span>;
  if (l.fora === "gratis") return <span className="text-ink-muted">Sem custo</span>;
  if (l.falta === "medida") return <span className="text-ink-muted">Sem medida</span>;
  if (l.falta === "preco") return <span className="text-atencao-texto" data-a-definir>Preço a definir</span>;
  if (l.falta === "cotacao") return <span className="tabular-nums">{usd(l.dolares ?? 0)} <span className="text-atencao-texto">sem cotação</span></span>;
  return (
    <span className="tabular-nums">
      {brl(l.reais ?? 0)}
      {l.dolares ? <span className="text-xs text-ink-muted"> ({usd(l.dolares)})</span> : null}
    </span>
  );
}

function CustoTotal({ l }: { l: LinhaCustos }) {
  const semCotacao = l.itens.some((i) => i.falta === "cotacao");
  return (
    <span className="tabular-nums">
      {l.custo.parcial && <span className="text-xs text-ink-muted">pelo menos </span>}
      <span className="whitespace-nowrap">{brl(l.custo.totalReais)}</span>
      {semCotacao && <span className="block text-xs text-ink-muted">+ {usd(l.itens.reduce((s, i) => s + (i.falta === "cotacao" ? i.dolares ?? 0 : 0), 0))} sem cotação</span>}
    </span>
  );
}

/** Janela de um preço: valor (vazio = A definir), moeda e a fonte */
function JanelaPreco({ preco, aoFechar, aoSalvar }: { preco: PrecoTela; aoFechar: () => void; aoSalvar: () => void }) {
  const [valor, setValor] = useState(textoNumero(preco.valor));
  const [moeda, setMoeda] = useState(preco.moeda);
  const [fonte, setFonte] = useState(preco.fonte ?? "");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  async function salvar() {
    setEnviando(true);
    try {
      const r = await fetch(`/api/admin/assinaturas/custos/precos/${preco.chave}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ valor, moeda, fonte }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(j.erros ?? {}); if (!j.erros) toast(j.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Preço salvo.");
      aoSalvar();
    } finally { setEnviando(false); }
  }
  return (
    <Modal aberto onFechar={aoFechar} titulo={preco.nome} tamanho="sm">
      <div className="space-y-4" data-janela-preco={preco.chave}>
        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
          <FormField label={`Valor ${preco.unidade}`} error={erros.valor} hint="Em branco, a definir.">
            <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} data-preco-valor />
          </FormField>
          <FormField label="Moeda" error={erros.moeda}>
            <Select value={moeda} onChange={(e) => setMoeda(e.target.value as PrecoTela["moeda"])} data-preco-moeda>
              <option value="BRL">Real</option>
              <option value="USD">Dólar</option>
            </Select>
          </FormField>
        </div>
        <FormField label="Fonte do preço" error={erros.fonte} hint="Conta do fornecedor, contrato ou tabela pública, com a data.">
          <Input value={fonte} maxLength={300} onChange={(e) => setFonte(e.target.value)} data-preco-fonte />
        </FormField>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={enviando} onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn-primary" disabled={enviando} onClick={salvar} data-salvar-preco>Salvar</button>
        </div>
      </div>
    </Modal>
  );
}

/** Janela da configuração: cotação do dólar e o aviso em % da mensalidade */
function JanelaConfig({ painel, aoFechar, aoSalvar }: { painel: PainelCustos; aoFechar: () => void; aoSalvar: () => void }) {
  const [cotacao, setCotacao] = useState(textoNumero(painel.config.cotacaoDolar));
  const [limite, setLimite] = useState(painel.config.limiteParte === null ? "" : textoNumero(Math.round(painel.config.limiteParte * 10_000) / 100));
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  async function salvar() {
    setEnviando(true);
    try {
      const r = await fetch("/api/admin/assinaturas/custos/config", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cotacaoDolar: cotacao, limitePct: limite }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(j.erros ?? {}); if (!j.erros) toast(j.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Configuração salva.");
      aoSalvar();
    } finally { setEnviando(false); }
  }
  return (
    <Modal aberto onFechar={aoFechar} titulo="Cotação e aviso" tamanho="sm">
      <div className="space-y-4" data-janela-config>
        <FormField label="Cotação do dólar (R$)" error={erros.cotacaoDolar} hint="Converte a IA e os preços em dólar. Em branco, a definir.">
          <Input inputMode="decimal" value={cotacao} onChange={(e) => setCotacao(e.target.value)} data-cotacao />
        </FormField>
        <FormField label="Avisar acima de (% da mensalidade)" error={erros.limitePct} hint="No teste, vale o valor do plano. Em branco, sem aviso.">
          <Input inputMode="decimal" value={limite} onChange={(e) => setLimite(e.target.value)} data-limite-pct />
        </FormField>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={enviando} onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn-primary" disabled={enviando} onClick={salvar} data-salvar-config>Salvar</button>
        </div>
      </div>
    </Modal>
  );
}

/** Janela do limite de gasto da IA de uma empresa */
function JanelaLimiteIa({ linha, aoFechar, aoSalvar }: { linha: LinhaCustos; aoFechar: () => void; aoSalvar: () => void }) {
  const [valor, setValor] = useState(linha.limiteIa?.proprio ? textoNumero(linha.limiteIa.limiteUsd) : "");
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);
  async function salvar() {
    setEnviando(true);
    try {
      const r = await fetch(`/api/admin/assinaturas/custos/limite-ia/${linha.empresaId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ valor }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erros?.valor); if (!j.erros) toast(j.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Limite salvo.");
      aoSalvar();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }
  return (
    <Modal aberto onFechar={aoFechar} titulo="Limite da Frivo IA" tamanho="sm">
      <div className="space-y-4" data-janela-limite-ia>
        <p className="text-sm text-ink-muted">{linha.nome}</p>
        <FormField label="Limite por mês (US$)" error={erro} hint="Em branco, o padrão do sistema. Com 0, a IA da empresa fica parada.">
          <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} data-limite-ia-valor />
        </FormField>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={enviando} onClick={aoFechar}>Cancelar</button>
          <button type="button" className="btn-primary" disabled={enviando} onClick={salvar} data-salvar-limite-ia>Salvar</button>
        </div>
      </div>
    </Modal>
  );
}

/** Quanto custa cada empresa: custo, receita e margem no mês, preços e aviso (aba Custos do painel do dono) */
export function CustosDono({ inicial }: { inicial?: PainelCustos }) {
  const [painel, setPainel] = useState<PainelCustos | null>(inicial ?? null);
  const [mes, setMes] = useState(inicial?.mes ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const linhaAberta = useRef<HTMLLIElement | null>(null);
  // Abrir uma empresa fecha a de cima e a lista sobe: no celular, o cabeçalho da aberta saía da tela.
  // Ele volta para logo abaixo da barra do topo (scroll-margin da linha), só quando estaria fora de vista.
  useEffect(() => {
    const el = linhaAberta.current;
    if (!aberta || !el) return;
    const margem = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    const topo = el.getBoundingClientRect().top;
    if (topo < margem || topo > window.innerHeight - 120) el.scrollIntoView?.({ block: "start" });
  }, [aberta]);
  const [editando, setEditando] = useState<PrecoTela | null>(null);
  const [configAberta, setConfigAberta] = useState(false);
  const [limitando, setLimitando] = useState<LinhaCustos | null>(null);

  const carregar = useCallback(async (m: string) => {
    setErro(null);
    const r = await fetch(`/api/admin/assinaturas/custos${m ? `?mes=${m}` : ""}`).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !j) { setErro(j?.erro ?? "Não foi possível carregar os custos. Tente de novo."); return; }
    setPainel(j);
    setMes(j.mes);
  }, []);

  useEffect(() => { if (!inicial) void carregar(""); }, [inicial, carregar]);

  if (erro) return <ErroAoCarregar oque="os custos" motivo={erro} onTentar={() => void carregar(mes)} />;
  if (!painel) return <p className="text-sm text-ink-muted" aria-busy="true">Carregando os custos.</p>;
  const { totais, config } = painel;

  return (
    <section className="space-y-4" data-custos-dono>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-40">
          <FormField label="Mês">
            <Select value={mes} onChange={(e) => { setMes(e.target.value); void carregar(e.target.value); }} data-mes-custos>
              {painel.meses.map((m) => <option key={m} value={m}>{rotuloMes(m)}</option>)}
            </Select>
          </FormField>
        </div>
        <div className="flex items-center gap-2 text-sm text-ink-muted" data-config-custos>
          <span>Dólar: <span className="text-ink tabular-nums">{config.cotacaoDolar === null ? "a definir" : brl(config.cotacaoDolar)}</span></span>
          <span aria-hidden>·</span>
          <span>Aviso: <span className="text-ink tabular-nums">{config.limiteParte === null ? "a definir" : `acima de ${pct(config.limiteParte)}`}</span></span>
          <button type="button" className="btn-secondary !px-2 !py-1" onClick={() => setConfigAberta(true)} aria-label="Editar cotação e aviso" data-editar-config>
            <Pencil className="w-4 h-4" />
          </button>
        </div>
      </div>

      {painel.faltaSql && (
        <p className="text-sm rounded-card border border-atencao/30 bg-atencao-claro text-atencao-texto px-3 py-2" role="status" data-falta-sql>
          Falta aplicar o SQL dos custos: preços não salvam e parte do uso não é medida.
        </p>
      )}

      <dl className="grid gap-3 grid-cols-2 lg:grid-cols-4" data-resumo-custos>
        <Kpi rotulo="Custo no mês">
          <span data-custo-total>{totais.parcial ? <span className="block text-xs font-normal text-ink-muted">pelo menos</span> : null}{brl(totais.custo)}</span>
        </Kpi>
        <Kpi rotulo="Receita por mês">{brl(totais.receita)}</Kpi>
        <Kpi rotulo="Margem">
          <span data-margem-total data-parcial={totais.parcial ? "sim" : "nao"}>{totais.parcial && <span className="block text-xs font-normal text-ink-muted">no máximo</span>}<span className={totais.margem < 0 ? "text-atrasado-texto" : undefined}>{brl(totais.margem)}</span></span>
        </Kpi>
        <Kpi rotulo="Acima do aviso"><span data-total-avisos>{totais.avisos}</span></Kpi>
      </dl>

      <div className="bg-white border border-surface-border rounded-card shadow-card" data-empresas-custos>
        <div className="hidden md:grid grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_2.75rem] gap-4 px-4 py-2 border-b border-surface-border text-xs uppercase tracking-wide text-ink-muted font-medium">
          <span>Empresa</span><span>Custo</span><span>Receita</span><span>Margem</span>
          <span className="flex items-center gap-1">Da mensalidade <Dica rotulo="Da mensalidade" texto="Parte da mensalidade que o custo usa. No teste, a base é o valor do plano; isenta não tem base." /></span>
          <span className="sr-only">Detalhes</span>
        </div>
        <ul className="divide-y divide-surface-border">
          {painel.linhas.map((l) => {
            const aberto = aberta === l.empresaId;
            return (
              <li key={l.empresaId} ref={aberto ? linhaAberta : undefined} className="scroll-mt-20 md:scroll-mt-4" data-linha-custo={l.empresaId} data-aviso={l.margem.aviso ? "sim" : "nao"}>
                <button type="button" onClick={() => setAberta(aberto ? null : l.empresaId)} aria-expanded={aberto}
                  className="w-full text-left grid grid-cols-2 md:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_2.75rem] gap-x-4 gap-y-1.5 px-4 py-3 text-sm items-start hover:bg-surface-alt">
                  <div className="col-span-2 md:col-span-1 min-w-0 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-ink truncate">{l.nome}</div>
                      <div className="text-xs text-ink-muted">{l.rotulo}{l.planoNome ? ` · ${l.planoNome}` : ""}{!l.ativa && " · inativa"}</div>
                    </div>
                    <span className="flex shrink-0 flex-wrap justify-end gap-1">
                      {l.limiteIa && l.limiteIa.fase !== "livre" && (
                        <StatusPill tom={l.limiteIa.fase === "acabou" ? "atrasado" : "atencao"} tamanho="sm" data-pill-limite-ia={l.limiteIa.fase}>
                          {l.limiteIa.fase === "acabou" ? "IA no limite" : `IA em ${l.limiteIa.pct}%`}
                        </StatusPill>
                      )}
                      {l.margem.aviso && <StatusPill tom="atrasado" tamanho="sm" data-pill-aviso>Acima do aviso</StatusPill>}
                    </span>
                  </div>
                  <div><span className="md:hidden text-xs text-ink-muted">Custo: </span><CustoTotal l={l} /></div>
                  <div className="tabular-nums"><span className="md:hidden text-xs text-ink-muted">Receita: </span>{brl(l.receita)}</div>
                  <div className="tabular-nums" data-margem-linha data-parcial={l.margem.parcial ? "sim" : "nao"}><span className="md:hidden text-xs text-ink-muted">Margem: </span>{l.margem.parcial && <span className="text-xs text-ink-muted">no máximo </span>}<span className={`whitespace-nowrap${l.margem.margem < 0 ? " text-atrasado-texto" : ""}`}>{brl(l.margem.margem)}</span></div>
                  <div className="tabular-nums" data-parte-linha><span className="md:hidden text-xs text-ink-muted">Da mensalidade: </span>{l.margem.partePct === null ? "—" : <>{l.margem.parcial && <span className="text-xs text-ink-muted">pelo menos </span>}{pct(l.margem.partePct)}</>}</div>
                  <div className="hidden md:flex justify-end"><ChevronDown className={`w-4 h-4 text-ink-subtle transition-transform ${aberto ? "rotate-180" : ""}`} /></div>
                </button>
                {aberto && l.limiteIa && (
                  <div className="mx-4 my-2 flex items-center gap-2 text-sm" data-limite-ia-empresa={l.empresaId}>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 text-ink-muted">
                      <span className="inline-flex items-center gap-1 text-ink">Limite da Frivo IA
                        <Dica rotulo="Limite da Frivo IA" texto="Em 80%, a empresa recebe um aviso no sino. Em 100%, a IA para até o mês virar; as telas seguem." /></span>
                      <span className="tabular-nums">{usd(Math.round(l.limiteIa.usadoUsd * 100) / 100)} de {usd(l.limiteIa.limiteUsd)} · {l.limiteIa.pct}%{!l.limiteIa.proprio && " · padrão"}</span>
                    </span>
                    <button type="button" className="btn-secondary !px-2 !py-1" onClick={() => setLimitando(l)} aria-label={`Editar o limite da Frivo IA de ${l.nome}`} data-editar-limite-ia>
                      <Pencil className="w-4 h-4" />
                    </button>
                  </div>
                )}
                {aberto && (
                  <ul className="px-4 pb-3 grid gap-1.5 text-sm" data-itens-custo={l.empresaId}>
                    {l.itens.map((i) => {
                      const def = ITEM_POR_CHAVE.get(i.item as never);
                      return (
                        <li key={i.item} className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.2fr)] gap-x-3 gap-y-0.5 border-t border-surface-border pt-1.5" data-item-custo={i.item}>
                          <span className="col-span-2 md:col-span-1 text-ink flex items-center gap-1 min-w-0">
                            <span className="truncate">{def?.nome ?? i.item}</span>
                            {def?.motivo && <Dica rotulo={def.nome} texto={def.motivo} />}
                          </span>
                          <span className="text-ink-muted tabular-nums">{quantidadeDoItem(i)}</span>
                          <span className="text-right"><CustoDoItem l={i} /></span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="bg-white border border-surface-border rounded-card shadow-card" data-precos-custos>
        <div className="flex items-center gap-1 px-4 py-3 border-b border-surface-border">
          <h3 className="text-sm font-medium text-ink">Preços</h3>
          <Dica rotulo="Preços" texto="Sem fonte, o preço fica a definir e o item usado não entra como zero: o custo aparece como pelo menos e a margem, como no máximo." />
          {totais.precosADefinir > 0 && <span className="ml-auto text-xs text-atencao-texto" data-precos-a-definir>{totais.precosADefinir} a definir</span>}
        </div>
        <ul className="divide-y divide-surface-border">
          {painel.precos.map((p) => (
            <li key={p.chave} className="grid grid-cols-[minmax(0,1fr)_auto_2.75rem] md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.6fr)_2.75rem] gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm items-center" data-preco={p.chave}>
              <div className="min-w-0">
                <div className="text-ink truncate">{p.nome}</div>
                <div className="text-xs text-ink-muted">{p.unidade}</div>
              </div>
              <div className="tabular-nums text-right md:text-left">
                {p.valor === null
                  ? <span className="text-atencao-texto">A definir</span>
                  : p.moeda === "USD" ? usd(p.valor) : brl(p.valor)}
              </div>
              <div className="col-span-3 row-start-2 md:col-span-1 md:row-start-auto text-xs text-ink-muted min-w-0 truncate" title={p.fonte ?? undefined}>
                {p.fonte ?? "Sem fonte"}
              </div>
              <div className="col-start-3 row-start-1 md:col-start-auto md:row-start-auto flex justify-end">
                <button type="button" className="btn-secondary !px-2 !py-1" onClick={() => setEditando(p)} aria-label={`Editar ${p.nome}`} data-editar-preco={p.chave}>
                  <Pencil className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {editando && <JanelaPreco preco={editando} aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); void carregar(mes); }} />}
      {limitando && <JanelaLimiteIa linha={limitando} aoFechar={() => setLimitando(null)} aoSalvar={() => { setLimitando(null); void carregar(mes); }} />}
      {configAberta && <JanelaConfig painel={painel} aoFechar={() => setConfigAberta(false)} aoSalvar={() => { setConfigAberta(false); void carregar(mes); }} />}
    </section>
  );
}
