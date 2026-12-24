"use client";

import { nomeComSituacao, paraEscolher } from "@/lib/cadastros/manter";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, BookCopy, ChevronDown, CopyPlus, Layers, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { CaixaOsFuturas, textoAplicarExecutor, useContagemFuturas } from "@/components/ui/caixa-os-futuras";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { numeroDigitado, type ErrosDeCampo } from "@/lib/forms/erros";
import { cn } from "@/lib/utils";
import {
  dataBR, FREQUENCIAS, LABEL_FREQUENCIA, MSG_AVANCO, MSG_FIM_ANTES, MSG_MODELO_EXISTE, MSG_MOTIVO_AVANCO, MSG_PESO, MSG_TECNICO_E_EQUIPE,
  somaDosPesos, textoPercentual, type Frequencia,
} from "@/lib/projetos/regras";
import type { EtapaTela, ModeloTela, OpcoesProjeto, ProjetoTela } from "@/lib/projetos/servidor";
import { RepetirEtapa } from "@/components/projetos/repetir-etapa";
import { BarraAvanco } from "@/components/projetos/barra-avanco";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const numTexto = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

/** A aba Etapas: a estrutura da obra (peso, datas, quem executa, quantidade), a ordem e os modelos */
export function ProjetoEtapas({ projeto, opcoes, podeEditar }: { projeto: ProjetoTela; opcoes: OpcoesProjeto; podeEditar: boolean }) {
  const router = useRouter();
  const [editando, setEditando] = useState<EtapaTela | "nova" | null>(null);
  const [repetindo, setRepetindo] = useState<EtapaTela | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const [movendo, setMovendo] = useState(false);
  const etapas = projeto.etapas;
  const soma = somaDosPesos(etapas);

  async function mover(i: number, delta: -1 | 1) {
    const j = i + delta;
    if (j < 0 || j >= etapas.length) return;
    const ordem = etapas.map((e) => e.id);
    [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
    setMovendo(true);
    try {
      const res = await fetch(`/api/projetos/${projeto.id}/etapas`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ordem }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.erro ?? "Não foi possível reordenar. Tente de novo.", "erro"); return; }
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setMovendo(false); }
  }

  async function excluir(e: EtapaTela) {
    const sim = await confirmar({ titulo: `Excluir a etapa ${e.nome}?`, mensagem: "A etapa sai da obra. A trilha registra a exclusão.", confirmarTexto: "Excluir", perigo: true });
    if (!sim) return;
    try {
      const res = await fetch(`/api/projetos/${projeto.id}/etapas/${e.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.erro ?? "Não foi possível excluir a etapa. Tente de novo.", "erro"); return; }
      toast("Etapa excluída."); router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }

  const quem = (e: EtapaTela) => e.tecnicoNome ?? (e.equipeNome ? rotuloEquipe(e.equipeNome) :"Sem técnico ou equipe");
  const qtd = (e: EtapaTela) => (e.quantidadePrevista === null ? null : `${numTexto(e.quantidadePrevista)}${e.unidadeQuantidade ? ` ${e.unidadeQuantidade}` : ""}`);

  return (
    <div className="space-y-3" data-aba-etapas>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className={cn("text-sm", etapas.length && soma !== 100 ? "text-atencao-texto" : "text-ink-muted")} data-soma-pesos={soma}>
          {etapas.length ? `${etapas.length} ${etapas.length === 1 ? "etapa" : "etapas"} · soma dos pesos ${textoPercentual(soma)}` : "Nenhuma etapa"}
        </p>
        {podeEditar && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button onClick={() => setEditando("nova")} className="flex-1 sm:flex-none" data-nova-etapa><Plus className="w-4 h-4" aria-hidden /> Nova etapa</Button>
            <MenuAcoes rotulo="Modelos de etapas" dadosGatilho={{ "data-menu-modelos": "" }}
              classeGatilho="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt font-medium"
              gatilho={<>Modelos <ChevronDown className="w-4 h-4" aria-hidden /></>}>
              {(fechar) => (
                <>
                  <ItemMenu id="aplicar-modelo" icone={Layers} onClick={() => { fechar(); setAplicando(true); }}>Aplicar modelo</ItemMenu>
                  <ItemMenu id="salvar-modelo" icone={Save} desabilitado={!etapas.length} motivo={etapas.length ? null : "A obra ainda não tem etapas."} onClick={() => { fechar(); setSalvandoModelo(true); }}>Salvar como modelo</ItemMenu>
                </>
              )}
            </MenuAcoes>
          </div>
        )}
      </div>

      {!etapas.length ? (
        <div className="card"><PrimeiraVez frase="Nenhuma etapa cadastrada." texto={podeEditar ? "Crie a primeira etapa ou aplique um modelo." : undefined} data-etapas-vazio /></div>
      ) : (
        <ol className="card divide-y divide-surface-border" data-lista-etapas>
          {etapas.map((e, i) => (
            <li key={e.id} className="p-3 sm:p-4 grid grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_200px_auto] gap-x-3 gap-y-2 items-start" data-etapa={e.id}>
              <span className="w-7 h-7 rounded-full bg-surface-alt text-xs font-semibold text-ink-muted flex items-center justify-center tabular-nums">{i + 1}</span>
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold text-ink break-words" data-etapa-nome>{e.nome} <span className="font-normal text-ink-muted">· peso {textoPercentual(e.peso)}</span></p>
                <p className="text-xs text-ink-muted">
                  {e.dataInicio || e.dataFim ? `${dataBR(e.dataInicio)} a ${dataBR(e.dataFim)}` : "Sem período"} · {quem(e)}
                  {e.tipoOsNome && ` · ${e.tipoOsNome}`} · {LABEL_FREQUENCIA[e.frequenciaOs] ?? e.frequenciaOs}
                </p>
                {qtd(e) && <p className="text-xs text-ink-muted" data-etapa-quantidade>{numTexto(e.execucao.quantidadeExecutada)} de {qtd(e)}</p>}
              </div>
              <div className="col-start-2 sm:col-start-auto">
                <BarraAvanco percentual={e.avanco} />
                {e.origemAvanco === "MANUAL" && <p className="text-[11px] text-ink-muted mt-0.5" data-avanco-manual>Ajustado à mão</p>}
              </div>
              {podeEditar && (
                <div className="col-start-2 sm:col-start-auto flex items-center gap-0.5 -ml-1.5 sm:ml-0">
                  <button type="button" onClick={() => mover(i, -1)} disabled={movendo || i === 0} aria-label={`Subir ${e.nome}`} title="Subir" className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:bg-surface-alt disabled:opacity-30" data-subir><ArrowUp className="w-4 h-4" aria-hidden /></button>
                  <button type="button" onClick={() => mover(i, 1)} disabled={movendo || i === etapas.length - 1} aria-label={`Descer ${e.nome}`} title="Descer" className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:bg-surface-alt disabled:opacity-30" data-descer><ArrowDown className="w-4 h-4" aria-hidden /></button>
                  <button type="button" onClick={() => setRepetindo(e)} aria-label={`Repetir ${e.nome} por andar`} title="Repetir por andar" className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt" data-repetir-etapa-abrir><CopyPlus className="w-4 h-4" aria-hidden /></button>
                  <button type="button" onClick={() => setEditando(e)} aria-label={`Editar ${e.nome}`} title="Editar" className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt" data-editar-etapa><Pencil className="w-4 h-4" aria-hidden /></button>
                  <button type="button" onClick={() => excluir(e)} aria-label={`Excluir ${e.nome}`} title="Excluir" className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-excluir-etapa><Trash2 className="w-4 h-4" aria-hidden /></button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {podeEditar && <EtapaGaveta projetoId={projeto.id} etapa={editando} opcoes={opcoes} onFechar={() => setEditando(null)} />}
      {repetindo && <RepetirEtapa projeto={projeto} etapa={repetindo} onFechar={() => setRepetindo(null)} />}
      {aplicando && <AplicarModelo projeto={projeto} onFechar={() => setAplicando(false)} />}
      {salvandoModelo && <SalvarModelo projetoId={projeto.id} onFechar={() => setSalvandoModelo(false)} />}
    </div>
  );
}

interface EtapaForm {
  nome: string; descricao: string; peso: string; dataInicio: string; dataFim: string; executor: string; tipoOsId: string;
  quantidadePrevista: string; unidadeQuantidade: string; frequenciaOs: Frequencia; valor: string; avancoManual: string; avancoManualMotivo: string;
}
const formDe = (e: EtapaTela | null): EtapaForm => ({
  nome: e?.nome ?? "", descricao: e?.descricao ?? "", peso: e ? numTexto(e.peso) : "", dataInicio: e?.dataInicio ?? "", dataFim: e?.dataFim ?? "",
  executor: e?.tecnicoId ? `t:${e.tecnicoId}` : e?.equipeId ? `e:${e.equipeId}` : "", tipoOsId: e?.tipoOsId ?? "",
  quantidadePrevista: e ? numTexto(e.quantidadePrevista) : "", unidadeQuantidade: e?.unidadeQuantidade ?? "", frequenciaOs: e?.frequenciaOs ?? "UNICA",
  valor: e?.valor === null || e?.valor === undefined ? "" : e.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  avancoManual: e ? numTexto(e.avancoManual) : "", avancoManualMotivo: e?.avancoManualMotivo ?? "",
});

/** A gaveta da etapa (criar e editar): quem executa é UM campo (técnico ou equipe), como no PMOC */
function EtapaGaveta({ projetoId, etapa, opcoes, onFechar }: { projetoId: string; etapa: EtapaTela | "nova" | null; opcoes: OpcoesProjeto; onFechar: () => void }) {
  const router = useRouter();
  const aberto = etapa !== null;
  const existente = etapa && etapa !== "nova" ? etapa : null;
  const [f, setF] = useState<EtapaForm>(formDe(existente));
  const equipes = paraEscolher(opcoes.equipes, existente?.equipeId);
  const tecnicos = paraEscolher(opcoes.tecnicos, existente?.tecnicoId);
  const [alterado, setAlterado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  useEffect(() => { if (aberto) { setF(formDe(existente)); setAlterado(false); erros.limparTudo(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [etapa]);
  const mudar = <K extends keyof EtapaForm>(k: K, v: EtapaForm[K]) => { setF((a) => ({ ...a, [k]: v })); setAlterado(true); };
  // D-23: trocou quem executa? A caixa marcada aplica o novo às OS futuras não iniciadas da etapa (pede OS › Editar)
  const { pode } = usePermissoes();
  const executorSalvo = existente ? formDe(existente).executor : "";
  const exNovo = { tecnicoId: f.executor.startsWith("t:") ? f.executor.slice(2) : "", equipeId: f.executor.startsWith("e:") ? f.executor.slice(2) : "" };
  const nFuturas = useContagemFuturas(aberto && existente && pode("ordens", "editar") && f.executor && f.executor !== executorSalvo
    ? `/api/projetos/${projetoId}/etapas/${existente.id}/executor?tecnicoId=${exNovo.tecnicoId}&equipeId=${exNovo.equipeId}` : null);
  const [aplicarFuturas, setAplicarFuturas] = useState(true);
  useEffect(() => { setAplicarFuturas(true); }, [f.executor]);

  async function salvar() {
    const faltando: ErrosDeCampo = {};
    if (!f.nome.trim()) faltando.nome = "Informe o nome da etapa.";
    const peso = f.peso.trim() ? numeroDigitado(f.peso) : 0;
    if (peso === null || peso < 0 || peso > 100) faltando.peso = MSG_PESO;
    if (f.dataInicio && f.dataFim && f.dataFim < f.dataInicio) faltando.dataFim = MSG_FIM_ANTES;
    const qtd = f.quantidadePrevista.trim() ? numeroDigitado(f.quantidadePrevista) : null;
    if (f.quantidadePrevista.trim() && (qtd === null || qtd <= 0)) faltando.quantidadePrevista = "A quantidade é maior que zero.";
    const valor = f.valor.trim() ? numeroDigitado(f.valor) : null;
    if (f.valor.trim() && (valor === null || valor < 0)) faltando.valor = "Valor inválido.";
    const av = f.avancoManual.trim() ? numeroDigitado(f.avancoManual) : null;
    if (f.avancoManual.trim() && (av === null || av < 0 || av > 100)) faltando.avancoManual = MSG_AVANCO;
    if (av !== null && !f.avancoManualMotivo.trim()) faltando.avancoManualMotivo = MSG_MOTIVO_AVANCO;
    if (!erros.validar(faltando)) return;
    const corpo = {
      nome: f.nome, descricao: f.descricao || null, peso, dataInicio: f.dataInicio || null, dataFim: f.dataFim || null,
      tecnicoId: f.executor.startsWith("t:") ? f.executor.slice(2) : null, equipeId: f.executor.startsWith("e:") ? f.executor.slice(2) : null,
      tipoOsId: f.tipoOsId || null, quantidadePrevista: qtd, unidadeQuantidade: f.unidadeQuantidade || null, frequenciaOs: f.frequenciaOs, valor,
      avancoManual: av, avancoManualMotivo: f.avancoManualMotivo || null,
      ...(nFuturas && aplicarFuturas ? { aplicarNasFuturas: true } : {}),
    };
    setSalvando(true);
    try {
      const res = await fetch(existente ? `/api/projetos/${projetoId}/etapas/${existente.id}` : `/api/projetos/${projetoId}/etapas`, {
        method: existente ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        // Técnico e equipe são um campo só na tela
        if (d?.campos && (d.campos.tecnicoId || d.campos.equipeId)) d.campos.executor = d.campos.tecnicoId ?? d.campos.equipeId ?? MSG_TECNICO_E_EQUIPE;
        erros.erroDaApi(d ?? {}, "Não foi possível salvar a etapa. Tente de novo."); return;
      }
      toast(existente ? (d?.mudou === false ? "Nada mudou." : `Etapa salva.${d?.osExecutor ?? ""}`) : "Etapa criada.");
      onFechar(); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <Drawer aberto={aberto} onFechar={onFechar} alteracoesNaoSalvas={alterado} titulo={existente ? "Editar etapa" : "Nova etapa"}
        rodape={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onFechar}>Cancelar</Button><Button onClick={salvar} loading={salvando} data-salvar-etapa>Salvar</Button></div>}>
        <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="space-y-4" data-gaveta-etapa>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Nome" required name="nome">
            <Input value={f.nome} onChange={(e) => mudar("nome", e.target.value)} maxLength={120} placeholder="Ex.: Rede frigorígena" data-campo-nome-etapa />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Peso (%)" name="peso">
              <Input inputMode="decimal" value={f.peso} onChange={(e) => mudar("peso", e.target.value.replace(/[^\d.,]/g, ""))} placeholder="0" data-campo-peso />
            </FormField>
            <FormField label="Gerar OS" name="frequenciaOs">
              <Select value={f.frequenciaOs} onChange={(e) => mudar("frequenciaOs", e.target.value as Frequencia)} aria-label="Como gerar as OS da etapa" data-campo-frequencia>
                {FREQUENCIAS.map((x) => <option key={x} value={x}>{LABEL_FREQUENCIA[x]}</option>)}
              </Select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Início" name="dataInicio" formato="data"><InputData value={f.dataInicio} onChange={(v) => mudar("dataInicio", v)} aria-label="Início da etapa" /></FormField>
            <FormField label="Fim" name="dataFim" formato="data"><InputData value={f.dataFim} onChange={(v) => mudar("dataFim", v)} aria-label="Fim da etapa" /></FormField>
          </div>
          <FormField label="Quem executa" name="executor">
            <Select value={f.executor} onChange={(e) => mudar("executor", e.target.value)} aria-label="Técnico ou equipe" data-campo-executor>
              <option value="">Ninguém definido</option>
              {equipes.length > 0 && <optgroup label="Equipes">{equipes.map((x) => <option key={x.id} value={`e:${x.id}`}>{nomeComSituacao(x, true)}</option>)}</optgroup>}
              {tecnicos.length > 0 && <optgroup label="Técnicos">{tecnicos.map((x) => <option key={x.id} value={`t:${x.id}`}>{nomeComSituacao(x)}</option>)}</optgroup>}
            </Select>
            <CaixaOsFuturas id="executor-etapa" n={nFuturas} marcado={aplicarFuturas} onChange={setAplicarFuturas} texto={textoAplicarExecutor}
              detalhe="Só as que estão com o executor anterior ou sem ninguém." />
          </FormField>
          <FormField label="Tipo de OS" name="tipoOsId">
            <Select value={f.tipoOsId} onChange={(e) => mudar("tipoOsId", e.target.value)} aria-label="Tipo de OS" data-campo-tipo-os>
              <option value="">Não definido</option>
              {paraEscolher(opcoes.tiposOs, existente?.tipoOsId).map((t) => <option key={t.id} value={t.id}>{nomeComSituacao(t)}</option>)}
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Quantidade prevista" name="quantidadePrevista">
              <Input inputMode="decimal" value={f.quantidadePrevista} onChange={(e) => mudar("quantidadePrevista", e.target.value.replace(/[^\d.,]/g, ""))} placeholder="Opcional" data-campo-quantidade />
            </FormField>
            <FormField label="Unidade" name="unidadeQuantidade">
              <Input value={f.unidadeQuantidade} onChange={(e) => mudar("unidadeQuantidade", e.target.value)} maxLength={30} placeholder="Ex.: aparelhos" disabled={!f.quantidadePrevista.trim()} data-campo-unidade />
            </FormField>
          </div>
          <FormField label="Valor no contrato (R$)" name="valor" formato="valor" hint="Para a obra sem planilha do contrato">
            <Input inputMode="decimal" value={f.valor} onChange={(e) => mudar("valor", e.target.value.replace(/[^\d.,]/g, ""))} placeholder="Opcional" className="sm:max-w-[220px]" data-campo-valor-etapa />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-4">
            <FormField label="Avanço manual (%)" name="avancoManual">
              <Input inputMode="decimal" value={f.avancoManual} onChange={(e) => mudar("avancoManual", e.target.value.replace(/[^\d.,]/g, ""))} placeholder="Calculado" data-campo-avanco-etapa />
            </FormField>
            <FormField label="Motivo do ajuste" required={!!f.avancoManual.trim()} name="avancoManualMotivo">
              <Input value={f.avancoManualMotivo} onChange={(e) => mudar("avancoManualMotivo", e.target.value)} maxLength={500} disabled={!f.avancoManual.trim()} data-campo-motivo-avanco-etapa />
            </FormField>
          </div>
          <FormField label="Descrição" name="descricao">
            <Textarea value={f.descricao} onChange={(e) => mudar("descricao", e.target.value)} rows={2} maxLength={1000} />
          </FormField>
        </form>
      </Drawer>
    </ErrosDoFormulario>
  );
}

function AplicarModelo({ projeto, onFechar }: { projeto: ProjetoTela; onFechar: () => void }) {
  const router = useRouter();
  const [modelos, setModelos] = useState<ModeloTela[] | null>(null);
  const [escolhido, setEscolhido] = useState("");
  const [erro, setErro] = useState("");
  const [aplicando, setAplicando] = useState(false);
  const carregar = () => fetch("/api/projetos/modelos", { cache: "no-store" }).then((r) => r.json()).then((d) => setModelos(d.modelos ?? [])).catch(() => setErro("Sem conexão. Tente de novo."));
  useEffect(() => { void carregar(); }, []);

  async function aplicar() {
    if (!escolhido) { setErro("Escolha o modelo."); return; }
    setAplicando(true); setErro("");
    try {
      const res = await fetch(`/api/projetos/${projeto.id}/modelo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modeloId: escolhido }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível aplicar o modelo. Tente de novo."); return; }
      toast(`${d.criadas} ${d.criadas === 1 ? "etapa criada" : "etapas criadas"}.`);
      onFechar(); router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setAplicando(false); }
  }

  // CE-21: o nome do modelo se edita na própria linha
  const [renomeando, setRenomeando] = useState<{ id: string; nome: string } | null>(null);
  async function renomear() {
    if (!renomeando?.nome.trim()) return;
    const res = await fetch(`/api/projetos/modelos/${renomeando.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: renomeando.nome }) }).catch(() => null);
    if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível salvar o nome.", "erro"); return; }
    toast("Modelo salvo."); setRenomeando(null); void carregar();
  }

  async function excluirModelo(m: ModeloTela) {
    const sim = await confirmar({ titulo: `Excluir o modelo ${m.nome}?`, mensagem: "As obras que já usaram o modelo não mudam.", confirmarTexto: "Excluir", perigo: true });
    if (!sim) return;
    const res = await fetch(`/api/projetos/modelos/${m.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { toast("Não foi possível excluir o modelo. Tente de novo.", "erro"); return; }
    toast("Modelo excluído."); if (escolhido === m.id) setEscolhido(""); void carregar();
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Aplicar modelo de etapas" tamanho="md">
      <div className="space-y-4" data-aplicar-modelo>
        {erro && modelos === null ? <ErroAoCarregar compacto oque="os modelos" motivo={erro} onTentar={() => { setErro(""); void carregar(); }} /> : modelos === null ? <p className="text-sm text-ink-muted">Carregando…</p> : !modelos.length ? (
          <PrimeiraVez compacto frase="Nenhum modelo cadastrado." texto="O modelo sai de uma obra, em Salvar como modelo." data-sem-modelos />
        ) : (
          <ul className="space-y-2" role="radiogroup" aria-label="Modelos">
            {modelos.map((m) => (
              <li key={m.id} className={cn("rounded-lg border p-3 flex items-start gap-3", escolhido === m.id ? "border-acento bg-acento-claro/40" : "border-surface-border")} data-modelo={m.id}>
                {renomeando?.id === m.id ? (
                  <div className="flex flex-1 min-w-0 flex-wrap gap-2" data-renomeando-modelo>
                    <Input value={renomeando.nome} onChange={(e) => setRenomeando({ id: m.id, nome: e.target.value })} maxLength={120} aria-label="Nome do modelo" className="flex-1 min-w-[10rem]" autoFocus />
                    <Button size="sm" onClick={renomear} disabled={!renomeando.nome.trim()}>Salvar</Button>
                    <Button size="sm" variant="secondary" onClick={() => setRenomeando(null)}>Cancelar</Button>
                  </div>
                ) : <>
                <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer">
                  <input type="radio" name="modelo" value={m.id} checked={escolhido === m.id} onChange={() => { setEscolhido(m.id); setErro(""); }} className="mt-1" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink break-words">{m.nome}</span>
                    <span className="block text-xs text-ink-muted">{m.etapas.length} {m.etapas.length === 1 ? "etapa" : "etapas"}{m.duracaoDias ? ` · cerca de ${m.duracaoDias} dias` : ""}</span>
                    <span className="block text-xs text-ink-muted break-words">{m.etapas.map((e) => e.nome).join(" · ")}</span>
                  </span>
                </label>
                <button type="button" onClick={() => setRenomeando({ id: m.id, nome: m.nome })} aria-label={`Editar o nome do modelo ${m.nome}`} title="Editar nome" className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt" data-renomear-modelo><Pencil className="w-4 h-4" aria-hidden /></button>
                <button type="button" onClick={() => excluirModelo(m)} aria-label={`Excluir o modelo ${m.nome}`} title="Excluir modelo" className="p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-excluir-modelo><Trash2 className="w-4 h-4" aria-hidden /></button>
                </>}
              </li>
            ))}
          </ul>
        )}
        {projeto.etapas.length > 0 && escolhido && <p className="text-xs text-ink-muted" data-aviso-depois>As etapas do modelo entram depois das {projeto.etapas.length} atuais.</p>}
        {!projeto.dataInicio && escolhido && <p className="text-xs text-atencao-texto" data-aviso-sem-inicio>A obra não tem início previsto: as etapas entram sem datas.</p>}
        {erro && modelos !== null && <p className="text-sm text-atrasado-texto" role="alert" data-erro-modelo>{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={aplicar} loading={aplicando} disabled={!modelos?.length} data-confirmar-modelo><BookCopy className="w-4 h-4" aria-hidden /> Aplicar</Button>
        </div>
      </div>
    </Modal>
  );
}

function SalvarModelo({ projetoId, onFechar }: { projetoId: string; onFechar: () => void }) {
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();

  async function salvar(substituir = false) {
    if (!erros.validar(nome.trim() ? {} : { nome: "Informe o nome do modelo." })) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/projetos/${projetoId}/modelo`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, descricao: descricao || null, substituir }) });
      const d = await res.json().catch(() => null);
      if (res.status === 409 && d?.campos?.nome === MSG_MODELO_EXISTE && !substituir) {
        const sim = await confirmar({ titulo: "Substituir o modelo?", mensagem: `${MSG_MODELO_EXISTE} As etapas dele serão trocadas pelas desta obra.`, confirmarTexto: "Substituir" });
        if (sim) { setSalvando(false); return salvar(true); }
        erros.erroDaApi(d, MSG_MODELO_EXISTE); return;
      }
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar o modelo. Tente de novo."); return; }
      toast(d.substituiu ? "Modelo substituído." : "Modelo salvo.");
      onFechar();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Salvar como modelo" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-salvar-modelo>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Nome do modelo" required name="nome">
            <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} data-campo-nome-modelo />
          </FormField>
          <FormField label="Descrição" name="descricao">
            <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={2} maxLength={500} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={() => salvar()} loading={salvando} data-confirmar-salvar-modelo>Salvar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
