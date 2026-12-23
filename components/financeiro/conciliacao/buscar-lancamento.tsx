"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { InputData } from "@/components/ui/input-data";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import {
  contaDaBusca, DIAS_BUSCA, MSG_BOLETO_AO_CONCILIAR, MSG_REVISAR, temBoletoEmitido, revisaoDaBusca, situacaoDoCandidato, somarDias, textoDoAjuste,
  type AjusteConciliacao, type CandidatoFrivo, type LinhaBanco,
} from "@/lib/financeiro/conciliacao";
import { SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const br = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
/** A conta tem boleto valendo no banco (o aviso completo, com Conferir e Cancelar, fica no par da conciliação) */
const SeloBoleto = () => (
  <span className="ml-2 inline-flex items-center rounded bg-atencao-claro px-1.5 py-0.5 text-[11px] font-medium text-atencao-texto align-middle" title={MSG_BOLETO_AO_CONCILIAR.explicacao} data-selo-boleto>Boleto emitido</span>
);
const tomDaSituacao = (t: ReturnType<typeof situacaoDoCandidato>["tom"]) => (t === "ok" ? "ok" : t === "atrasado" ? "atrasado" : t === "aberto" ? "atencao" : "previsto");

/**
 * Buscar lançamento (docs/fluxo-extrato/proposta.md, Parte 7), a janela do Conta Azul: "Escolha os lançamentos para
 * conciliar com o valor do banco". Em cima, a linha do banco; o período (vem com 3 dias antes e depois da data do
 * banco) e a pesquisa; a lista do mesmo sentido (desta conta e as em aberto sem conta, "(Em branco)"); embaixo, Valor
 * do lançamento bancário, Valor selecionado e Diferença. Conciliar acende com a diferença zerada; pode juntar
 * mais de um (um depósito que paga duas contas). Com diferença e uma conta em aberto entre os escolhidos, Revisar
 * valores fecha a diferença nela: juros e multa, desconto, tarifa do banco ou baixa parcial (o resto fica em aberto e
 * outra linha do banco quita depois).
 */
export function BuscarLancamento({ linha, conta, hoje, onFechar, onConciliado }: {
  linha: LinhaBanco | null;
  conta: { id: string; nome: string };
  hoje: string;
  onFechar: () => void;
  onConciliado: () => void;
}) {
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<CandidatoFrivo[] | null>(null);
  const [erro, setErro] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [ajuste, setAjuste] = useState<AjusteConciliacao | null>(null);

  useEffect(() => {
    if (!linha) return;
    setDe(somarDias(linha.dia, -DIAS_BUSCA)); setAte(somarDias(linha.dia, DIAS_BUSCA)); setQ(""); setSel([]); setLista(null); setErro(""); setAjuste(null);
  }, [linha]);

  const carregar = useCallback(async () => {
    if (!linha || !de || !ate) return;
    if (de > ate) { setErro("A data inicial vem antes da final."); return; }
    setErro("");
    try {
      const u = new URLSearchParams({ de, ate, q });
      const r = await fetch(`/api/financeiro/conciliacao/${encodeURIComponent(linha.id)}/buscar?${u}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível buscar. Tente de novo."); return; }
      setLista(d.candidatos);
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [linha, de, ate, q]);
  useEffect(() => {
    const t = setTimeout(() => void carregar(), 250);
    return () => clearTimeout(t);
  }, [carregar]);

  const escolhidos = useMemo(() => (lista ?? []).filter((c) => sel.includes(c.chave)), [lista, sel]);
  const contas = linha ? contaDaBusca(linha, escolhidos) : null;
  const alternar = (chave: string) => { setAjuste(null); setSel((s) => (s.includes(chave) ? s.filter((x) => x !== chave) : [...s, chave])); };
  // Revisar valores: só com diferença e exatamente uma conta em aberto escolhida
  const revisao = linha && contas && !contas.fecha ? revisaoDaBusca(linha, escolhidos) : null;
  const ajusteValido = !!revisao && !!ajuste && revisao.ajustes.includes(ajuste);
  const podeConciliar = !!contas?.fecha || ajusteValido;

  async function conciliar() {
    if (!linha || !podeConciliar || enviando) return;
    setEnviando(true);
    try {
      const r = await fetch(`/api/financeiro/conciliacao/${encodeURIComponent(linha.id)}/conciliar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chaves: sel, ...(!contas?.fecha && ajusteValido && { ajuste }) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível conciliar. Tente de novo.", "erro"); return; }
      // Alguma conta escolhida ainda tem boleto valendo no banco: o lembrete vai junto
      const boleto = escolhidos.some(temBoletoEmitido);
      toast(boleto ? `Lançamento conciliado. ${MSG_BOLETO_AO_CONCILIAR.depois}` : "Lançamento conciliado.", boleto ? "info" : "sucesso");
      onConciliado();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }

  if (!linha) return null;
  const entrada = linha.valor > 0;
  const campo = "h-10 px-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500";
  return (
    <Modal aberto={!!linha} onFechar={onFechar} titulo="Pesquisar lançamento" tamanho="xl">
      <div className="space-y-4" data-janela-buscar>
        <p className="text-sm text-ink">Escolha os lançamentos para conciliar com o valor do banco.</p>
        <div className="rounded-lg border border-surface-border bg-surface-alt/40 px-3 py-2 text-sm flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="text-ink-muted">{entrada ? "Recebimento" : "Pagamento"}</span>
          <b className={cn("tabular-nums", entrada ? "text-ok-texto" : "text-atrasado")}>{formatarMoeda(Math.abs(linha.valor))}</b>
          <span className="tabular-nums">{br(linha.dia)}</span>
          <span className="text-ink break-words">{linha.descricao}</span>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="block text-sm font-medium text-ink mb-1">Período do vencimento</span>
            <div className="flex items-center gap-2">
              <span data-buscar-de><InputData value={de} onChange={setDe} aria-label="De" /></span>
              <span className="text-sm text-ink-muted">até</span>
              <span data-buscar-ate><InputData value={ate} onChange={setAte} aria-label="Até" /></span>
            </div>
          </div>
          <label className="block flex-1 min-w-[12rem]">
            <span className="block text-sm font-medium text-ink mb-1">Pesquisar</span>
            <span className="relative block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Descrição, cliente, fornecedor ou número" className={cn(campo, "w-full pl-9")} data-buscar-q />
            </span>
          </label>
        </div>
        {erro && <ErroAoCarregar compacto oque="os lançamentos" motivo={erro} onTentar={() => void carregar()} />}

        {/* Celular: um cartão por lançamento, com a caixa, a data, a situação e o valor à vista */}
        <ul className="sm:hidden rounded-card border border-surface-border divide-y divide-surface-border max-h-[22rem] overflow-y-auto" data-lista-buscar-celular>
          {lista === null ? !erro && <li className="px-3 py-6 text-center text-sm text-ink-muted">Carregando…</li>
            : lista.length === 0 ? <li><SemResultado compacto periodo frase="Nenhum lançamento do Frivo neste período." /></li>
            : lista.map((c) => {
              const s = situacaoDoCandidato(c, hoje);
              const marcado = sel.includes(c.chave);
              return (
                <li key={c.chave} className={cn("flex gap-3 px-3 py-2.5", marcado && "bg-primary-50/60")} data-candidato={c.chave}>
                  <input type="checkbox" checked={marcado} onChange={() => alternar(c.chave)} aria-label={`Escolher ${c.descricao}`} className="mt-1" />
                  <button type="button" onClick={() => alternar(c.chave)} className="min-w-0 flex-1 text-left text-sm">
                    <span className="flex items-center justify-between gap-2">
                      <span className="tabular-nums text-ink-muted">{br(c.dia)}</span>
                      <StatusPill tom={tomDaSituacao(s.tom)} tamanho="sm">{s.texto}</StatusPill>
                    </span>
                    <span className="block text-ink">{c.descricao}{temBoletoEmitido(c) && <SeloBoleto />}</span>
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs text-ink-muted">{[c.nome, c.contaBancariaId ? conta.nome : "(Em branco)"].filter(Boolean).join(" · ")}</span>
                      <span className="font-semibold tabular-nums">{formatarMoeda(c.valor).replace("R$", "").trim()}</span>
                    </span>
                  </button>
                </li>
              );
            })}
        </ul>
        <div className="hidden sm:block rounded-card border border-surface-border overflow-x-auto max-h-[22rem] overflow-y-auto">
          <table className="w-full text-sm" data-lista-buscar>
            <thead className="bg-surface-alt text-left text-xs uppercase tracking-wide text-ink-muted sticky top-0">
              <tr>
                <th className="w-10 px-3 py-2"><span className="sr-only">Selecionar</span></th>
                <th className="px-3 py-2">{entrada ? "Recebido / vencimento" : "Pago / vencimento"}</th>
                <th className="px-3 py-2">Descrição</th>
                <th className="px-3 py-2">Conta</th>
                <th className="px-3 py-2">Situação</th>
                <th className="px-3 py-2 text-right">Valor (R$)</th>
              </tr>
            </thead>
            <tbody>
              {lista === null ? (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-muted">Carregando…</td></tr>
              ) : lista.length === 0 ? (
                <tr><td colSpan={6} data-buscar-vazio><SemResultado compacto periodo frase="Nenhum lançamento do Frivo neste período." /></td></tr>
              ) : lista.map((c) => {
                const s = situacaoDoCandidato(c, hoje);
                const marcado = sel.includes(c.chave);
                return (
                  <tr key={c.chave} className={cn("border-t border-surface-border cursor-pointer", marcado ? "bg-primary-50/60" : "hover:bg-surface-alt/50")} onClick={() => alternar(c.chave)} data-candidato={c.chave}>
                    <td className="px-3 py-2"><input type="checkbox" checked={marcado} onChange={() => alternar(c.chave)} onClick={(e) => e.stopPropagation()} aria-label={`Escolher ${c.descricao}`} /></td>
                    <td className="px-3 py-2 tabular-nums">{br(c.dia)}</td>
                    <td className="px-3 py-2"><span className="block text-ink">{c.descricao}{temBoletoEmitido(c) && <SeloBoleto />}</span><span className="block text-xs text-ink-muted">{[c.nome, c.numero].filter(Boolean).join(" · ")}</span></td>
                    <td className="px-3 py-2 text-ink-muted">{c.contaBancariaId ? conta.nome : "(Em branco)"}</td>
                    <td className="px-3 py-2"><StatusPill tom={tomDaSituacao(s.tom)} tamanho="sm">{s.texto}</StatusPill></td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatarMoeda(c.valor).replace("R$", "").trim()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {contas && (
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 rounded-lg border border-surface-border px-3 py-2 text-sm" data-buscar-totais>
            <div><dt className="text-xs text-ink-muted">Valor do lançamento bancário</dt><dd className="font-semibold tabular-nums">{formatarMoeda(contas.banco)}</dd></div>
            <div><dt className="text-xs text-ink-muted">Valor selecionado ({escolhidos.length})</dt><dd className="font-semibold tabular-nums">{formatarMoeda(contas.selecionado)}</dd></div>
            <div><dt className="text-xs text-ink-muted">Diferença</dt><dd className={cn("font-semibold tabular-nums", contas.diferenca === 0 ? "text-ok-texto" : "text-atrasado")} data-diferenca>{formatarMoeda(contas.diferenca)}</dd></div>
          </dl>
        )}
        {revisao && (
          <fieldset className="rounded-lg border border-surface-border px-3 py-2 space-y-2" data-revisar-valores>
            <legend className="px-1 text-sm font-medium text-ink">Revisar valores</legend>
            {revisao.ajustes.map((a) => {
              const t = textoDoAjuste(a, entrada, formatarMoeda(Math.abs(revisao.banco - revisao.falta) / 100), formatarMoeda((revisao.falta - revisao.banco) / 100));
              return (
                <label key={a} className="flex items-start gap-2 text-sm cursor-pointer" data-ajuste={a}>
                  <input type="radio" name="ajuste-conciliacao" className="mt-1" checked={ajuste === a} onChange={() => setAjuste(a)} />
                  <span className="min-w-0"><span className="font-medium text-ink">{t.titulo}</span><span className="block text-xs text-ink-muted">{t.texto}</span></span>
                </label>
              );
            })}
          </fieldset>
        )}
        {contas && !contas.fecha && !revisao && escolhidos.length > 0 && <p className="text-xs text-ink-muted" data-dica-revisar>{MSG_REVISAR.dica}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onFechar}>Cancelar</Button>
          <Button onClick={conciliar} loading={enviando} disabled={!podeConciliar} data-buscar-conciliar>Conciliar</Button>
        </div>
      </div>
    </Modal>
  );
}
