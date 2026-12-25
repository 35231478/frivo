"use client";

import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertCircle, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { Button } from "@/components/ui/button";
import { RodapeAcoes } from "@/components/ui/rodape-acoes";
import { RodapeTelaCheia } from "@/components/ui/tela-cheia";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { opcoesCadastro } from "@/lib/cadastros/opcoes";
import {
  ADICIONAIS, ADICIONAL_LABEL, AVISO_GESTAO, REGIMES, REGIME_LABEL, calcularCusto, horasDoMes,
  type Adicional, type ItemEncargo, type Regime,
} from "@/lib/folha/calculo";
import { BENEFICIOS, DEFINICAO, PAGO_EM, ROTULO_PAGO_EM, type Beneficio, type PagoEm } from "@/lib/folha/financeiro";
import { ehProLabore, MAX_ITENS_FIXOS } from "@/lib/folha/itens-fixos";
import { horasAutomaticas } from "@/lib/folha/horas-mes";
import { nomeModelo } from "@/lib/folha/nome-modelo";
import { lerValor } from "@/lib/folha/validacao";
import { plural } from "@/lib/texto/plural";
import { formatarMoeda } from "@/lib/utils";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Seção "Dados financeiros / Folha" do colaborador (aba do cadastro). Só é montada para quem tem
 * "Financeiro › Custo de pessoal"; o servidor confere de novo em GET/PUT /api/folha/colaboradores/[id].
 * Não é um <form> (fica dentro do formulário do colaborador): salva por conta própria.
 */

type Modelo = { id: string; nome: string; regime: Regime; padrao: boolean; ativo: boolean; itens: ItemEncargo[] };

const CAMPOS_VALOR = ["salario", "valorDiaria", "diasMes", "horasMes", "adicionalPercent", "adicionalValor", "horasExtrasValor",
  "valeTransporte", "valeAlimentacao", "planoSaude", "outrosBeneficios", "descontos"] as const;
type CampoValor = (typeof CAMPOS_VALOR)[number];
/** O campo da ficha de cada benefício */
const CAMPO_DA_FICHA = { VT: "valeTransporte", VA: "valeAlimentacao", PLANO: "planoSaude", OUTROS_BENEFICIOS: "outrosBeneficios" } as const satisfies Record<Beneficio, CampoValor>;

/** Uma linha dos itens fixos: `id` nulo é a nova; `comEncargos` nunca vale no pró-labore */
type ItemFixo = { id: string | null; nome: string; valor: string; categoriaId: string; comEncargos: boolean };

type Estado = Record<CampoValor, string> & {
  regime: Regime; adicionalTipo: Adicional; descontaVt: boolean; modeloEncargosId: string;
  descontosDescricao: string; observacoes: string;
  itensFixos: ItemFixo[]; beneficiosPagoEm: Partial<Record<Beneficio, PagoEm>>;
};

/**
 * FIN-100 e FIN-107: o aviso de "ferramenta de gestão" e as dicas que ficavam embaixo dos campos (onde mudar os
 * percentuais, como entram as horas e as horas extras) moram na (i) do resumo, e não em faixa ou rodapé de campo.
 */
const AJUDA_CUSTO = "Os encargos usam os percentuais do modelo escolhido (Financeiro › Custo de pessoal › Encargos). "
  + "As horas pagas no mês dão o custo-hora (CLT de 44 horas por semana = 220 horas). "
  + "As horas extras daqui são uma estimativa mensal digitada à mão; as do mês entram em Lançamentos do mês. "
  + AVISO_GESTAO;

const paraTexto =(v: unknown) => (v == null ? "" : String(v).replace(".", ","));
const valorNum = (s: string) => { const v = lerValor(s); return v == null || Number.isNaN(v) ? null : v; };

const paraGravar = (e: Estado) => ({
  ...Object.fromEntries(CAMPOS_VALOR.map((c) => [c, e[c].trim() || null])),
  regime: e.regime, adicionalTipo: e.adicionalTipo, descontaVt: e.descontaVt,
  modeloEncargosId: e.modeloEncargosId || null,
  descontosDescricao: e.descontosDescricao || null, observacoes: e.observacoes || null,
  // A linha nova em branco não é item
  itensFixos: e.itensFixos.filter((i) => i.id || i.nome.trim() || i.valor.trim()).map((i) => ({ id: i.id, nome: i.nome.trim(), valor: valorNum(i.valor), categoriaId: i.categoriaId || null, comEncargos: i.comEncargos })),
  beneficiosPagoEm: e.beneficiosPagoEm,
});

