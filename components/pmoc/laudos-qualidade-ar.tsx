"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Loader2, Pencil, Plus, Trash2, Wind } from "lucide-react";
import { EscolherArquivo } from "@/components/ui/escolher-arquivo";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { Textarea } from "@/components/ui/textarea";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { dataBR } from "@/lib/pmoc";
import {
  errosDoLaudo, LABEL_RESULTADO, LABEL_SITUACAO_LAUDO, laudoSchema, LABORATORIO_MAX, MSG_ARQUIVO_OBRIGATORIO, OBSERVACAO_MAX, RESULTADOS_LAUDO,
  LABEL_ACAO_LAUDO, TAMANHO_MAX_ARQUIVO_LAUDO, textoSituacaoLaudo, PARAMETROS_RE9, linhasDosParametros, type ParametrosLaudo, validadeSugerida, type AcaoLaudo, type ResultadoLaudo, type SituacaoLaudo,
} from "@/lib/pmoc-laudos";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/** O laudo como a rota devolve (lib/pmoc-laudos-server › LaudoTela) */
export interface LaudoDaLista {
  id: string; dataColeta: string; laboratorio: string; validade: string; resultado: ResultadoLaudo; observacao: string | null;
  arquivoNome: string; situacao: SituacaoLaudo; dias: number; atual: boolean;
  /** D-25: os valores medidos (opcionais) */
  parametros?: ParametrosLaudo | null;
  /** Decisão 6: a trilha (só no escritório), a mais nova primeiro — as 20 primeiras; decisão B: o total, para o "Carregar mais" */
  historico?: ItemDaTrilha[];
  historicoTotal?: number;
}
/** `temArquivo` (decisão A): a troca guardou o arquivo que saiu, e ele abre pela trilha */
export interface ItemDaTrilha { id: string; acao: AcaoLaudo; usuarioNome: string; detalhes: string | null; criadoEm: string; temArquivo?: boolean }

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export const TOM_RESULTADO: Record<ResultadoLaudo, TomStatus> = { CONFORME: "ok", NAO_CONFORME: "atrasado" };
export const TOM_SITUACAO_LAUDO: Record<SituacaoLaudo, TomStatus> = { VIGENTE: "ok", VENCENDO: "atencao", VENCIDO: "atrasado" };


/** Uma linha da lista (a mesma no escritório e no portal: `urlArquivo` diz de onde baixar) */
export function LinhaLaudo({ l, urlArquivo, acoes }: { l: LaudoDaLista; urlArquivo: string; acoes?: React.ReactNode }) {
  return (
    <li className="py-3 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4" data-laudo={l.id}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink">Coleta em {dataBR(l.dataColeta)}</span>
          <StatusPill tom={TOM_RESULTADO[l.resultado]} tamanho="sm" data-resultado-laudo={l.resultado}>{LABEL_RESULTADO[l.resultado]}</StatusPill>
          {l.atual && (
            <StatusPill tom={TOM_SITUACAO_LAUDO[l.situacao]} tamanho="sm" data-situacao-laudo={l.situacao}>
              {LABEL_SITUACAO_LAUDO[l.situacao]}
            </StatusPill>
          )}
        </div>
        <p className="text-sm text-ink-muted break-words">
          {l.laboratorio} · válido até {dataBR(l.validade)}
          {l.atual && <> · <span data-texto-situacao>{textoSituacaoLaudo(l)}</span></>}
          {!l.atual && " · substituído por um laudo mais recente"}
        </p>
        {linhasDosParametros(l.parametros).length > 0 && (
          // D-25: o valor medido com o limite da RE 9/2003 ao lado; o que passa do limite fica marcado
          <ul className="text-sm text-ink flex flex-wrap gap-x-4 gap-y-0.5" data-parametros-laudo>
            {linhasDosParametros(l.parametros).map((p) => (
              <li key={p.chave} data-parametro={p.chave} data-fora={p.fora ? "1" : undefined} title={`Limite da RE 9/2003: ${p.limite}`}>
                {p.rotulo}: <span className={p.fora ? "font-semibold text-atrasado-texto" : "font-medium"}>{p.valor}</span>
                <span className="text-ink-muted"> ({p.fora ? "fora do limite: " : ""}{p.limite})</span>
              </li>
            ))}
          </ul>
        )}
        {l.observacao && <p className="text-sm text-ink whitespace-pre-line break-words" data-observacao-laudo>{l.observacao}</p>}
        {!!l.historico?.length && <TrilhaDoLaudo laudoId={l.id} inicial={l.historico} total={l.historicoTotal ?? l.historico.length} />}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <a href={urlArquivo} target="_blank" rel="noopener noreferrer" data-abrir-laudo
          className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border px-3 py-2 text-sm font-medium text-primary-700 hover:bg-surface-alt touch-target">
          <FileText className="w-4 h-4" aria-hidden /> Abrir laudo
        </a>
        {acoes}
      </div>
    </li>
  );
}

