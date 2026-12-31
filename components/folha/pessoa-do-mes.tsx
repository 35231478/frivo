"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { StatusPill } from "@/components/ui/status-pill";
import { LancamentosDoMes } from "@/components/folha/lancamentos-do-mes";
import { AvisosDaLinha } from "@/components/folha/previa-folha";
import { SeloSituacao } from "@/components/folha/selo-situacao";
import { rotuloCompetencia } from "@/lib/folha/calculo";
import { jaNoContracheque } from "@/lib/folha/contracheque/rubricas";
import { bonusDaFoto, PAGO_EM, ROTULO_PAGO_EM, type PagoEm } from "@/lib/folha/financeiro";
import type { PessoaDoMes } from "@/lib/folha/mes";
import { faltaDescontar } from "@/lib/folha/vales";
import type { ValeDaPessoa } from "@/lib/folha/vales-server";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";

const BOTAO = "alvo-44 text-xs font-medium text-primary-600 hover:underline disabled:opacity-50";

function Linha({ rotulo, valor, menos, forte, riscada, children }: { rotulo: React.ReactNode; valor: number; menos?: boolean; forte?: boolean; riscada?: boolean; children?: React.ReactNode }) {
  return (
    <li className={cn("flex items-center justify-between gap-3 py-1.5 text-sm", forte && "font-semibold")}>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-ink"><span className={cn(riscada && "text-ink-muted line-through")}>{rotulo}</span>{children}</span>
      <span className={cn("tabular-nums whitespace-nowrap", riscada ? "text-ink-muted line-through" : "text-ink")}>{menos && valor > 0 && "− "}{formatarMoeda(valor)}</span>
    </li>
  );
}

const JA_NO_CONTRACHEQUE = <span className="text-xs text-ink-muted">Já no contracheque</span>;
const VALE_O_CONTRACHEQUE = <span className="text-xs text-ink-muted">Conta o contracheque</span>;

