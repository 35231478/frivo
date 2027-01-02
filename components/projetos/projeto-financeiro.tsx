"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ListPlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { cn, CLASSE_STATUS_CONTA_RECEBER, formatarMoeda, LABELS_STATUS_CONTA_RECEBER } from "@/lib/utils";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { lerNumero, reais, textoNumero } from "@/lib/projetos/planilha";
import {
  avisoDoPlano, aReceberPelasMedicoes, documentosDaCobranca, gerarParcelas, LABEL_DOCUMENTO, LABEL_FATURAMENTO, LABEL_PLANO, LABEL_TIPO_LINHA, PLANOS,
  TIPOS_DO_PLANO, type Divisao, type Faturamento, type Plano, type TipoLinha,
} from "@/lib/projetos/recebimento";
import type { PlanoTela } from "@/lib/projetos/recebimento-server";
import type { ProjetoTela } from "@/lib/projetos/servidor";
import { chaveHojeBR } from "@/lib/fuso";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface LinhaEd { chave: string; id: string | null; tipo: TipoLinha; vencimento: string; valor: string; contas: PlanoTela["linhas"][number]["contas"]; travada: string | null }
let seq = 0;
const chave = () => `l${++seq}`;
const textoValor = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hoje = () => chaveHojeBR();
/** A forma de recebimento da O-1 (texto) sugere o plano na primeira vez */
const SUGESTAO_ANTIGA: Record<string, Plano> = { MEDICAO: "MEDICAO", PARCELAS: "ENTRADA_PARCELAS", ENTRADA_ENTREGA: "ENTRADA_PARCELAS", A_VISTA: "ENTREGA" };

/**
 * A aba Financeiro da obra (O-4, PR A): o valor fechado, o PLANO DE RECEBIMENTO (Por medição, Entrada + parcelas, Tudo na
 * entrega, Misto) com as linhas que viram contas a receber previstas ligadas à obra, e a FORMA DE FATURAMENTO (tudo como
 * serviço, ou materiais e equipamentos separados). Editar pede Projetos › Medições.
 */