/**
 * A trilha do laudo (só no escritório). Decisão A: a troca abre o arquivo que saiu ("Abrir o anterior"). Decisão B: as
 * 20 mais recentes vêm com o laudo; "Carregar mais" traz as próximas 20, até acabar.
 */
function TrilhaDoLaudo({ laudoId, inicial, total }: { laudoId: string; inicial: ItemDaTrilha[]; total: number }) {
  const [itens, setItens] = useState(inicial);
  const [temMais, setTemMais] = useState(inicial.length < total);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { setItens(inicial); setTemMais(inicial.length < total); setErro(null); }, [inicial, total]);

  async function carregarMais() {
    const ultimo = itens[itens.length - 1];
    setCarregando(true); setErro(null);
    try {
      const r = await fetch(`/api/pmocs/laudos/${encodeURIComponent(laudoId)}/historico?depois=${encodeURIComponent(ultimo.id)}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) { setErro(j?.erro ?? "Não foi possível carregar o histórico. Tente de novo."); return; }
      setItens((a) => [...a, ...(j.itens as ItemDaTrilha[])]);
      setTemMais(!!j.temMais);
    } catch {
      setErro("Sem conexão: o histórico não foi carregado. Tente de novo.");
    } finally { setCarregando(false); }
  }

  return (
    <details className="text-xs text-ink-muted" data-trilha-laudo>
      <summary className="cursor-pointer select-none font-medium text-primary-700 touch-target inline-flex items-center">Histórico ({total})</summary>
      <ul className="mt-1 space-y-0.5">
        {itens.map((h) => (
          <li key={h.id} className="break-words" data-trilha-item={h.acao}>
            {quando(h.criadoEm)} · {h.usuarioNome} · {LABEL_ACAO_LAUDO[h.acao] ?? h.acao}{h.detalhes && <>: {h.detalhes}</>}
            {h.temArquivo && (
              <> · <a href={`/api/pmocs/laudos/${encodeURIComponent(laudoId)}/historico/${encodeURIComponent(h.id)}/arquivo?inline=1`} target="_blank" rel="noopener noreferrer"
                className="font-medium text-primary-700 hover:underline" data-abrir-anterior={h.id}>Abrir o anterior</a></>
            )}
          </li>
        ))}
      </ul>
      {erro && <p className="mt-1 text-atrasado-texto" role="alert" data-erro-trilha>{erro}</p>}
      {temMais && (
        <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => void carregarMais()} disabled={carregando} data-carregar-trilha>
          {carregando ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</> : "Carregar mais"}
        </Button>
      )}
    </details>
  );
}

/**
 * PMOC PR C (C3) — os laudos da qualidade do ar de um LOCAL do cliente: a lista (o atual com a situação), registrar
 * (PMOC › Criar) e excluir (PMOC › Excluir). Fica na ficha do cliente (Endereços › o local) e no plano do local.
 */
export function LaudosQualidadeAr({ unidadeId, unidadeNome, podeRegistrar, podeExcluir, podeEditar = false, abrirRegistro = false }: {
  unidadeId: string; unidadeNome?: string; podeRegistrar: boolean; podeExcluir: boolean;
  /** Decisão 6: alterar os dados e trocar o arquivo (PMOC › Editar), com a trilha */
  podeEditar?: boolean;
  /** Abre já com o formulário de registro (o toque no aviso do sino) */
  abrirRegistro?: boolean;
}) {
  const [laudos, setLaudos] = useState<LaudoDaLista[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [registrando, setRegistrando] = useState(abrirRegistro && podeRegistrar);
  const [excluir, setExcluir] = useState<string | null>(null);
  const [editando, setEditando] = useState<LaudoDaLista | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const r = await fetch(`/api/pmocs/laudos?unidade=${encodeURIComponent(unidadeId)}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErro(j?.erro ?? "Não foi possível carregar os laudos. Tente de novo."); return; }
      setLaudos(j.laudos);
    } catch { setErro("Sem conexão: os laudos não foram carregados. Tente de novo."); }
  }, [unidadeId]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function confirmarExclusao(id: string) {
    setExcluindo(true);
    try {
      const r = await fetch(`/api/pmocs/laudos/${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErro(j?.erro ?? "Não foi possível excluir o laudo. Tente de novo."); return; }
      setExcluir(null);
      await carregar();
    } catch { setErro("Sem conexão: o laudo não foi excluído. Tente de novo."); } finally { setExcluindo(false); }
  }

  return (
    <section className="space-y-2" data-laudos-local={unidadeId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink inline-flex items-center gap-1.5">
          <Wind className="w-4 h-4 text-primary-600" aria-hidden /> Laudos da qualidade do ar
          {unidadeNome && <span className="font-normal text-ink-muted">· {unidadeNome}</span>}
          <Dica rotulo="Sobre o laudo da qualidade do ar" texto="Análise da qualidade do ar feita por laboratório (RE ANVISA 09/2003); o laudo é do local e vale para todos os planos dele. Vale o da coleta mais recente, que avisa no sino perto da validade." />
        </h3>
        {podeRegistrar && (
          <Button type="button" variant="secondary" size="sm" onClick={() => setRegistrando(true)} data-registrar-laudo>
            <Plus className="w-4 h-4" aria-hidden /> Registrar laudo
          </Button>
        )}
      </div>
      {erro && (
        laudos
          ? <p className="text-sm text-atrasado-texto" role="alert" data-erro-laudos>{erro}</p>
          : <ErroAoCarregar compacto oque="os laudos" motivo={erro} onTentar={() => void carregar()} data-erro-laudos />
      )}
      {!laudos && !erro && <p className="text-sm text-ink-muted inline-flex items-center gap-1.5"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>}
      {laudos && !laudos.length && <PrimeiraVez compacto frase="Nenhum laudo registrado para este local." data-sem-laudos />}
      {laudos && laudos.length > 0 && (
        <ul className="divide-y divide-surface-border">
          {laudos.map((l) => (
            <LinhaLaudo key={l.id} l={l} urlArquivo={`/api/pmocs/laudos/${encodeURIComponent(l.id)}/arquivo?inline=1`}
              acoes={<>
                {podeEditar && (
                  <button type="button" onClick={() => setEditando(l)} aria-label="Editar o laudo" title="Editar o laudo" data-editar-laudo
                    className="rounded-lg p-2 text-ink-muted hover:text-primary-700 hover:bg-surface-alt touch-target">
                    <Pencil className="w-4 h-4" aria-hidden />
                  </button>
                )}
                {podeExcluir && (excluir === l.id ? (
                <span className="inline-flex items-center gap-1.5" data-confirmar-exclusao>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setExcluir(null)} disabled={excluindo}>Cancelar</Button>
                  <Button type="button" variant="danger" size="sm" onClick={() => void confirmarExclusao(l.id)} disabled={excluindo} data-confirmar-excluir-laudo>Excluir</Button>
                </span>
              ) : (
                <button type="button" onClick={() => setExcluir(l.id)} aria-label="Excluir o laudo" title="Excluir o laudo" data-excluir-laudo
                  className="rounded-lg p-2 text-ink-muted hover:text-atrasado-texto hover:bg-surface-alt touch-target">
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              ))}
              </>} />
          ))}
        </ul>
      )}
      {podeRegistrar && <FormLaudo aberto={registrando} unidadeId={unidadeId} onFechar={() => setRegistrando(false)} aoSalvar={() => { setRegistrando(false); void carregar(); }} />}
      {podeEditar && <FormLaudo aberto={!!editando} unidadeId={unidadeId} laudo={editando} onFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); void carregar(); }} />}
    </section>
  );
}

/** Registrar (sem `laudo`) ou alterar (com `laudo`: os dados e, se escolher, o arquivo novo; o atual fica se não escolher) */
function FormLaudo({ aberto, unidadeId, laudo = null, onFechar, aoSalvar }: { aberto: boolean; unidadeId: string; laudo?: LaudoDaLista | null; onFechar: () => void; aoSalvar: () => void }) {
  const editar = !!laudo;
  const f = useErrosDoFormulario();
  const [dataColeta, setDataColeta] = useState("");
  const [validade, setValidade] = useState("");
  const validadeManual = useRef(false);
  const [laboratorio, setLaboratorio] = useState("");
  const [resultado, setResultado] = useState<ResultadoLaudo | "">("");
  const [observacao, setObservacao] = useState("");
  /** D-25: os valores medidos como digitados ("" = não informado) */
  const [parametros, setParametros] = useState<Record<string, string>>({});
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setDataColeta(laudo?.dataColeta ?? ""); setValidade(laudo?.validade ?? ""); validadeManual.current = editar; setLaboratorio(laudo?.laboratorio ?? "");
    setResultado(laudo?.resultado ?? ""); setObservacao(laudo?.observacao ?? ""); setArquivo(null); f.limparTudo();
    setParametros(Object.fromEntries(PARAMETROS_RE9.map((p) => [p.chave, typeof laudo?.parametros?.[p.chave] === "number" ? String(laudo.parametros[p.chave]).replace(".", ",") : ""])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  function mudarColeta(iso: string) {
    setDataColeta(iso);
    // a validade sugerida (coleta + 6 meses) até a pessoa escolher outra
    if (!validadeManual.current) setValidade(validadeSugerida(iso));
  }

  async function salvar() {
    const dados = { dataColeta, laboratorio, validade, resultado: resultado || undefined, observacao, parametros };
    const v = laudoSchema().safeParse(dados);
    const campos = v.success ? {} : errosDoLaudo(v.error.issues).campos;
    // o arquivo é obrigatório: no registro, escolher; ao alterar, o atual fica se nenhum novo for escolhido
    if (!arquivo && !editar) campos.arquivo = MSG_ARQUIVO_OBRIGATORIO;
    else if (arquivo && arquivo.size > TAMANHO_MAX_ARQUIVO_LAUDO) campos.arquivo = `O arquivo vai até ${Math.round(TAMANHO_MAX_ARQUIVO_LAUDO / 1024 / 1024)} MB.`;
    if (!f.validar(campos)) return;
    setEnviando(true);
    try {
      if (editar) {
        // os dados (a trilha diz o que mudou) e, se escolhido, o arquivo novo (a trilha guarda o nome do antigo)
        const r = await fetch(`/api/pmocs/laudos/${encodeURIComponent(laudo!.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) });
        const j = await r.json().catch(() => null);
        if (!r.ok) { f.erroDaApi(j, "Não foi possível alterar o laudo. Tente de novo."); f.focar(); return; }
        if (arquivo) {
          const form = new FormData();
          form.set("arquivo", arquivo);
          const ra = await fetch(`/api/pmocs/laudos/${encodeURIComponent(laudo!.id)}/arquivo`, { method: "PUT", body: form });
          const ja = await ra.json().catch(() => null);
          if (!ra.ok) { f.erroDaApi(ja, "Os dados foram salvos, mas o arquivo não foi trocado."); f.focar(); return; }
        }
      } else {
        const form = new FormData();
        form.set("unidadeId", unidadeId);
        for (const [k, val] of Object.entries(dados)) if (val && k !== "parametros") form.set(k, String(val));
        for (const [k, val] of Object.entries(parametros)) if (val.trim()) form.set(`parametro_${k}`, val);
        form.set("arquivo", arquivo!);
        const r = await fetch("/api/pmocs/laudos", { method: "POST", body: form });
        const j = await r.json().catch(() => null);
        if (!r.ok) { f.erroDaApi(j, "Não foi possível registrar o laudo. Tente de novo."); f.focar(); return; }
      }
      aoSalvar();
    } catch {
      f.definirGeral(editar ? "Sem conexão: o laudo não foi alterado. Tente de novo." : "Sem conexão: o laudo não foi registrado. Tente de novo.");
    } finally { setEnviando(false); }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={editar ? "Editar laudo da qualidade do ar" : "Registrar laudo da qualidade do ar"} tamanho="md">
      <ErrosDoFormulario valor={f}>
        {/* Não é um <form>: o modal fica dentro da ficha do cliente, que já é um <form> (form dentro de form o navegador
            envia sozinho). Enter num campo salva este e não chega ao de fora. */}
        <div ref={f.ref} role="form" aria-label={editar ? "Editar laudo da qualidade do ar" : "Registrar laudo da qualidade do ar"} className="space-y-4" data-form-laudo
          onKeyDown={(e) => { if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); e.stopPropagation(); void salvar(); } }}>
          <ResumoDeErros />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="dataColeta" label="Data da coleta" required>
              <InputData value={dataColeta} onChange={mudarColeta} aria-label="Data da coleta" />
            </FormField>
            <FormField name="validade" label="Validade" required hint="Sugerida: a coleta + 6 meses" dica="A data até a qual o laudo vale, como o laboratório informou.">
              <InputData value={validade} onChange={(iso) => { validadeManual.current = true; setValidade(iso); }} aria-label="Validade" />
            </FormField>
          </div>
          <FormField name="laboratorio" label="Laboratório" required>
            <Input value={laboratorio} onChange={(e) => setLaboratorio(e.target.value)} maxLength={LABORATORIO_MAX} aria-label="Laboratório" />
          </FormField>
          <FormField name="resultado" label="Resultado" required>
            <Select value={resultado} onChange={(e) => setResultado(e.target.value as ResultadoLaudo | "")} aria-label="Resultado">
              <option value="">Escolha…</option>
              {RESULTADOS_LAUDO.map((r) => <option key={r} value={r}>{LABEL_RESULTADO[r]}</option>)}
            </Select>
          </FormField>
          <FormField name="observacao" label="Observação" dica="Aparece no portal, junto do laudo que o cliente vê." hint={`Opcional, até ${OBSERVACAO_MAX} caracteres.`}>
            <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={OBSERVACAO_MAX} rows={3} aria-label="Observação" />
          </FormField>
          <FormField name="parametros" label="Valores medidos" hint="Opcionais. O limite da RE 9/2003 fica ao lado."
            dica="Copiar do laudo do laboratório. O resultado continua o que o laboratório concluiu; o valor fora do limite fica marcado.">
            <div className="grid gap-2.5" data-campos-parametros>
              {PARAMETROS_RE9.map((p) => (
                <label key={p.chave} className="block text-sm">
                  <span className="text-ink">{p.rotulo}{p.unidade && ` (${p.unidade})`}</span>
                  <span className="mt-0.5 flex flex-col sm:flex-row sm:items-center gap-x-3 gap-y-0.5">
                    <Input inputMode="decimal" value={parametros[p.chave] ?? ""} aria-label={p.rotulo} data-parametro-campo={p.chave} className="sm:w-32 shrink-0"
                      onChange={(e) => { const v = e.target.value; setParametros((x) => ({ ...x, [p.chave]: v })); f.limpar("parametros"); }} />
                    <span className="text-xs text-ink-muted" data-limite-re9={p.chave}>Limite: {p.limite}</span>
                  </span>
                </label>
              ))}
            </div>
          </FormField>
          <FormField name="arquivo" label={editar ? "Trocar o arquivo" : "Arquivo do laudo"} required={!editar}
            hint={editar ? `Opcional. Sem escolher, fica o atual (${laudo!.arquivoNome}). PDF, JPG ou PNG, até 4 MB.` : "PDF, JPG ou PNG, até 4 MB."}>
            <EscolherArquivo arquivo={arquivo} onChange={(a) => { setArquivo(a); f.limpar("arquivo"); }} atual={editar ? laudo!.arquivoNome : null} aceita="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" data-arquivo="laudo" />
          </FormField>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={onFechar} disabled={enviando}>Cancelar</Button>
            <Button type="button" onClick={() => void salvar()} disabled={enviando} data-salvar-laudo>{enviando ? "Salvando…" : editar ? "Salvar" : "Registrar"}</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