/** `rodape`: na página própria (tela cheia), as ações antes do Salvar; sem ele, dentro da ficha do colaborador, o Salvar fica no fim */
export function FolhaColaborador({ colaboradorId, rodape }: { colaboradorId: string; rodape?: ReactNode }) {
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [e, setE] = useState<Estado | null>(null);

  // A ficha como abriu: o servidor confere se outra pessoa mudou enquanto isso
  const [aberta, setAberta] = useState<Estado | null>(null);
  const [doCadastro, setDoCadastro] = useState<{ categorias: { id: string; nome: string }[]; pagoEm: Partial<Record<Beneficio, PagoEm>> }>({ categorias: [], pagoEm: {} });
  function aplicar(d: any) {
    const f = d.folha;
    setModelos(d.modelos);
    setDoCadastro({ categorias: d.categorias ?? [], pagoEm: d.pagoEmEmpresa ?? {} });
    const ficha: Estado = {
      ...Object.fromEntries(CAMPOS_VALOR.map((c) => [c, paraTexto(f[c])])) as Record<CampoValor, string>,
      regime: f.regime, adicionalTipo: f.adicionalTipo, descontaVt: f.descontaVt,
      modeloEncargosId: f.modeloEncargosId ?? "", descontosDescricao: f.descontosDescricao ?? "", observacoes: f.observacoes ?? "",
      itensFixos: (f.itensFixos ?? []).map((i: { id: string; nome: string; valor: number; categoriaId: string | null; comEncargos: boolean }) => ({ ...i, valor: paraTexto(i.valor), categoriaId: i.categoriaId ?? "" })),
      beneficiosPagoEm: f.beneficiosPagoEm ?? {},
    };
    setE(ficha); setAberta(ficha);
  }

  const carregar = useCallback(async () => {
    setCarregando(true); setErro("");
    try {
      const r = await fetch(`/api/folha/colaboradores/${colaboradorId}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar os dados financeiros. Tente de novo."); return; }
      aplicar(d);
    } catch { setErro("Sem conexão: os dados financeiros não foram carregados. Tente de novo."); } finally { setCarregando(false); }
  }, [colaboradorId]);
  useEffect(() => { void carregar(); }, [carregar]);

  const set = <K extends keyof Estado>(k: K, v: Estado[K]) => setE((p) => (p ? { ...p, [k]: v } : p));

  /** Trocar o contrato ou os dias: as horas que vieram da conta automática seguem a conta nova; as digitadas ficam */
  const setComHoras = (p: Partial<Pick<Estado, "regime" | "diasMes" | "modeloEncargosId">>) => setE((x) => x && ({
    ...x, ...p, horasMes: horasAutomaticas({ regime: x.regime, horasMes: valorNum(x.horasMes), diasMes: valorNum(x.diasMes) }) ? "" : x.horasMes,
  }));

  const modelosDoRegime = useMemo(() => modelos.filter((m) => e && m.regime === e.regime), [modelos, e]);
  // Cálculo: só modelos ATIVOS (igual ao servidor); o escolhido inativo cai no padrão — e a tela avisa
  const ativosDoRegime = modelosDoRegime.filter((m) => m.ativo);
  const padrao = ativosDoRegime.find((m) => m.padrao) ?? ativosDoRegime[0];
  const escolhido = modelosDoRegime.find((m) => m.id === e?.modeloEncargosId);
  const modelo = (escolhido?.ativo ? escolhido : undefined) ?? padrao;
  // Opções: ativos + o atual se estiver inativo, marcado "(inativo)"
  const opcoesModelo = useMemo(
    () => opcoesCadastro(modelosDoRegime.filter((m) => m.id !== padrao?.id), [e?.modeloEncargosId]),
    [modelosDoRegime, padrao, e?.modeloEncargosId],
  );

  const custo = useMemo(() => {
    if (!e) return null;
    const v = Object.fromEntries(CAMPOS_VALOR.map((c) => [c, valorNum(e[c])]));
    return calcularCusto({ ...v, regime: e.regime, adicionalTipo: e.adicionalTipo, descontaVt: e.descontaVt,
      itensFixos: e.itensFixos.map((i) => ({ valor: valorNum(i.valor) ?? 0, comEncargos: i.comEncargos && !ehProLabore(i.nome) })) }, modelo?.itens ?? []);
  }, [e, modelo]);

  async function salvar() {
    if (!e) return;
    setErro("");
    for (const c of CAMPOS_VALOR) {
      if (e[c].trim() && Number.isNaN(lerValor(e[c]))) { setErro("Confira os valores: use números como 3200,00."); return; }
    }
    if (paraGravar(e).itensFixos.some((i) => !i.nome || !i.valor || i.valor <= 0)) { setErro("Item fixo: informe o nome e o valor."); return; }
    setSalvando(true);
    try {
      const r = await gravarConferindoMudanca(`/api/folha/colaboradores/${colaboradorId}`, { ...paraGravar(e), ...(aberta && { antes: paraGravar(aberta) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar os dados financeiros. Tente de novo."); return; }
      aplicar(d);
      // Sucesso é toast (padrão da casa); o erro de validação fica na tela
      toast("Dados financeiros salvos.");
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando dados financeiros…</p>;
  if (!e || !custo) return <ErroAoCarregar oque="os dados financeiros" motivo={erro} onTentar={() => void carregar()} data-folha-nao-carregou />;

  const diarista = e.regime === "DIARISTA";
  // Diarista: 8 h por dia. Com outro número digitado, a conta aparece embaixo do campo
  const horasDosDias = horasDoMes({ regime: "DIARISTA", diasMes: valorNum(e.diasMes) });
  const dicaHoras = valorNum(e.diasMes) && valorNum(e.horasMes) && valorNum(e.horasMes) !== horasDosDias ? `${plural(valorNum(e.diasMes)!, "dia", "dias")} × 8 h = ${horasDosDias} h` : undefined;
  const campo = (k: CampoValor, rotulo: string, opts: { hint?: string; prefixo?: string; placeholder?: string } = {}) => (
    <FormField label={rotulo} hint={opts.hint}>
      <div className="relative">
        {opts.prefixo && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-subtle">{opts.prefixo}</span>}
        <Input inputMode="decimal" value={e[k]} onChange={(ev) => (k === "diasMes" ? setComHoras({ diasMes: ev.target.value }) : set(k, ev.target.value))} placeholder={opts.placeholder ?? "0,00"}
          aria-label={rotulo} data-campo={k} className={opts.prefixo ? "pl-9" : undefined} />
      </div>
    </FormField>
  );
  const mudarItem = (n: number, p: Partial<ItemFixo>) => set("itensFixos", e.itensFixos.map((i, k) => (k === n ? { ...i, ...p } : i)));
  const pagoEm = (b: Beneficio) => (
    <FormField label={`${DEFINICAO[b].rotulo}: pago em`}>
      <Select value={e.beneficiosPagoEm[b] ?? ""} data-pago-em={b}
        onChange={(ev) => { const { [b]: _, ...resto } = e.beneficiosPagoEm; set("beneficiosPagoEm", ev.target.value ? { ...resto, [b]: ev.target.value as PagoEm } : resto); }}>
        <option value="">Padrão da empresa: {ROTULO_PAGO_EM[doCadastro.pagoEm[b] ?? "CARTAO"]}</option>
        {PAGO_EM.map((x) => <option key={x} value={x}>{ROTULO_PAGO_EM[x]}</option>)}
      </Select>
    </FormField>
  );
  const linhaResumo = (rotulo: string, valor: number, sinal: "+" | "−" = "+", destaque = false) => (
    <div className={destaque ? "flex justify-between gap-3 pt-2 mt-1 border-t border-surface-border font-semibold text-ink" : "flex justify-between gap-3 text-ink-muted"}>
      <span>{rotulo}</span>
      <span className="tabular-nums whitespace-nowrap">{sinal === "−" && valor > 0 ? "− " : ""}{formatarMoeda(valor)}</span>
    </div>
  );

  return (
    <div className="space-y-6" data-secao="folha">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-6 items-start">
        <div className="space-y-8 min-w-0">
          <FormSection title="Contrato e salário">
            <FormGrid>
              <FormField label="Tipo de contrato" required>
                <Select value={e.regime} aria-label="Tipo de contrato" onChange={(ev) => setComHoras({ regime: ev.target.value as Regime, modeloEncargosId: "" })}>
                  {REGIMES.map((r) => <option key={r} value={r}>{REGIME_LABEL[r]}</option>)}
                </Select>
              </FormField>
              <FormField label="Modelo de encargos">
                <Select value={e.modeloEncargosId} aria-label="Modelo de encargos" onChange={(ev) => set("modeloEncargosId", ev.target.value)}>
                  <option value="">Padrão do tipo{padrao ? `: ${nomeModelo(padrao.nome)}` : ""}</option>
                  {opcoesModelo.filter((o) => !o.avulso).map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </Select>
                {escolhido && !escolhido.ativo && (
                  <p className="text-xs text-atencao-texto mt-1" data-aviso-modelo-inativo>
                    “{nomeModelo(escolhido.nome)}” está inativo: o custo está sendo calculado pelo padrão{padrao ? ` (“${nomeModelo(padrao.nome)}”)` : ""}. Escolha outro modelo ou reative-o.
                  </p>
                )}
              </FormField>
            </FormGrid>
            {diarista ? (
              <FormGrid cols={3}>
                {campo("valorDiaria", "Valor da diária", { prefixo: "R$" })}
                {campo("diasMes", "Dias no mês", { placeholder: "22" })}
                {campo("horasMes", "Horas no mês", { placeholder: String(horasDosDias), hint: dicaHoras })}
              </FormGrid>
            ) : (
              <FormGrid>
                {campo("salario", e.regime === "CLT" ? "Salário-base mensal" : "Valor mensal (base)", { prefixo: "R$" })}
                {campo("horasMes", "Horas pagas no mês", { placeholder: "220" })}
              </FormGrid>
            )}
          </FormSection>

          <FormSection title="Adicionais">
            <FormGrid cols={3}>
              <FormField label="Adicional">
                <Select value={e.adicionalTipo} aria-label="Adicional" onChange={(ev) => set("adicionalTipo", ev.target.value as Adicional)}>
                  {ADICIONAIS.map((a) => <option key={a} value={a}>{ADICIONAL_LABEL[a]}</option>)}
                </Select>
              </FormField>
              {e.adicionalTipo !== "NENHUM" && campo("adicionalPercent", "% sobre a base", { placeholder: e.adicionalTipo === "PERICULOSIDADE" ? "30" : "20" })}
              {e.adicionalTipo !== "NENHUM" && campo("adicionalValor", "ou valor fixo", { prefixo: "R$", hint: "Tem prioridade sobre o %" })}
            </FormGrid>
            {e.adicionalTipo === "INSALUBRIDADE" && (
              <p className="text-xs text-ink-muted -mt-2">Insalubridade sobre o salário mínimo: informe o valor fixo em R$.</p>
            )}
            <FormGrid>{campo("horasExtrasValor", "Horas extras (estimativa mensal)", { prefixo: "R$" })}</FormGrid>
          </FormSection>

          <FormSection title="Itens fixos">
            <div className="space-y-3" data-itens-fixos>
              {e.itensFixos.map((i, n) => (
                <div key={i.id ?? `novo-${n}`} className="grid grid-cols-[1fr_auto] gap-3 rounded-lg border border-surface-border p-3 sm:grid-cols-[1fr_9rem_1fr_auto] sm:items-end" data-item-fixo={n}>
                  <FormField label="Nome" className="max-sm:col-span-2"><Input value={i.nome} maxLength={60} placeholder="Assiduidade" onChange={(ev) => mudarItem(n, { nome: ev.target.value })} /></FormField>
                  <FormField label="Valor (R$)" className="max-sm:col-span-2"><Input inputMode="decimal" value={i.valor} placeholder="0,00" onChange={(ev) => mudarItem(n, { valor: ev.target.value })} /></FormField>
                  <FormField label="Categoria" className="max-sm:col-span-2">
                    <Select value={i.categoriaId} onChange={(ev) => mudarItem(n, { categoriaId: ev.target.value })}>
                      <option value="">A do salário</option>
                      {doCadastro.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </Select>
                  </FormField>
                  <button type="button" onClick={() => set("itensFixos", e.itensFixos.filter((_, k) => k !== n))} aria-label={`Tirar ${i.nome || "o item"}`} className="rounded-lg p-2 text-ink-muted hover:bg-surface-alt hover:text-atrasado max-sm:order-last"><Trash2 className="h-4 w-4" /></button>
                  {!ehProLabore(i.nome) && (
                    <label className="flex items-center gap-2 text-sm text-ink sm:col-span-4">
                      <input type="checkbox" checked={i.comEncargos} onChange={(ev) => mudarItem(n, { comEncargos: ev.target.checked })} className="w-4 h-4 rounded border-surface-border text-primary-600" />
                      Entra na conta dos encargos
                    </label>
                  )}
                </div>
              ))}
              {e.itensFixos.length < MAX_ITENS_FIXOS && (
                <button type="button" onClick={() => set("itensFixos", [...e.itensFixos, { id: null, nome: "", valor: "", categoriaId: "", comEncargos: false }])}
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline" data-novo-item-fixo><Plus className="h-4 w-4" aria-hidden /> Adicionar item fixo</button>
              )}
            </div>
          </FormSection>

          <FormSection title="Benefícios (custo mensal da empresa)">
            <FormGrid>
              {campo("valeTransporte", "Vale-transporte", { prefixo: "R$" })}
              {campo("valeAlimentacao", "VA / VR", { prefixo: "R$" })}
              {campo("planoSaude", "Plano de saúde", { prefixo: "R$" })}
              {campo("outrosBeneficios", "Outros benefícios", { prefixo: "R$" })}
            </FormGrid>
            {BENEFICIOS.some((b) => valorNum(e[CAMPO_DA_FICHA[b]])) && <FormGrid>{BENEFICIOS.filter((b) => valorNum(e[CAMPO_DA_FICHA[b]])).map((b) => <Fragment key={b}>{pagoEm(b)}</Fragment>)}</FormGrid>}
            {e.regime === "CLT" && (
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={e.descontaVt} onChange={(ev) => set("descontaVt", ev.target.checked)}
                  className="w-4 h-4 rounded border-surface-border text-primary-600" />
                Descontar do empregado até 6% do salário-base no VT
              </label>
            )}
          </FormSection>

          <FormSection title="Descontos">
            <FormGrid>
              {campo("descontos", "Outros descontos", { prefixo: "R$", hint: "Reduzem o custo (ex.: coparticipação do plano)" })}
              <FormField label="Descrição dos descontos">
                <Input value={e.descontosDescricao} onChange={(ev) => set("descontosDescricao", ev.target.value)} maxLength={200} />
              </FormField>
            </FormGrid>
            <FormField label="Observações (financeiro)">
              <Textarea value={e.observacoes} onChange={(ev) => set("observacoes", ev.target.value)} rows={2} maxLength={1000} />
            </FormField>
          </FormSection>
        </div>

        <aside className="lg:sticky lg:top-4 rounded-card border border-surface-border bg-surface-alt/60 p-4 text-sm space-y-1.5" data-resumo-custo>
          <p className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-ink-muted mb-2">
            Custo mensal estimado <Dica rotulo="Custo mensal estimado" lado="esquerda" texto={AJUDA_CUSTO} />
          </p>
          {linhaResumo(diarista ? "Base (diárias)" : "Salário/base", custo.base)}
          {custo.adicional > 0 && linhaResumo(ADICIONAL_LABEL[e.adicionalTipo], custo.adicional)}
          {custo.horasExtras > 0 && linhaResumo("Horas extras", custo.horasExtras)}
          {custo.fixos > 0 && linhaResumo("Itens fixos", custo.fixos)}
          {linhaResumo(`Encargos (${custo.percentualEncargos.toLocaleString("pt-BR")}%)`, custo.encargos)}
          {linhaResumo("Benefícios", custo.beneficios)}
          {custo.descontos > 0 && linhaResumo(custo.descontoVt > 0 ? "Descontos (inclui 6% VT)" : "Descontos", custo.descontos, "−")}
          {linhaResumo("Custo total / mês", custo.total, "+", true)}
          <div className="flex justify-between gap-3 text-ink-muted pt-1">
            <span>Custo-hora ({custo.horasMes}h)</span>
            <span className="tabular-nums font-medium text-ink">{formatarMoeda(custo.custoHora)}</span>
          </div>
          {modelo && custo.encargosItens.length > 0 && (
            <details className="pt-2 text-xs text-ink-muted">
              <summary className="cursor-pointer">Encargos: {nomeModelo(modelo.nome)}</summary>
              <ul className="mt-1 space-y-0.5">
                {custo.encargosItens.map((i) => <li key={i.nome} className="flex justify-between gap-2"><span>{i.nome} ({i.percentual.toLocaleString("pt-BR")}%)</span><span className="tabular-nums">{formatarMoeda(i.valor)}</span></li>)}
              </ul>
            </details>
          )}
        </aside>
      </div>

      {erro && <p className="flex items-center gap-2 text-sm text-atrasado"><AlertCircle className="w-4 h-4" /> {erro}</p>}
      {rodape ? (
        <RodapeTelaCheia>
          <RodapeAcoes>{rodape}<Button type="button" onClick={salvar} loading={salvando} data-acao="salvar-folha">Salvar</Button></RodapeAcoes>
        </RodapeTelaCheia>
      ) : (
        <div className="flex items-center justify-end gap-3">
          <Button type="button" onClick={salvar} loading={salvando} data-acao="salvar-folha">Salvar dados financeiros</Button>
        </div>
      )}
    </div>
  );
}
