"use client";

import { confirmar } from "@/components/ui/avisos";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ArrowLeft, QrCode, X, CircleCheck, AlertCircle, Loader2, HardDrive, ListPlus, Lock, ClipboardCheck,
} from "lucide-react";
import { SeletorEquipamentos } from "@/components/os/seletor-equipamentos";
import { ScannerQR } from "@/components/os/scanner-qr";
import { useModulos } from "@/components/providers/modulos-provider";
import { EquipamentoExecucaoCard, type AcoesEquipamento, type CampoTela, type EquipamentoTela } from "@/components/os/execucao-equipamento";
import { FormulariosDaAtividade, type FormularioAtividadeNaTela } from "@/components/os/formularios-atividade";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import { variosLocais } from "@/lib/listagem/em-lotes";
import { ConcluirSemEquipamento } from "@/components/os/concluir-sem-equipamento";
import { ModalConcluirComRetorno, buscarOfertaRetorno, textoRetornoCombinado } from "@/components/retornos/concluir-com-retorno";
import type { OfertaRetorno } from "@/lib/retornos/ao-concluir";
import type { ProximaManutencao } from "@/lib/retornos/regras";
import { MSG_SEM_EQUIPAMENTO, completo, faltasEquipamento, paraPendencia, textoFaltaFormulario, textoFaltas, verificarConclusao, type DispensaEquipamento, type ResultadoConclusao, type StatusItem } from "@/lib/execucao/pendencias";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { rotuloDaOs } from "@/lib/os/rotulo";

interface Props {
  osId: string;
  atividadeId: string;
  titulo: string;
  osNumero: string;
  tipoOs: { id: string; nome: string; cor: string } | null;
}

interface ExecucaoTela {
  atividade: { id: string; titulo: string; status: string };
  os: { id: string; numero: string; status: string; clienteId: string; unidadeId: string | null };
  bloqueada: boolean;
  equipamentos: EquipamentoTela[];
  conclusao: ResultadoConclusao;
  /** Saída da exigência de equipamento (tipo, recorrente, justificada); ausente em retratos antigos */
  dispensaEquipamento?: DispensaEquipamento | null;
  /** Os formulários do tipo de OS (uma vez por atividade); ausente = o tipo não tem */
  formulariosAtividade?: FormularioAtividadeNaTela[];
}
/** `servidor`: recusa do servidor (fica até a próxima tentativa); senão é a conferência da tela, que some quando tudo fica respondido */
type Pendencias = { erro: string; pendencias?: { equipamentoId: string; titulo: string }[]; servidor: boolean };

const RESPOSTA_VAZIA = { status: null, observacao: null, valor: null, unidade: null, audio: false, audioId: null };

/** Recalcula, na tela, o que falta (as MESMAS regras do servidor) depois de cada resposta. */
function recalcular(x: ExecucaoTela): ExecucaoTela {
  const comLocal = variosLocais(x.equipamentos.map((e) => e.equipamento.unidade));
  const equipamentos = x.equipamentos.map((e) => {
    const faltas = faltasEquipamento(paraPendencia(e));
    return { ...e, faltas, completo: completo(faltas) };
  });
  return { ...x, equipamentos, conclusao: verificarConclusao(equipamentos.map((e) => paraPendencia(e, comLocal)), x.dispensaEquipamento ?? null, x.formulariosAtividade) };
}

/**
 * Execução da atividade POR EQUIPAMENTO: cada equipamento atendido tem o seu checklist (do tipo dele),
 * as suas fotos, a sua observação e o seu formulário. Vincula equipamento pelo QR Code ou pela lista
 * da unidade. Cada toque grava na hora, só aquele dado — reabrir nunca apaga nada. "Concluir" só passa
 * com pelo menos 1 equipamento atendido e o checklist dele completo (a tela mostra o que falta).
 */
