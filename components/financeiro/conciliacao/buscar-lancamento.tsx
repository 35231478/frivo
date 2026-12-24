"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Plus, Search, SlidersHorizontal } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { PainelDetalhe } from "@/components/financeiro/detalhe/painel-detalhe";
import { NovoLancamentoNoPainel } from "@/components/financeiro/conciliacao/lancamento-no-painel";
import { RevisarValores } from "@/components/financeiro/conciliacao/revisar-valores";
import type { CamposDaConta } from "@/components/financeiro/lancamento/form-lancamento";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { SEM_PERMISSAO_DESPESA_CONCILIACAO, SEM_PERMISSAO_RECEITA_CONCILIACAO } from "@/lib/financeiro/conciliacao-permissao";
import {
  DIAS_BUSCA, ehAberto, MSG_BOLETO_AO_CONCILIAR, situacaoDoCandidato, somarDias, temBoletoEmitido, type CandidatoFrivo, type LinhaBanco,
} from "@/lib/financeiro/conciliacao";
import { avisoForaDoPeriodo, avisoOutraConta, deOutraConta, MSG_TRAZER, ordenarBusca, proximaOrdem, rotulosSituacaoBusca, type ColunaBusca, type OrdemBusca, type SituacaoBusca } from "@/lib/financeiro/conciliacao-buscar";
import { aceitaTarifa, contaDaRevisao, formasDaDiferenca, revisaoInicial, revisaoMexida, REVISAO_VAZIA, type CamposRevisao } from "@/lib/financeiro/conciliacao-revisar";
import { SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const br = (dia: string | null | undefined) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : "—");
const semMoeda = (v: number) => formatarMoeda(v).replace("R$", "").trim();
/** A conta tem boleto valendo no banco (o aviso completo, com Conferir e Cancelar, fica no par da conciliação) */
const SeloBoleto = () => (
  <span className="ml-2 inline-flex items-center rounded bg-atencao-claro px-1.5 py-0.5 text-[11px] font-medium text-atencao-texto align-middle" title={MSG_BOLETO_AO_CONCILIAR.explicacao} data-selo-boleto>Boleto emitido</span>
);
const tomDaSituacao = (t: ReturnType<typeof situacaoDoCandidato>["tom"]) => (t === "ok" ? "ok" : t === "atrasado" ? "atrasado" : t === "aberto" ? "atencao" : "previsto");
const TODOS_PODERES = { entrada: true, saida: true };

/**
 * Pesquisar lançamento (docs/fluxo-extrato/proposta.md, Parte 7), a tela cheia do Conta Azul: "Escolha os lançamentos
 * para conciliar com o valor do banco". Em cima, a linha do banco; o período (vem com 3 dias antes e depois da data do
 * banco, com setas e Todo o período), a conta (todas), Mais filtros e a pesquisa; a lista do mesmo sentido, com
 * Vencimento e Pago/Recebido separados, ordem por coluna e a caixa que marca todos. No rodapé preso, Valor do
 * lançamento bancário, Valor selecionado e Diferença. Conciliar acende com a diferença zerada; Revisar valores abre os
 * escolhidos com juros, multa, desconto, tarifa e baixa parcial. O que está em outra conta vem para esta ao conciliar.
 */