export function ProjetoFinanceiro({ projeto, podeEditar: podeEditarObra }: { projeto: ProjetoTela; podeEditar: boolean }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  // o plano vira contas a receber: com o módulo Financeiro desligado ele fica só para leitura
  const temFinanceiro = useModulos().tem("financeiro");
  const podeEditar = podeEditarObra && pode("projetos", "medicoes") && temFinanceiro;
  const base = `/api/projetos/${projeto.id}/plano-recebimento`;
  const [dados, setDados] = useState<PlanoTela | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [plano, setPlano] = useState<Plano | "">("");
  const [faturamento, setFaturamento] = useState<Faturamento>("SERVICO");
  const [divisaoTipo, setDivisaoTipo] = useState<Divisao>("PERCENTUAL");
  const [divisao, setDivisao] = useState("");
  const [obs, setObs] = useState("");
  const [linhas, setLinhas] = useState<LinhaEd[]>([]);
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const erros = useErrosDoFormulario();

  const aplicar = useCallback((d: PlanoTela) => {
    setDados(d);
    setPlano(d.plano ?? SUGESTAO_ANTIGA[d.formaRecebimentoAntiga ?? ""] ?? "");
    setFaturamento(d.faturamento); setDivisaoTipo(d.divisaoTipo ?? "PERCENTUAL"); setDivisao(d.divisaoMateriais === null ? "" : textoNumero(d.divisaoMateriais, 2));
    setObs(d.recebimentoObs ?? "");
    setLinhas(d.linhas.map((l) => ({ chave: chave(), id: l.id, tipo: l.tipo, vencimento: l.vencimento, valor: textoValor(l.valor), contas: l.contas, travada: l.travada })));
    setSujo(false);
  }, []);
  const carregar = useCallback(async () => {
    setFalhou(false);
    const r = await fetch(base, { cache: "no-store" }).catch(() => null);
    if (r?.ok) aplicar(await r.json()); else setFalhou(true);
  }, [base, aplicar]);
  useEffect(() => { void carregar(); }, [carregar]);

  const mexer = <T,>(f: (v: T) => void) => (v: T) => { f(v); setSujo(true); };
  const tipos = plano ? TIPOS_DO_PLANO[plano] : [];
  const total = useMemo(() => Math.round(linhas.reduce((s, l) => s + (lerNumero(l.valor) ?? 0), 0) * 100) / 100, [linhas]);
  // O-6: com aditivo aprovado, o que se planeja receber é o valor vigente (o mesmo do Resumo e do servidor)
  const comAditivo = !!dados?.aditivos;
  const vigente = dados?.aditivos?.vigente ?? projeto.valorFechado;
  const aviso = plano ? avisoDoPlano(plano, total, vigente, comAditivo ? "valor vigente (contrato + aditivos)" : undefined) : null;
  const pelasMedicoes = plano === "MISTO" ? aReceberPelasMedicoes(vigente, total) : plano === "MEDICAO" ? vigente : null;
  const forma = { faturamento, divisaoTipo: faturamento === "SEPARADO" ? divisaoTipo : null, divisaoMateriais: faturamento === "SEPARADO" ? lerNumero(divisao) : null };
  const previaDivisao = faturamento === "SEPARADO" && projeto.valorFechado !== null && forma.divisaoMateriais ? documentosDaCobranca(projeto.valorFechado, forma, projeto.valorFechado) : null;
  const temTravada = linhas.some((l) => l.travada);

  function escolherPlano(p: Plano | "") {
    setPlano(p); setSujo(true); erros.limpar("plano");
    if (!p) return;
    const aceitos = TIPOS_DO_PLANO[p];
    // As linhas que o plano novo não aceita saem (a travada fica e o servidor explica)
    setLinhas((ls) => {
      const ficam = ls.filter((l) => l.travada || aceitos.includes(l.tipo));
      if (p === "ENTREGA" && !ficam.length) return [{ chave: chave(), id: null, tipo: "ENTREGA", vencimento: projeto.dataFim ?? hoje(), valor: vigente !== null ? textoValor(vigente) : "", contas: [], travada: null }];
      return ficam;
    });
    // Sem linha nenhuma, a entrada que o orçamento já tem vem pronta (no plano com parcelas, o saldo também)
    const combinado = aceitos.includes("ENTRADA") ? (dados?.doOrcamento ?? []).slice(0, aceitos.includes("PARCELA") ? undefined : 1) : [];
    if (combinado.length) setLinhas((ls) => (ls.length ? ls : combinado.map((l, k) => ({ chave: chave(), id: null, tipo: k === 0 ? "ENTRADA" as const : "PARCELA" as const, vencimento: l.vencimento, valor: textoValor(l.valor), contas: [], travada: null }))));
  }
  const setLinha = (k: number, c: Partial<LinhaEd>) => { setLinhas((ls) => ls.map((l, j) => (j === k ? { ...l, ...c } : l))); setSujo(true); for (const x of Object.keys(c)) erros.limpar(`linhas.${k}.${x}`); };
  const novaLinha = () => { setLinhas((ls) => [...ls, { chave: chave(), id: null, tipo: tipos.includes("PARCELA") && ls.some((l) => l.tipo === "ENTRADA") ? "PARCELA" : tipos[0], vencimento: "", valor: "", contas: [], travada: null }]); setSujo(true); };

  async function salvar() {
    const e: Record<string, string> = {};
    if (!plano) e.plano = "Escolha o plano de recebimento.";
    linhas.forEach((l, k) => {
      if (!l.vencimento) e[`linhas.${k}.vencimento`] = "Informe o vencimento.";
      const v = lerNumero(l.valor);
      if (v === null || v <= 0) e[`linhas.${k}.valor`] = "Informe um valor maior que zero.";
    });
    if (faturamento === "SEPARADO") {
      const v = lerNumero(divisao);
      if (v === null || v <= 0) e.divisaoMateriais = "Informe a parte de materiais e equipamentos.";
      else if (divisaoTipo === "PERCENTUAL" && v >= 100) e.divisaoMateriais = "O percentual precisa ficar abaixo de 100%.";
    }
    if (!erros.validar(e)) return;
    const saem = dados?.linhas.filter((l) => !linhas.some((x) => x.id === l.id) && l.contas.length) ?? [];
    if (saem.length && !(await confirmar({ titulo: "Cancelar as contas das linhas que saíram?", mensagem: `${saem.length === 1 ? "A conta a receber da linha que saiu é cancelada" : `As contas a receber das ${saem.length} linhas que saíram são canceladas`} ao salvar.`, confirmarTexto: "Salvar", perigo: true }))) return;
    setSalvando(true);
    try {
      const res = await fetch(base, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plano, faturamento, divisaoTipo: forma.divisaoTipo, divisaoMateriais: faturamento === "SEPARADO" ? divisao : null, recebimentoObs: obs || null, linhas: linhas.map((l) => ({ id: l.id, tipo: l.tipo, vencimento: l.vencimento, valor: l.valor })) }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar o plano. Tente de novo."); return; }
      aplicar(d); toast("Plano de recebimento salvo."); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  const contas = (l: LinhaEd) => l.contas.length ? (
    <ul className="space-y-0.5" data-contas-linha>
      {l.contas.map((c) => (
        <li key={c.id} className="flex items-center gap-1.5 text-xs flex-wrap">
          <Link href={hrefContaReceber(c.id)} className="text-acento hover:underline tabular-nums">{c.numero}</Link>
          <span className={CLASSE_STATUS_CONTA_RECEBER[c.status] ?? ""} data-status-conta={c.status}>{LABELS_STATUS_CONTA_RECEBER[c.status] ?? c.status}</span>
          {c.documento && <span className="text-ink-muted">{LABEL_DOCUMENTO[c.documento]} {reais(c.valor)}</span>}
        </li>
      ))}
    </ul>
  ) : <span className="text-xs text-ink-muted">—</span>;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4" data-aba-financeiro>
      <section className="card p-4 space-y-1" data-bloco-valor>
        <h2 className="text-sm font-semibold text-ink">{comAditivo ? "Valor vigente" : "Valor fechado"}</h2>
        <p className="text-lg font-semibold text-ink tabular-nums" data-valor-fechado>{vigente === null ? "—" : formatarMoeda(vigente)}</p>
        {comAditivo && projeto.valorFechado !== null && <p className="text-xs text-ink-muted" data-valor-original>Original: {reais(projeto.valorFechado)}</p>}
        {pelasMedicoes !== null && <p className="text-xs text-ink-muted" data-pelas-medicoes>Pelas medições: {reais(pelasMedicoes)}</p>}
      </section>
      <section className="card p-4 lg:col-span-2" data-bloco-recebimento>
        <h2 className="text-sm font-semibold text-ink mb-3">Plano de recebimento</h2>
        {falhou && !dados ? <ErroAoCarregar compacto oque="o plano de recebimento" onTentar={() => void carregar()} /> : !dados ? <p className="text-sm text-ink-muted">Carregando…</p> : (
          <ErrosDoFormulario valor={erros}>
            <div ref={erros.ref} className="space-y-4">
              {erros.temErros && <ResumoDeErros />}
              <FormField label="Plano" required name="plano">
                <Select value={plano} onChange={(e) => escolherPlano(e.target.value as Plano | "")} disabled={!podeEditar} aria-label="Plano de recebimento" className="sm:max-w-xs" data-campo-plano>
                  <option value="">Não definido</option>
                  {PLANOS.map((p) => <option key={p} value={p}>{LABEL_PLANO[p]}</option>)}
                </Select>
              </FormField>

              {tipos.length > 0 && (
                <div className="space-y-2" data-linhas-plano>
                  {/* Uma linha por cobrança: em linha no computador, empilhada no celular (sem rolagem para o lado) */}
                  <div className="text-sm" data-tabela-plano>
                    <div className="hidden sm:grid grid-cols-[8rem_10rem_9rem_1fr_2rem] gap-2 text-xs text-ink-muted font-medium pb-1">
                      <span>Tipo</span><span>Vencimento</span><span className="text-right">Valor</span><span>Conta a receber</span><span />
                    </div>
                    {linhas.map((l, k) => {
                      const so = !podeEditar || !!l.travada;
                      const erro = (c: string) => erros.erroDe(`linhas.${k}.${c}`);
                      const cls = (c: string) => cn("w-full rounded border bg-white px-2 py-1.5 text-sm disabled:bg-surface-alt", erro(c) ? "border-atrasado ring-1 ring-atrasado" : "border-surface-border");
                      const rotulo = (t: string) => <span className="sm:hidden text-xs text-ink-muted">{t}</span>;
                      return (
                        <div key={l.chave} className="grid grid-cols-2 sm:grid-cols-[8rem_10rem_9rem_1fr_2rem] gap-2 items-start border-t border-surface-border/60 py-2" data-linha={k} title={l.travada ?? undefined}>
                          <div className="space-y-0.5">
                            {rotulo("Tipo")}
                            {tipos.length > 1 ? (
                              <select value={l.tipo} onChange={(e) => setLinha(k, { tipo: e.target.value as TipoLinha })} disabled={so} aria-label={`Tipo, linha ${k + 1}`} aria-invalid={!!erro("tipo") || undefined} className={cls("tipo")} data-campo-linha="tipo">
                                {tipos.map((t) => <option key={t} value={t}>{LABEL_TIPO_LINHA[t]}</option>)}
                              </select>
                            ) : <span className="block py-1.5 text-ink">{LABEL_TIPO_LINHA[l.tipo]}</span>}
                          </div>
                          <div className="space-y-0.5" data-campo-linha-vencimento={k} aria-invalid={!!erro("vencimento") || undefined}>
                            {rotulo("Vencimento")}
                            <InputData value={l.vencimento} onChange={(v) => setLinha(k, { vencimento: v })} disabled={so} aria-label={`Vencimento, linha ${k + 1}`} title={erro("vencimento")} className={cn("w-full", erro("vencimento") && "ring-1 ring-atrasado rounded")} />
                          </div>
                          <div className="space-y-0.5">
                            {rotulo("Valor")}
                            <input value={l.valor} onChange={(e) => setLinha(k, { valor: e.target.value })} disabled={so} inputMode="decimal" aria-label={`Valor, linha ${k + 1}`} aria-invalid={!!erro("valor") || undefined} title={erro("valor")} className={cn(cls("valor"), "text-right tabular-nums")} data-campo-linha="valor" />
                          </div>
                          <div className="space-y-0.5 min-w-0">{rotulo("Conta a receber")}{contas(l)}</div>
                          {podeEditar && (
                            <div className="col-span-2 sm:col-span-1 text-right">
                              <button type="button" onClick={() => { setLinhas((ls) => ls.filter((_, j) => j !== k)); setSujo(true); }} disabled={!!l.travada} aria-label={`Excluir linha ${k + 1}`}
                                className="p-1.5 rounded text-ink-muted hover:text-atrasado hover:bg-surface-alt disabled:opacity-30" data-excluir-linha><Trash2 className="w-4 h-4" aria-hidden /></button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {!linhas.length && <PrimeiraVez compacto frase="Nenhuma linha." data-sem-linhas />}
                    <div className="flex justify-between sm:grid sm:grid-cols-[8rem_10rem_9rem_1fr_2rem] gap-2 border-t border-surface-border py-1.5">
                      <span className="text-ink-muted sm:col-span-2">Total</span><span className="text-right font-semibold tabular-nums" data-total-plano>{reais(total)}</span>
                    </div>
                  </div>
                  {podeEditar && (
                    <div className="flex flex-wrap gap-3">
                      {plano !== "ENTREGA" && <button type="button" className="text-xs font-medium text-acento hover:underline inline-flex items-center gap-1" onClick={novaLinha} data-nova-linha><Plus className="w-3.5 h-3.5" aria-hidden /> Adicionar linha</button>}
                      {plano === "ENTRADA_PARCELAS" && (
                        <button type="button" className="text-xs font-medium text-acento hover:underline inline-flex items-center gap-1 disabled:opacity-40 disabled:no-underline" disabled={temTravada}
                          title={temTravada ? "Há linhas já recebidas ou com boleto" : undefined} onClick={() => setGerando(true)} data-gerar-parcelas><ListPlus className="w-3.5 h-3.5" aria-hidden /> Gerar entrada e parcelas</button>
                      )}
                    </div>
                  )}
                  {aviso && <p className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2" data-aviso-plano><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {aviso}</p>}
                </div>
              )}

              <fieldset className="space-y-2" data-bloco-faturamento>
                <legend className="text-sm font-medium text-ink mb-1">Faturamento</legend>
                {(["SERVICO", "SEPARADO"] as const).map((f) => (
                  <label key={f} className="flex items-center gap-2 text-sm text-ink">
                    <input type="radio" name="faturamento" checked={faturamento === f} onChange={() => mexer(setFaturamento)(f)} disabled={!podeEditar} data-faturamento={f} /> {LABEL_FATURAMENTO[f]}
                  </label>
                ))}
                {faturamento === "SEPARADO" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-6">
                    <FormField label="Dividir por" name="divisaoTipo">
                      <Select value={divisaoTipo} onChange={(e) => mexer(setDivisaoTipo)(e.target.value as Divisao)} disabled={!podeEditar} aria-label="Dividir por" data-divisao-tipo>
                        <option value="PERCENTUAL">Percentual de materiais</option>
                        <option value="VALOR">Valor de materiais na obra</option>
                      </Select>
                    </FormField>
                    <FormField label={divisaoTipo === "PERCENTUAL" ? "Materiais e equipamentos (%)" : "Materiais e equipamentos (R$)"} required name="divisaoMateriais">
                      <Input value={divisao} onChange={(e) => { mexer(setDivisao)(e.target.value); erros.limpar("divisaoMateriais"); }} disabled={!podeEditar} inputMode="decimal" data-divisao-materiais />
                    </FormField>
                    {previaDivisao && (
                      <p className="sm:col-span-2 text-xs text-ink-muted tabular-nums" data-previa-divisao>
                        Na obra: {previaDivisao.map((x) => `${x.documento ? LABEL_DOCUMENTO[x.documento] : "Único"} ${reais(x.valor)}`).join(" · ")}
                      </p>
                    )}
                  </div>
                )}
              </fieldset>

              <FormField label="Observação" name="recebimentoObs">
                <Textarea value={obs} onChange={(e) => mexer(setObs)(e.target.value)} disabled={!podeEditar} rows={2} maxLength={1000} data-campo-recebimento-obs />
              </FormField>
              {podeEditar && (
                <div className="flex justify-end gap-2">
                  {sujo && <Button variant="ghost" onClick={() => dados && aplicar(dados)} data-descartar-plano>Descartar</Button>}
                  <Button onClick={salvar} loading={salvando} disabled={!sujo} data-salvar-plano>Salvar plano</Button>
                </div>
              )}
            </div>
          </ErrosDoFormulario>
        )}
      </section>
      {gerando && (
        <GerarParcelas total={vigente} inicio={projeto.dataInicio} onFechar={() => setGerando(false)}
          onGerar={(ls) => { setLinhas(ls.map((l) => ({ chave: chave(), id: null, tipo: l.tipo, vencimento: l.vencimento, valor: textoValor(l.valor), contas: [], travada: null }))); setSujo(true); setGerando(false); }} />
      )}
    </div>
  );
}

/** A entrada e as parcelas iguais: substitui as linhas da tela (a pessoa confere e salva) */
function GerarParcelas({ total, inicio, onFechar, onGerar }: { total: number | null; inicio: string | null; onFechar: () => void; onGerar: (l: ReturnType<typeof gerarParcelas>) => void }) {
  const [valorTotal, setValorTotal] = useState(total !== null ? textoValor(total) : "");
  const [entradaTipo, setEntradaTipo] = useState<"PERCENTUAL" | "VALOR" | "">("PERCENTUAL");
  const [entrada, setEntrada] = useState("30");
  const [dataEntrada, setDataEntrada] = useState(inicio ?? hoje());
  const [parcelas, setParcelas] = useState("3");
  const [primeiro, setPrimeiro] = useState("");
  const erros = useErrosDoFormulario();
  function gerar() {
    const t = lerNumero(valorTotal), en = entradaTipo ? lerNumero(entrada) : null, n = Number(parcelas);
    const e: Record<string, string> = {};
    if (t === null || t <= 0) e.total = "Informe o valor total.";
    if (entradaTipo && (en === null || en <= 0 || (entradaTipo === "PERCENTUAL" && en >= 100))) e.entrada = "Informe a entrada.";
    if (!dataEntrada) e.dataEntrada = "Informe a data.";
    if (!Number.isInteger(n) || n < 0 || n > 120) e.parcelas = "Informe quantas parcelas (até 120).";
    if (n > 0 && !primeiro) e.primeiroVencimento = "Informe a data.";
    if (!erros.validar(e)) return;
    onGerar(gerarParcelas({ total: t!, entradaTipo: entradaTipo || null, entrada: en, dataEntrada, parcelas: n, primeiroVencimento: primeiro || dataEntrada }));
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Gerar entrada e parcelas" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-gerar-dialogo>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Valor total" required name="total"><Input value={valorTotal} onChange={(e) => setValorTotal(e.target.value)} inputMode="decimal" data-gerar-total /></FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Entrada" name="entradaTipo">
              <Select value={entradaTipo} onChange={(e) => setEntradaTipo(e.target.value as "PERCENTUAL" | "VALOR" | "")} aria-label="Entrada" data-gerar-entrada-tipo>
                <option value="PERCENTUAL">Percentual</option><option value="VALOR">Valor</option><option value="">Sem entrada</option>
              </Select>
            </FormField>
            {entradaTipo && <FormField label={entradaTipo === "PERCENTUAL" ? "Entrada (%)" : "Entrada (R$)"} required name="entrada"><Input value={entrada} onChange={(e) => setEntrada(e.target.value)} inputMode="decimal" data-gerar-entrada /></FormField>}
            <FormField label="Vencimento da entrada" required name="dataEntrada"><InputData value={dataEntrada} onChange={setDataEntrada} aria-label="Vencimento da entrada" /></FormField>
            <FormField label="Parcelas mensais" required name="parcelas"><Input value={parcelas} onChange={(e) => setParcelas(e.target.value)} inputMode="numeric" data-gerar-parcelas-n /></FormField>
            <FormField label="Primeira parcela" required name="primeiroVencimento"><InputData value={primeiro} onChange={setPrimeiro} aria-label="Primeira parcela" /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={gerar} data-confirmar-gerar-parcelas>Pôr no plano</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