export function AtividadeExecucao({ osId, atividadeId, titulo, osNumero, tipoOs }: Props) {
  const { tem } = useModulos();
  const temEquipamentos = tem("equipamentos");
  const temQr = tem("qrcodes");
  const base = `/api/ordens/${osId}/atividades/${atividadeId}`;
  const [exec, setExec] = useState<ExecucaoTela | null>(null);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [scanAberto, setScanAberto] = useState(false);
  const [listaAberta, setListaAberta] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [pendencias, setPendencias] = useState<Pendencias | null>(null);
  const [concluindo, setConcluindo] = useState(false);
  const [ofertaRetorno, setOfertaRetorno] = useState<OfertaRetorno | null>(null);
  const [falhou, setFalhou] = useState(false);
  const primeiraCarga = useRef(true);
  // OS grande: 25 cartões por vez, sempre até o aberto (o próximo a atender, o lido pelo QR Code)
  const equips = exec?.equipamentos ?? [];
  const lotes = useLotes(equips.length, "", { garantir: equips.reduce((n, e, i) => (abertos.has(e.equipamento.id) ? i : n), -1) });
  const lotesPendencias = useLotes(exec?.conclusao.pendencias.length ?? 0);
  const comLocal = variosLocais(equips.map((e) => e.equipamento.unidade));

  const carregar = useCallback(async () => {
    setFalhou(false);
    const r = await fetch(`${base}/execucao`).catch(() => null);
    if (!r?.ok) { setFalhou(true); return; }
    const d: ExecucaoTela = await r.json();
    setExec(d);
    if (primeiraCarga.current) {
      primeiraCarga.current = false;
      // Abre o 1º equipamento que ainda tem o que fazer
      const prox = d.equipamentos.find((e) => !e.feito || !e.completo);
      if (prox) setAbertos(new Set([prox.equipamento.id]));
    }
  }, [base]);
  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    if (!mensagem || mensagem.tipo === "erro") return;
    const t = setTimeout(() => setMensagem(null), 3500);
    return () => clearTimeout(t);
  }, [mensagem]);

  /** Altera um equipamento na tela (e recalcula o que falta). */
  const mudarEquip = (equipamentoId: string, f: (e: EquipamentoTela) => EquipamentoTela) =>
    setExec((x) => (x ? recalcular({ ...x, equipamentos: x.equipamentos.map((e) => (e.equipamento.id === equipamentoId ? f(e) : e)) }) : x));

  async function enviar(url: string, init: RequestInit): Promise<any | null> {
    try {
      const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMensagem({ tipo: "erro", texto: d.erro ?? "Não foi possível salvar. Tente de novo." }); return null; }
      return d;
    } catch {
      setMensagem({ tipo: "erro", texto: "Sem conexão: a resposta não foi gravada. Tente de novo." });
      return null;
    }
  }

  function acoesDe(e: EquipamentoTela): AcoesEquipamento {
    const eq = e.equipamento.id;
    const urlEq = `${base}/execucao/equipamentos/${eq}`;
    return {
      async responder(itemId: string, status: StatusItem) {
        const antes = e.respostas[itemId];
        mudarEquip(eq, (x) => ({ ...x, feito: true, respostas: { ...x.respostas, [itemId]: { ...(antes ?? RESPOSTA_VAZIA), status } } }));
        const d = await enviar(`${urlEq}/itens/${itemId}`, { method: "PUT", body: JSON.stringify({ status }) });
        if (!d) mudarEquip(eq, (x) => ({ ...x, feito: e.feito, respostas: { ...x.respostas, [itemId]: antes ?? RESPOSTA_VAZIA } }));
      },
      async tudoOk() {
        const d = await enviar(`${urlEq}/tudo-ok`, { method: "POST", body: JSON.stringify({}) });
        if (d) mudarEquip(eq, (x) => {
          const respostas = { ...x.respostas };
          for (const id of (d.marcados ?? []) as string[]) respostas[id] = { ...(respostas[id] ?? RESPOSTA_VAZIA), status: "OK" };
          return { ...x, feito: d.feito ?? x.feito, respostas };
        });
      },
      async medir(itemId, dados) {
        const d = await enviar(`${urlEq}/itens/${itemId}`, { method: "PUT", body: JSON.stringify(dados) });
        if (d) mudarEquip(eq, (x) => {
          const respostas = { ...x.respostas, [itemId]: { ...(x.respostas[itemId] ?? RESPOSTA_VAZIA), status: d.status, valor: d.valor, unidade: d.unidade } };
          // ΔT recalculado pelo servidor (insuflamento/retorno mudaram)
          for (const c of (d.calculadas ?? []) as { itemId: string; valor: number | null; unidade: string | null; status: StatusItem | null }[]) {
            respostas[c.itemId] = { ...(respostas[c.itemId] ?? RESPOSTA_VAZIA), status: c.status, valor: c.valor, unidade: c.unidade };
          }
          return { ...x, feito: d.feito ?? x.feito, respostas };
        });
      },
      async observarItem(itemId: string, texto: string) {
        const d = await enviar(`${urlEq}/itens/${itemId}`, { method: "PUT", body: JSON.stringify({ observacao: texto }) });
        if (d) mudarEquip(eq, (x) => ({ ...x, feito: d.feito ?? x.feito, respostas: { ...x.respostas, [itemId]: { ...(x.respostas[itemId] ?? RESPOSTA_VAZIA), status: d.status, observacao: d.observacao } } }));
      },
      async adicionarFoto(itemId: string | null, arquivo: File) {
        setMensagem({ tipo: "ok", texto: "Enviando foto…" });
        let dataUrl: string;
        try {
          const { reduzirImagem, FOTO_GALERIA } = await import("@/lib/imagem-cliente");
          dataUrl = (await reduzirImagem(arquivo, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade)).imagem.dataUrl;
        } catch (e) {
          setMensagem({ tipo: "erro", texto: (await import("@/lib/imagem-cliente")).mensagemDaFoto(e, "Não foi possível ler a foto. Envie outra.") }); return;
        }
        const d = await enviar(`${urlEq}/fotos`, { method: "POST", body: JSON.stringify({ dataUrl, itemId }) });
        if (d) { mudarEquip(eq, (x) => ({ ...x, feito: true, fotos: [...x.fotos, { id: d.id, itemId: d.itemId, criadoEm: d.criadoEm }] })); setMensagem({ tipo: "ok", texto: "Foto salva." }); }
      },
      async removerFoto(fotoId: string) {
        if (!(await confirmar({ mensagem: "Excluir esta foto?", perigo: true, confirmarTexto: "Excluir" }))) return;
        const d = await enviar(`${base}/execucao/fotos/${fotoId}`, { method: "DELETE" });
        if (d) mudarEquip(eq, (x) => ({ ...x, fotos: x.fotos.filter((f) => f.id !== fotoId) }));
      },
      async observarEquipamento(texto: string) {
        const d = await enviar(urlEq, { method: "PATCH", body: JSON.stringify({ observacao: texto }) });
        if (d) mudarEquip(eq, (x) => ({ ...x, feito: d.feito, observacao: d.observacao }));
      },
      async marcarAtendido(feito: boolean) {
        const d = await enviar(urlEq, { method: "PATCH", body: JSON.stringify({ feito }) });
        if (d) mudarEquip(eq, (x) => ({ ...x, feito: d.feito }));
      },
      async responderCampo(campo: CampoTela, valor: { resposta?: string | null; arquivoUrl?: string | null }) {
        if (!e.formulario) return;
        const d = await enviar(`${urlEq}/formulario`, { method: "PUT", body: JSON.stringify({ formularioId: e.formulario.id, campoId: campo.id, ...valor }) });
        if (d) mudarEquip(eq, (x) => x.formulario ? ({
          ...x, feito: d.feito ?? x.feito,
          formulario: { ...x.formulario, respostas: { ...x.formulario.respostas, [campo.id]: { resposta: d.resposta, arquivoUrl: d.arquivoUrl } } },
        }) : x);
      },
    };
  }

  /** A resposta do formulário do tipo de OS (sem equipamento) */
  async function responderFormulario(formularioId: string, campoId: string, valor: { resposta?: string | null; arquivoUrl?: string | null }) {
    const d = await enviar(`${base}/execucao/formulario`, { method: "PUT", body: JSON.stringify({ formularioId, campoId, ...valor }) });
    if (d) setExec((x) => (x ? recalcular({
      ...x, formulariosAtividade: x.formulariosAtividade?.map((f) => (f.id === formularioId ? { ...f, respostas: { ...f.respostas, [campoId]: { resposta: d.resposta, arquivoUrl: d.arquivoUrl } } } : f)),
    }) : x));
  }

  async function processarScan(valor: string) {
    const d = await enviar(`${base}/scan`, { method: "POST", body: JSON.stringify({ valor }) });
    if (!d) return;
    setMensagem({ tipo: "ok", texto: d.vinculado ? `${d.nome} vinculado à atividade.` : `${d.nome} marcado como atendido.` });
    setAbertos((a) => new Set(a).add(d.equipamentoId));
    await carregar();
  }

  async function vincular(ids: string[]) {
    const d = await enviar(`${base}/equipamentos`, { method: "POST", body: JSON.stringify({ equipamentoIds: ids }) });
    if (!d) return false;
    setMensagem({ tipo: "ok", texto: ids.length === 1 ? "Equipamento vinculado." : `${ids.length} equipamentos vinculados.` });
    setAbertos((a) => new Set([...a, ids[0]]));
    await carregar();
    return true;
  }

  async function concluir() {
    if (!exec) return;
    setPendencias(null);
    if (!exec.conclusao.ok) { setPendencias({ erro: exec.conclusao.mensagem ?? "Faltam respostas.", pendencias: exec.conclusao.pendencias, servidor: false }); return; }
    const nao = exec.conclusao.naoAtendidos;
    if (nao && !(await confirmar({
      titulo: "Concluir com pendência?",
      mensagem: `${nao === 1 ? "1 equipamento vinculado não foi atendido e vai" : `${nao} equipamentos vinculados não foram atendidos e vão`} como “não atendido” no relatório.`,
      confirmarTexto: "Concluir mesmo assim", cancelarTexto: "Voltar",
    }))) return;
    // RP2: a última atividade em aberto pergunta a próxima manutenção (o servidor decide se pergunta)
    setConcluindo(true);
    const oferta = await buscarOfertaRetorno(osId, atividadeId);
    if (oferta) { setConcluindo(false); setOfertaRetorno(oferta); return; }
    await enviarConclusao(null);
  }

  async function enviarConclusao(proximaManutencao: ProximaManutencao | null) {
    setConcluindo(true);
    try {
      const r = await fetch(base, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CONCLUIDA", ...(proximaManutencao && { proximaManutencao }) }),
      });
      const d = await r.json().catch(() => ({}));
      setOfertaRetorno(null);
      if (!r.ok) { setPendencias({ erro: d.erro ?? "Não foi possível concluir. Tente de novo.", pendencias: d.pendencias, servidor: true }); return; }
      setMensagem(textoRetornoCombinado(d) ?? { tipo: "ok", texto: "Atividade concluída." });
      await carregar();
    } catch {
      setOfertaRetorno(null);
      setMensagem({ tipo: "erro", texto: "Sem conexão: a atividade não foi concluída. Tente de novo." });
    } finally { setConcluindo(false); }
  }

  const resumo = useMemo(() => {
    if (!exec) return null;
    const total = exec.equipamentos.length;
    const atendidos = exec.equipamentos.filter((e) => e.feito).length;
    return { total, atendidos };
  }, [exec]);

  const somenteLeitura = !!exec?.bloqueada;
  return (
    <div className="max-w-2xl mx-auto pb-28" data-execucao>
      <div className="flex items-center gap-3 mb-4">
        <Link href={`/ordens/${osId}`} className="p-2 -ml-2 text-ink-muted hover:text-ink" aria-label="Voltar para a OS"><ArrowLeft className="w-5 h-5" /></Link>
        <div className="min-w-0">
          <p className="text-xs text-ink-muted font-mono" data-numero-os>{rotuloDaOs(osNumero)}</p>
          <h1 className="text-lg font-bold text-ink [overflow-wrap:anywhere]">{titulo}</h1>
        </div>
        {tipoOs && <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted bg-surface-page border border-surface-border px-2 py-0.5 rounded-full whitespace-nowrap"><span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: tipoOs.cor }} aria-hidden />{tipoOs.nome}</span>}
      </div>

      {mensagem && (
        <div role={mensagem.tipo === "erro" ? "alert" : "status"} className={cn("flex items-center gap-2 text-sm rounded-lg px-3 py-2 mb-3 border",
          mensagem.tipo === "ok" ? "bg-ok-claro border-ok/20 text-ok-texto" : "bg-atrasado-claro border-atrasado/20 text-atrasado-texto")} data-mensagem>
          {mensagem.tipo === "ok" ? <CircleCheck className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />} <span className="flex-1">{mensagem.texto}</span>
          {mensagem.tipo === "erro" && <button type="button" onClick={() => setMensagem(null)} aria-label="Fechar"><X className="w-4 h-4" /></button>}
        </div>
      )}

      {!exec ? (
        falhou ? <ErroAoCarregar oque="a execução" onTentar={() => void carregar()} />
        : <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-ink-subtle" /></div>
      ) : (
        <>
          {somenteLeitura && (
            <p className="text-sm bg-surface-page border border-surface-border text-ink rounded-lg px-3 py-2 mb-3 flex items-center gap-2" data-somente-leitura>
              <Lock className="w-4 h-4 shrink-0" /> Atividade {exec.atividade.status === "CANCELADA" ? "cancelada" : "concluída"}: só leitura. Para alterar, reabra a atividade na OS — nada do que foi respondido se perde.
            </p>
          )}

          {/* Campos-ponte: "Ler QR Code" é do módulo QR Codes; "Escolher da lista", do Equipamentos */}
          {!somenteLeitura && (temQr || temEquipamentos) && (
            <div className={cn("grid gap-2 mb-4", temQr && temEquipamentos ? "grid-cols-2" : "grid-cols-1")}>
              {temQr && (
                <Button type="button" onClick={() => setScanAberto(true)} className="justify-center" data-ler-qr>
                  <QrCode className="w-4 h-4" /> Ler QR Code
                </Button>
              )}
              {temEquipamentos && (
                <Button type="button" variant="secondary" onClick={() => setListaAberta(true)} className="justify-center" data-escolher-lista>
                  <ListPlus className="w-4 h-4" /> Escolher da lista
                </Button>
              )}
            </div>
          )}

          <div className="bg-white rounded-card border border-surface-border px-4 py-3 mb-3 flex items-center justify-between gap-3" data-resumo-execucao>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">{resumo!.atendidos} de {resumo!.total} equipamento{resumo!.total === 1 ? "" : "s"} atendido{resumo!.atendidos === 1 ? "" : "s"}</p>
              <p className="text-xs text-ink-muted">
                {exec.conclusao.ok && exec.conclusao.dispensa ? <span data-dispensa-equipamento={exec.conclusao.dispensa.motivo}>{exec.conclusao.dispensa.texto}</span>
                  : exec.conclusao.ok ? "Tudo respondido: pronto para concluir." : exec.conclusao.semEquipamento ? "Nenhum equipamento atendido ainda." : exec.conclusao.pendencias.length ? `${exec.conclusao.pendencias.length} com pendência.` : "Falta responder o formulário."}
              </p>
            </div>
            {exec.conclusao.ok ? <CircleCheck className="w-6 h-6 text-success-600 shrink-0" /> : <ClipboardCheck className="w-6 h-6 text-ink-subtle shrink-0" />}
          </div>

          <FormulariosDaAtividade formularios={exec.formulariosAtividade} somenteLeitura={somenteLeitura} onSalvar={(f, c, v) => void responderFormulario(f, c, v)} />

          {exec.equipamentos.length === 0 ? (
            <PrimeiraVez icone={HardDrive} frase="Nenhum equipamento nesta atividade."
              texto={somenteLeitura ? undefined : exec.conclusao.dispensa ? exec.conclusao.dispensa.texto : "Leia o QR Code do equipamento ou escolha na lista. Para concluir, é preciso ao menos 1 equipamento atendido."} data-sem-equipamentos />
          ) : (
            <div className="space-y-3">
              {exec.equipamentos.slice(0, lotes.mostrados).map((e) => (
                <EquipamentoExecucaoCard key={e.equipamento.id} e={e} comLocal={comLocal} formularioNaAtividade={!!exec.formulariosAtividade?.length} somenteLeitura={somenteLeitura}
                  aberto={abertos.has(e.equipamento.id)}
                  onAlternar={() => setAbertos((a) => { const n = new Set(a); if (n.has(e.equipamento.id)) n.delete(e.equipamento.id); else n.add(e.equipamento.id); return n; })}
                  acoes={acoesDe(e)} />
              ))}
              <VerMaisLote {...lotes} />
            </div>
          )}

          {pendencias && (pendencias.servidor || !exec.conclusao.ok) && (
            <div role="alert" className="mt-4 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto rounded-card px-4 py-3 text-sm space-y-2" data-pendencias>
              <p className="font-semibold flex items-center gap-2"><AlertCircle className="w-4 h-4" /> Falta para concluir</p>
              {!!exec.conclusao.formularios?.length && (
                <ul className="space-y-1.5 list-disc pl-5" data-pendencias-formulario>
                  {exec.conclusao.formularios.map((f) => <li key={f.formularioId} className="first-letter:uppercase">{textoFaltaFormulario(f)}.</li>)}
                </ul>
              )}
              {exec.conclusao.semEquipamento ? (
                <>
                  <p>{exec.conclusao.formularios?.length ? MSG_SEM_EQUIPAMENTO : exec.conclusao.mensagem}</p>
                  <ConcluirSemEquipamento osId={osId} atividadeId={atividadeId}
                    onConcluido={async () => { setPendencias(null); setMensagem({ tipo: "ok", texto: "Atividade concluída sem equipamento." }); await carregar(); }} />
                </>
              ) : (
                <ul className="space-y-1.5 list-disc pl-5">
                  {exec.conclusao.pendencias.slice(0, lotesPendencias.mostrados).map((p) => <li key={p.equipamentoId}><strong>{p.titulo}</strong>: {textoFaltas(p)}.</li>)}
                </ul>
              )}
              {!exec.conclusao.semEquipamento && <VerMaisLote {...lotesPendencias} />}
              {exec.conclusao.ok && <p>{pendencias.erro}</p>}
            </div>
          )}

          {!somenteLeitura && (
            <div className="fixed inset-x-0 z-30 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] bg-white/95 backdrop-blur border-t border-surface-border px-4 py-3 md:static md:bg-transparent md:border-0 md:px-0 md:mt-5" data-barra-concluir>
              <div className="max-w-2xl mx-auto">
                <Button type="button" variant={exec.conclusao.ok ? "success" : "secondary"} onClick={concluir} loading={concluindo} className="w-full justify-center" data-concluir>
                  <CircleCheck className="w-4 h-4" /> Concluir atividade
                </Button>
              </div>
            </div>
          )}

          {listaAberta && <ListaEquipamentos clienteId={exec.os.clienteId} unidadeId={exec.os.unidadeId} jaVinculados={exec.equipamentos.map((e) => e.equipamento.id)}
            onFechar={() => setListaAberta(false)} onVincular={async (ids) => { if (await vincular(ids)) setListaAberta(false); }} />}
        </>
      )}

      {ofertaRetorno && <ModalConcluirComRetorno oferta={ofertaRetorno} concluindo={concluindo}
        onVoltar={() => setOfertaRetorno(null)} onConcluir={(p) => void enviarConclusao(p)} />}
      {scanAberto && <ScannerQR onFechar={() => setScanAberto(false)} onLer={(valor) => { setScanAberto(false); processarScan(valor); }} />}
    </div>
  );
}