export function BuscarLancamento({ linha, conta, contas = [], hoje, escolher = null, revisar, podeLancar = TODOS_PODERES, onFechar, onConciliado }: {
  linha: LinhaBanco | null;
  conta: { id: string; nome: string };
  /** As contas da empresa (o filtro Conta) */
  contas?: { id: string; nome: string }[];
  hoje: string;
  /** Já vem com este lançamento escolhido (o que a pessoa acabou de criar) */
  escolher?: string | null;
  /** Abre já no Revisar valores com esta conta, a diferença em juros (a sugestão do débito com juros) */
  revisar?: CandidatoFrivo;
  podeLancar?: { entrada: boolean; saida: boolean };
  onFechar: () => void;
  onConciliado: () => void;
}) {
  const [params, setParams] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [contaId, setContaId] = useState("");
  const [situacao, setSituacao] = useState<SituacaoBusca>("");
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [ordem, setOrdem] = useState<OrdemBusca | null>(null);
  const [lista, setLista] = useState<CandidatoFrivo[] | null>(null);
  const [total, setTotal] = useState(0);
  // As contas em aberto com o mesmo valor que o período não mostra (a atrasada paga agora)
  const [fora, setFora] = useState<CandidatoFrivo[]>([]);
  const [erro, setErro] = useState("");
  // Os escolhidos ficam guardados inteiros: mudar o filtro não tira o que já foi marcado
  const [sel, setSel] = useState<Map<string, CandidatoFrivo>>(new Map());
  const [revisoes, setRevisoes] = useState<Record<string, CamposRevisao>>({});
  const [revisando, setRevisando] = useState(false);
  const [novo, setNovo] = useState<CamposDaConta | null>(null);
  // A conta criada aqui (ou no Completar informações): entra marcada assim que a lista chega
  const [aMarcar, setAMarcar] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const daLinha = useCallback((l: LinhaBanco) => ({ de: somarDias(l.dia, -DIAS_BUSCA), ate: somarDias(l.dia, DIAS_BUSCA) }), []);
  useEffect(() => {
    if (!linha) return;
    setParams(daLinha(linha)); setQ(""); setContaId(""); setSituacao(""); setMaisFiltros(false); setOrdem(null); setLista(null); setFora([]); setErro("");
    setSel(new Map()); setRevisoes({}); setRevisando(false); setNovo(null); setAMarcar(escolher);
    if (revisar) { setSel(new Map([[revisar.chave, revisar]])); setRevisoes(revisaoInicial(linha, [revisar])); setRevisando(true); }
  }, [linha, escolher, revisar, daLinha]);

  const periodo = useMemo(() => lerPeriodo(params, new Date(), { permitirTodos: true }), [params]);
  const dias = periodo.dias;
  const de = dias ? dias.de ?? "1900-01-01" : "", ate = dias ? dias.ate ?? "2999-12-31" : "";
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    if (!linha || !Object.keys(params).length) return;
    let vivo = true;
    const t = setTimeout(async () => {
      setErro("");
      try {
        const u = new URLSearchParams({ de, ate, q, conta: contaId, situacao });
        const r = await fetch(`/api/financeiro/conciliacao/${encodeURIComponent(linha.id)}/buscar?${u}`, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) { setErro(d.erro ?? "Não foi possível buscar. Tente de novo."); return; }
        setLista(d.candidatos); setTotal(d.total ?? d.candidatos.length); setFora(d.fora ?? []);
      } catch { if (vivo) setErro("Sem conexão. Tente de novo."); }
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [linha, params, de, ate, q, contaId, situacao, versao]);
  useEffect(() => {
    const c = aMarcar && lista?.find((x) => x.chave === aMarcar);
    if (!c) return;
    setSel((s) => new Map(s).set(c.chave, c)); setAMarcar(null);
  }, [lista, aMarcar]);

  const escolhidos = useMemo(() => [...sel.values()], [sel]);
  const vistos = useMemo(() => ordenarBusca(lista ?? [], ordem), [lista, ordem]);
  if (!linha) return null;

  /** Mostra as de fora do período: abre o período do vencimento mais distante até a data do banco */
  const verFora = () => {
    const datas = fora.map((c) => c.vencimento ?? c.dia).concat(linha.dia).sort();
    setParams({ de: datas[0], ate: datas[datas.length - 1] });
  };
  const entrada = linha.valor > 0;
  const lanca = entrada ? podeLancar.entrada : podeLancar.saida;
  const outra = (c: CandidatoFrivo) => deOutraConta(c, conta.id);
  /** Por que este não se escolhe (null = pode): em aberto ou de outra conta, sem o poder de lançar */
  const motivo = (c: CandidatoFrivo) => (lanca ? null
    : ehAberto(c) ? (entrada ? SEM_PERMISSAO_RECEITA_CONCILIACAO : SEM_PERMISSAO_DESPESA_CONCILIACAO)
    : outra(c) ? (entrada ? MSG_TRAZER.semReceber : MSG_TRAZER.semPagar) : null);
  const contasSel = contaDaRevisao(linha, escolhidos, revisoes);
  const deOutras = escolhidos.filter(outra).length;
  // Sem conta em aberto, dá para revisar quando a tarifa do banco fecha a diferença do que já foi recebido
  const formas = lanca ? formasDaDiferenca(linha, escolhidos) : [];
  const daParaRevisar = escolhidos.some(ehAberto) || formas.length > 0;
  const marcaveis = vistos.filter((c) => !motivo(c));
  const todosMarcados = marcaveis.length > 0 && marcaveis.every((c) => sel.has(c.chave));
  const alternar = (c: CandidatoFrivo) => {
    if (motivo(c)) return;
    setRevisoes({});
    setSel((s) => { const n = new Map(s); if (n.has(c.chave)) n.delete(c.chave); else n.set(c.chave, c); return n; });
  };
  const alternarTodos = () => {
    setRevisoes({});
    setSel((s) => { const n = new Map(s); for (const c of marcaveis) { if (todosMarcados) n.delete(c.chave); else n.set(c.chave, c); } return n; });
  };
  const comFiltro = !!q || !!contaId || !!situacao || params.de !== daLinha(linha).de || params.ate !== daLinha(linha).ate;
  const limpar = () => { setQ(""); setContaId(""); setSituacao(""); setParams(daLinha(linha)); };
  const navegar = (m: Record<string, string | null>) => setParams((p) => {
    const n = { ...p };
    for (const [k, v] of Object.entries(m)) { if (v == null) delete n[k]; else n[k] = v; }
    // O mês atual não vai para o endereço nas listas; aqui, vazio quer dizer "ainda não abriu"
    return Object.keys(n).length ? n : { mes: hoje.slice(0, 7) };
  });

  async function conciliar() {
    if (!linha || !contasSel.fecha || enviando) return;
    setEnviando(true);
    try {
      const mexidas = escolhidos.filter((c) => (ehAberto(c) || aceitaTarifa(c)) && revisaoMexida(revisoes[c.chave])).map((c) => ({ chave: c.chave, ...revisoes[c.chave] }));
      const r = await fetch(`/api/financeiro/conciliacao/${encodeURIComponent(linha.id)}/conciliar`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chaves: escolhidos.map((c) => c.chave), ...(mexidas.length && { revisoes: mexidas }), ...(deOutras && { trazerDeOutraConta: true }) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível conciliar. Tente de novo.", "erro"); return; }
      // Alguma conta escolhida ainda tem boleto valendo no banco: o lembrete vai junto
      const boleto = escolhidos.some(temBoletoEmitido);
      toast(boleto ? `Lançamento conciliado. ${MSG_BOLETO_AO_CONCILIAR.depois}` : "Lançamento conciliado.", boleto ? "info" : "sucesso");
      onConciliado();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }

  const abrirNovo = () => setNovo({
    contraparteId: "", competencia: linha.dia, vencimento: linha.dia, descricao: "", valor: contasSel.diferenca > 0 ? contasSel.diferenca : contasSel.banco,
    categoriaId: null, centroCustoId: null, codigoReferencia: null, forma: null, contaBancariaId: conta.id, observacao: null,
  });
  // A conta nova entra na lista já marcada: sem os filtros que a esconderiam
  const criada = (id: string) => { setNovo(null); limpar(); setAMarcar(`${entrada ? "cr" : "cp"}:${id}`); setVersao((v) => v + 1); };

  const campo = "h-9 px-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500";
  const baixado = entrada ? "Recebido" : "Pago";
  const colunas: { id: ColunaBusca; rotulo: string }[] = [
    { id: "vencimento", rotulo: "Vencimento" }, { id: "baixadoEm", rotulo: baixado }, { id: "descricao", rotulo: "Descrição" }, { id: "conta", rotulo: "Conta" },
  ];
  const vazio = lista === null
    ? !erro && <p className="px-3 py-6 text-center text-sm text-ink-muted">Carregando…</p>
    : <SemResultado compacto periodo frase="Nenhum lançamento do Frivo com estes filtros." onLimpar={limpar} />;
  const nomeDaConta = (c: CandidatoFrivo) => (c.origem === "TRANSFERENCIA" ? conta.nome : c.contaNome ?? (c.contaBancariaId === conta.id ? conta.nome : "(Em branco)"));
  const seloOutra = (c: CandidatoFrivo) => outra(c) && !!c.contaBancariaId && <span className="ml-1.5 rounded bg-atencao-claro px-1.5 py-0.5 text-[11px] font-medium text-atencao-texto" data-outra-conta>Outra conta</span>;
  const titulo = (id: ColunaBusca, rotulo: string, classe?: string) => {
    const ativa = ordem?.coluna === id;
    const Seta = !ativa ? ChevronsUpDown : ordem.desc ? ArrowDown : ArrowUp;
    return (
      <th key={id} className={cn("px-3 py-2", classe)} aria-sort={!ativa ? "none" : ordem.desc ? "descending" : "ascending"}>
        <button type="button" onClick={() => setOrdem((o) => proximaOrdem(o, id))} className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink" data-ordenar-por={id}>{rotulo}<Seta className="w-3.5 h-3.5" aria-hidden /></button>
      </th>
    );
  };

  return (
    <PainelDetalhe aberto onFechar={revisando ? () => setRevisando(false) : onFechar} titulo={revisando ? "Revisar valores" : "Pesquisar lançamento"} dados={{ "data-janela-buscar": revisando ? "revisar" : "lista" }}
      rodape={<>
        <dl className="grid w-full grid-cols-3 gap-3 text-sm sm:flex sm:w-auto sm:gap-8" data-buscar-totais>
          <div><dt className="text-xs text-ink-muted">Valor do banco</dt><dd className="font-semibold tabular-nums">{formatarMoeda(contasSel.banco)}</dd></div>
          <div><dt className="text-xs text-ink-muted">Selecionado ({escolhidos.length})</dt><dd className="font-semibold tabular-nums" data-selecionado>{formatarMoeda(contasSel.selecionado)}</dd></div>
          <div><dt className="text-xs text-ink-muted">Diferença</dt><dd className={cn("font-semibold tabular-nums", contasSel.diferenca === 0 ? "text-ok-texto" : "text-atrasado")} data-diferenca>{formatarMoeda(contasSel.diferenca)}</dd></div>
        </dl>
        <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
          <Button variant="secondary" onClick={revisando ? () => setRevisando(false) : onFechar} data-buscar-voltar>{revisando ? "Voltar" : "Cancelar"}</Button>
          {!revisando && <Button variant="outline" disabled={!daParaRevisar} title={daParaRevisar ? undefined : "Escolha uma conta em aberto."} data-abrir-revisar
            onClick={() => { setRevisoes((r) => (Object.keys(r).length ? r : revisaoInicial(linha, escolhidos))); setRevisando(true); }}>Revisar valores</Button>}
          <Button onClick={conciliar} loading={enviando} disabled={!contasSel.fecha} data-buscar-conciliar>Conciliar</Button>
        </div>
      </>}>
      <section className="rounded-card border border-surface-border bg-white px-4 py-3 text-sm flex flex-wrap items-baseline gap-x-4 gap-y-1" data-buscar-linha>
        <span className="text-ink-muted">{entrada ? "Recebimento" : "Pagamento"} no banco</span>
        <b className={cn("tabular-nums", entrada ? "text-ok-texto" : "text-atrasado")}>{formatarMoeda(Math.abs(linha.valor))}</b>
        <span className="tabular-nums">{br(linha.dia)}</span>
        <span className="text-ink break-words">{linha.descricao}</span>
      </section>
      {deOutras > 0 && <p className="rounded-lg border border-atencao/40 bg-atencao-claro px-4 py-2 text-sm text-atencao-texto" data-aviso-outra-conta>{avisoOutraConta(deOutras, conta.nome)}</p>}

      {revisando ? (
        <RevisarValores entrada={entrada} formas={formas} falta={contaDaRevisao(linha, escolhidos, {}).diferenca} onForma={setRevisoes} escolhidos={escolhidos} revisoes={revisoes} dinheiro={contasSel.dinheiro} erros={contasSel.erros}
          onMudar={(chave, m) => setRevisoes((r) => ({ ...r, [chave]: { ...REVISAO_VAZIA, ...r[chave], ...m } }))} />
      ) : (
        <section className="rounded-card border border-surface-border bg-white">
          <div className="flex flex-wrap items-end gap-3 p-4">
            <BarraPeriodo periodo={periodoTela(periodo)} navegar={navegar} permitirTodos className="w-full sm:w-auto" />
            <label className="block w-full sm:w-52">
              <span className="block text-xs font-medium text-ink-muted mb-1">Conta</span>
              <select value={contaId} onChange={(e) => setContaId(e.target.value)} className={cn(campo, "w-full")} data-buscar-conta>
                <option value="">Todas as contas</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
            <label className="block w-full sm:w-72">
              <span className="block text-xs font-medium text-ink-muted mb-1">Pesquisar</span>
              <span className="relative block">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" aria-hidden />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Descrição, nome ou número" className={cn(campo, "w-full pl-9")} data-buscar-q />
              </span>
            </label>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setMaisFiltros((v) => !v)} aria-expanded={maisFiltros || !!situacao} data-mais-filtros><SlidersHorizontal className="w-4 h-4" />Mais filtros</Button>
            {comFiltro && <button type="button" onClick={limpar} className="h-9 text-sm text-primary-600 hover:underline" data-limpar-filtros>Limpar filtros</button>}
            <Button size="sm" className="h-9 sm:ml-auto" onClick={abrirNovo} disabled={!lanca} title={lanca ? undefined : entrada ? SEM_PERMISSAO_RECEITA_CONCILIACAO : SEM_PERMISSAO_DESPESA_CONCILIACAO} data-buscar-novo><Plus className="w-4 h-4" />{entrada ? "Nova receita" : "Nova despesa"}</Button>
          </div>
          {(maisFiltros || situacao) && (
            <div className="flex flex-wrap gap-2 border-t border-surface-linha px-4 py-3" role="group" aria-label="Tipo de movimentação" data-buscar-situacao>
              {rotulosSituacaoBusca(entrada).map((o) => (
                <button key={o.v} type="button" aria-pressed={situacao === o.v} onClick={() => setSituacao(o.v)} data-situacao={o.v || "TODOS"}
                  className={cn("rounded-full border px-3 py-1 text-sm", situacao === o.v ? "border-primary-600 bg-primary-50 font-semibold text-primary-700" : "border-surface-border text-ink hover:bg-surface-alt")}>{o.l}</button>
              ))}
            </div>
          )}
          {erro && <ErroAoCarregar compacto oque="os lançamentos" motivo={erro} onTentar={() => setVersao((n) => n + 1)} />}
          {fora.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-atencao/40 bg-atencao-claro px-4 py-2 text-sm text-atencao-texto" role="status" data-fora-do-periodo={fora.length}>
              <span>{avisoForaDoPeriodo(fora.length, !!q.trim())}</span>
              <button type="button" onClick={verFora} className="font-semibold underline underline-offset-2 max-sm:min-h-11" data-ver-fora>Mostrar na lista</button>
            </div>
          )}

          {/* Celular: um cartão por lançamento, com a caixa, as datas, a situação e o valor à vista */}
          <ul className="sm:hidden border-t border-surface-border divide-y divide-surface-border" data-lista-buscar-celular>
            {!vistos.length ? <li>{vazio}</li>
              : vistos.map((c) => {
                const s = situacaoDoCandidato(c, hoje);
                const marcado = sel.has(c.chave), nao = motivo(c);
                return (
                  <li key={c.chave} className={cn("flex gap-3 px-3 py-2.5", marcado && "bg-primary-50/60", nao && "opacity-60")} data-candidato={c.chave}>
                    <input type="checkbox" checked={marcado} disabled={!!nao} onChange={() => alternar(c)} aria-label={`Escolher ${c.descricao}`} className="mt-1" />
                    <button type="button" onClick={() => alternar(c)} disabled={!!nao} title={nao ?? undefined} className="min-w-0 flex-1 text-left text-sm">
                      <span className="flex items-center justify-between gap-2">
                        <span className="tabular-nums text-ink-muted">{c.baixadoEm ? `${baixado} ${br(c.baixadoEm)}` : `Vence ${br(c.vencimento ?? c.dia)}`}</span>
                        <StatusPill tom={tomDaSituacao(s.tom)} tamanho="sm">{s.texto}</StatusPill>
                      </span>
                      <span className="block text-ink">{c.descricao}{temBoletoEmitido(c) && <SeloBoleto />}</span>
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 text-xs text-ink-muted">{[c.nome, nomeDaConta(c)].filter(Boolean).join(" · ")}{seloOutra(c)}</span>
                        <span className="font-semibold tabular-nums">{semMoeda(c.valor)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
          <div className="hidden sm:block border-t border-surface-border overflow-x-auto">
            <table className="w-full text-sm" data-lista-buscar>
              <thead className="bg-surface-alt text-left text-xs uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="w-10 px-3 py-2"><input type="checkbox" checked={todosMarcados} disabled={!marcaveis.length} onChange={alternarTodos} aria-label="Marcar todos" data-buscar-todos /></th>
                  {colunas.map((c) => titulo(c.id, c.rotulo))}
                  <th className="px-3 py-2">Situação</th>
                  {titulo("valor", "Valor (R$)", "text-right")}
                </tr>
              </thead>
              <tbody>
                {!vistos.length ? (
                  <tr><td colSpan={7} data-buscar-vazio>{vazio}</td></tr>
                ) : vistos.map((c) => {
                  const s = situacaoDoCandidato(c, hoje);
                  const marcado = sel.has(c.chave), nao = motivo(c);
                  return (
                    <tr key={c.chave} className={cn("border-t border-surface-border", nao ? "opacity-60" : "cursor-pointer", marcado ? "bg-primary-50/60" : !nao && "hover:bg-surface-alt/50")} title={nao ?? undefined} onClick={() => alternar(c)} data-candidato={c.chave}>
                      <td className="px-3 py-2"><input type="checkbox" checked={marcado} disabled={!!nao} onChange={() => alternar(c)} onClick={(e) => e.stopPropagation()} aria-label={`Escolher ${c.descricao}`} /></td>
                      <td className="px-3 py-2 tabular-nums">{br(c.vencimento)}</td>
                      <td className="px-3 py-2 tabular-nums">{br(c.baixadoEm)}</td>
                      <td className="px-3 py-2"><span className="block text-ink">{c.descricao}{temBoletoEmitido(c) && <SeloBoleto />}</span><span className="block text-xs text-ink-muted">{[c.nome, c.numero].filter(Boolean).join(" · ")}</span></td>
                      <td className="px-3 py-2 text-ink-muted">{nomeDaConta(c)}{seloOutra(c)}</td>
                      <td className="px-3 py-2"><StatusPill tom={tomDaSituacao(s.tom)} tamanho="sm">{s.texto}</StatusPill></td>
                      <td className="px-3 py-2 text-right tabular-nums">{semMoeda(c.valor)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {lista && total > lista.length && <p className="border-t border-surface-border px-4 py-2 text-xs text-ink-muted" data-buscar-teto>Mostrando {lista.length} de {total}. Filtre para ver os outros.</p>}
        </section>
      )}
      <NovoLancamentoNoPainel entrada={entrada} campos={novo} onVoltar={() => setNovo(null)} onCriada={criada} />
    </PainelDetalhe>
  );
}