/** O mês de uma pessoa: de onde vem o valor a pagar, o que muda só neste mês, os lançamentos e os vales */
export function PessoaNoMes({ pessoa: p, competencia, aberto, podeVale, aoVale, aoMudar, aoFechar }: {
  pessoa: PessoaDoMes; competencia: string; /** O mês aceita mudança */ aberto: boolean; podeVale: boolean;
  aoVale: () => void; aoMudar: () => void; aoFechar: () => void;
}) {
  const [vales, setVales] = useState<ValeDaPessoa[] | null>(null);
  const [erroVales, setErroVales] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const lerVales = useCallback(() => {
    setErroVales(false);
    fetch(`/api/folha/vales?colaboradorId=${encodeURIComponent(p.id)}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? setVales((await r.json()).vales) : setErroVales(true))).catch(() => setErroVales(true));
  }, [p.id]);
  // O vale novo muda o desconto do mês: a lista é lida de novo com ele
  useEffect(lerVales, [lerVales, p.vales]);

  async function ajustar(corpo: Record<string, unknown>) {
    setEnviando(true);
    try {
      const r = await fetch("/api/folha/ajustes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ colaboradorId: p.id, competencia, ...corpo }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro");
      aoMudar();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEnviando(false); }
  }

  // O foco começa no título, e não no "Pago em": uma seta do teclado ali já gravaria outra forma
  const titulo = useCallback((h: HTMLHeadingElement | null) => h?.focus({ preventScroll: true }), []);

  const f = p.foto, c = f.contracheque;
  const fixos = aberto ? p.itensFixos : (f.fixos ?? []).map((x, i) => ({ id: String(i), nome: x.nome, valor: x.valor, fora: false }));
  return (
    <Drawer aberto onFechar={aoFechar} titulo={p.nome}>
      <div className="space-y-6" data-pessoa-do-mes={p.id}>
        <section>
          <div className="mb-1 flex items-center justify-between gap-3">
            <h3 ref={titulo} tabIndex={-1} className="text-sm font-semibold text-ink outline-none first-letter:uppercase">{rotuloCompetencia(competencia, true)}</h3>
            <span className="flex items-center gap-4">
              {c && <a href={`/api/folha/contracheques/${c.id}`} target="_blank" rel="noreferrer" className={BOTAO} data-ver-contracheque>Ver contracheque</a>}
              <Link prefetch={false} href={`/financeiro/custo-pessoal/colaborador/${p.id}`} className={BOTAO} data-abrir-ficha>Dados da folha</Link>
            </span>
          </div>
          <ul className="divide-y divide-surface-border border-y border-surface-border" data-composicao>
            {c ? c.rubricas.map((r, i) => (
              <Linha key={i} rotulo={r.descricao} valor={r.vencimento || r.desconto} menos={!r.vencimento}>{r.referencia && <span className="text-xs text-ink-muted">{r.referencia}</span>}</Linha>
            )) : <><Linha rotulo="Salário" valor={f.base} />{f.adicional > 0 && <Linha rotulo="Adicional" valor={f.adicional} />}</>}
            {c && <Linha rotulo="Líquido do contracheque" valor={c.liquido} forte />}
            {fixos.map((i) => ({ ...i, ja: !!c && jaNoContracheque(i.nome, c.rubricas) })).map((i) => (
              <Linha key={i.id} rotulo={i.nome} valor={i.valor} riscada={i.fora || i.ja}>
                {i.ja && JA_NO_CONTRACHEQUE}
                {aberto && !i.ja && <button type="button" className={BOTAO} disabled={enviando} data-item-fixo={i.id} onClick={() => ajustar({ tipo: "ITEM_FORA", referencia: i.id, fora: !i.fora })}>{i.fora ? "Voltar" : "Tirar neste mês"}</button>}
              </Linha>
            ))}
            {f.horasExtras > 0 && <Linha rotulo={c ? "Horas extras lançadas" : "Horas extras"} valor={f.horasExtras} riscada={!!c}>{c && VALE_O_CONTRACHEQUE}</Linha>}
            {f.bonus > 0 && <Linha rotulo="Bônus" valor={f.bonus} riscada={!bonusDaFoto(f)}>{!bonusDaFoto(f) && JA_NO_CONTRACHEQUE}</Linha>}
            {f.descontos > 0 && <Linha rotulo={c ? "Descontos lançados" : "Descontos"} valor={f.descontos} menos riscada={!!c}>{c && VALE_O_CONTRACHEQUE}</Linha>}
            {p.vales > 0 && !p.linha?.contracheque?.adiantamento && <Linha rotulo="Adiantamentos" valor={p.vales} menos />}
            <Linha rotulo="A pagar" valor={p.aPagar} forte><SeloSituacao situacao={p.situacao} />
              {p.linha?.lancada && <Link prefetch={false} href={`/financeiro/contas-pagar/${p.linha.lancada.id}`} className={BOTAO}>{p.linha.lancada.numero}</Link>}
            </Linha>
          </ul>
          {p.linha && <AvisosDaLinha l={p.linha} />}
        </section>

        {p.beneficios.length > 0 && (
          <section data-beneficios-do-mes>
            <h3 className="mb-1 text-sm font-semibold text-ink">Benefícios</h3>
            <ul className="divide-y divide-surface-border border-y border-surface-border">
              {p.beneficios.map((b) => (
                <li key={b.item} className="flex items-center gap-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 text-ink">{b.rotulo}</span>
                  {aberto ? (
                    <Select value={b.pagoEm} disabled={enviando} aria-label={`${b.rotulo}: pago em, neste mês`} className="w-28 sm:w-44" data-pago-em={b.item}
                      onChange={(e) => ajustar({ tipo: "PAGO_EM", referencia: b.item, pagoEm: e.target.value as PagoEm })}>
                      {PAGO_EM.map((x) => <option key={x} value={x}>{ROTULO_PAGO_EM[x]}</option>)}
                    </Select>
                  ) : <span className="text-ink-muted">{ROTULO_PAGO_EM[b.pagoEm]}</span>}
                  <span className="w-24 text-right tabular-nums text-ink">{formatarMoeda(b.valor)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <LancamentosDoMes colaboradorId={p.id} nome={p.nome} valorHoraExtra={p.valorHoraExtra} competencia={competencia} aoMudar={aoMudar} />

        <section data-vales-da-pessoa>
          <div className="mb-1 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink">Adiantamentos</h3>
            {podeVale && <button type="button" onClick={aoVale} className={cn(BOTAO, "inline-flex items-center gap-1")} data-novo-vale-da-pessoa><Plus className="h-3.5 w-3.5" aria-hidden /> Novo adiantamento</button>}
          </div>
          {erroVales ? <ErroAoCarregar compacto oque="os adiantamentos" onTentar={lerVales} />
            : vales && !vales.length ? <p className="text-sm text-ink-muted" data-sem-vales>Nenhum adiantamento.</p>
            : (
              <ul className="divide-y divide-surface-border border-y border-surface-border">
                {vales?.map((v) => {
                  const falta = faltaDescontar(v);
                  return (
                    <li key={v.id} className="flex items-center justify-between gap-3 py-1.5 text-sm" data-vale={v.id}>
                      <span className="min-w-0 text-ink">
                        {formatarData(`${v.data}T12:00:00Z`)} · <Link prefetch={false} href={`/financeiro/contas-pagar/${v.conta.id}`} className="text-primary-600 hover:underline">{v.conta.numero}</Link>{" "}
                        <StatusPill tom={v.conta.status === "PAGO_TOTAL" ? "ok" : "previsto"} tamanho="sm">{v.conta.status === "PAGO_TOTAL" ? "Pago" : "Em aberto"}</StatusPill>
                        <span className="block text-xs text-ink-muted">{falta > 0 ? `Falta descontar ${formatarMoeda(falta)}` : "Descontado"}</span>
                      </span>
                      <span className="tabular-nums text-ink">{formatarMoeda(v.valor)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
      </div>
    </Drawer>
  );
}