// ─────────────────────────────────────────────
// Lista da unidade (vincular equipamento escolhendo)
// ─────────────────────────────────────────────
function ListaEquipamentos({ clienteId, unidadeId, jaVinculados, onFechar, onVincular }: {
  clienteId: string; unidadeId: string | null; jaVinculados: string[]; onFechar: () => void; onVincular: (ids: string[]) => Promise<void>;
}) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [salvando, setSalvando] = useState(false);
  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" data-lista-equipamentos>
      <div className="bg-white w-full sm:max-w-md sm:rounded-card rounded-t-card overflow-hidden max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-surface-linha">
          <span className="text-sm font-semibold text-ink">Equipamentos {unidadeId ? "do local" : "do cliente"}</span>
          <button onClick={onFechar} className="text-ink-muted hover:text-ink" aria-label="Fechar"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <SeletorEquipamentos clienteId={clienteId} unidadeId={unidadeId} excluir={jaVinculados} marcados={marcados} onChange={setMarcados} />
        </div>
        <div className="p-3 border-t border-surface-linha">
          <Button type="button" className="w-full justify-center" disabled={!marcados.size} loading={salvando} data-vincular
            onClick={async () => { setSalvando(true); try { await onVincular([...marcados]); } finally { setSalvando(false); } }}>
            Vincular {marcados.size ? `(${marcados.size})` : ""}
          </Button>
        </div>
      </div>
    </div>
  );
}
