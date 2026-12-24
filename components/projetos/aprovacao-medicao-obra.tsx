"use client";

import { useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { CheckCircle2, Eraser, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAtualizarPagina } from "@/components/public/atualizar-pagina";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { exportarAssinatura, useAssinaturaPreservada } from "@/lib/assinatura-quadro";
import { MSG_ASSINATURA, MSG_MOTIVO_RECUSA, MSG_NOME_APROVACAO } from "@/lib/projetos/medicao";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { neutro } from "@/lib/ui/tokens";

/** O-6: o mesmo bloco responde o aditivo do contrato (outra rota e outros textos) */
export interface RespostaDocumentoObra { api: string; tituloAprovar: string; tituloRecusar: string; botaoAprovar: string; botaoRecusar: string }

/**
 * A resposta do cliente no link da medição da obra: aprovar (nome, documento opcional e a assinatura quando a obra pede)
 * ou recusar com o motivo (a medição volta à empresa). Com `documento`, o mesmo para o aditivo do contrato.
 */
export function AprovacaoMedicaoObra({ token, pedeAssinatura, titulo, documento: doc }: { token: string; pedeAssinatura: boolean; titulo: string; documento?: RespostaDocumentoObra }) {
  const textos = doc ?? {
    api: `/api/publico/obras/medicoes/${token}`, tituloAprovar: `Aprovar a ${titulo.toLowerCase()}`, tituloRecusar: `Recusar a ${titulo.toLowerCase()}`,
    botaoAprovar: "Aprovar medição", botaoRecusar: "Recusar medição",
  };
  const { atualizando, mostrarResultado } = useAtualizarPagina();
  const quadro = useRef<SignatureCanvas | null>(null);
  useAssinaturaPreservada(quadro);
  const [modo, setModo] = useState<"aprovar" | "recusar">("aprovar");
  const [nome, setNome] = useState("");
  const [documento, setDocumento] = useState("");
  const [motivo, setMotivo] = useState("");
  const [gravando, setEnviando] = useState(false);
  const enviando = gravando || atualizando; // travado até o resultado estar na tela
  const erros = useErrosDoFormulario();

  async function enviar() {
    const e: Record<string, string> = {};
    if (modo === "aprovar") {
      if (nome.trim().length < 3) e.nome = MSG_NOME_APROVACAO;
      if (pedeAssinatura && (!quadro.current || quadro.current.isEmpty())) e.assinaturaUrl = MSG_ASSINATURA;
    } else if (motivo.trim().length < 3) e.motivo = MSG_MOTIVO_RECUSA;
    if (!erros.validar(e)) return;
    const corpo = modo === "aprovar"
      ? { nome: nome.trim(), documento: documento.trim() || null, assinaturaUrl: pedeAssinatura && quadro.current ? exportarAssinatura(quadro.current) : null }
      : { nome: nome.trim() || null, motivo: motivo.trim() };
    setEnviando(true);
    try {
      const res = await fetch(`${textos.api}/${modo}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { if (res.status === 409) mostrarResultado(); erros.erroDaApi(d ?? {}, "Não foi possível registrar a resposta. Confira a internet e envie de novo."); return; }
      mostrarResultado();
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { setEnviando(false); }
  }

  return (
    <section className="bg-white rounded-card shadow-card p-4 md:p-6" data-aprovacao-obra>
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">{modo === "aprovar" ? textos.tituloAprovar : textos.tituloRecusar}</h2>
            <div className="inline-flex rounded-lg border border-surface-border overflow-hidden text-sm" role="group" aria-label="Resposta">
              {(["aprovar", "recusar"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={modo === x} onClick={() => { setModo(x); erros.limparTudo(); }} data-resposta={x}
                  className={modo === x ? "px-3 py-1.5 bg-acento text-white" : "px-3 py-1.5 bg-white text-ink hover:bg-surface-alt"}>{x === "aprovar" ? "Aprovar" : "Recusar"}</button>
              ))}
            </div>
          </div>
          {erros.temErros && <ResumoDeErros />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Nome" required={modo === "aprovar"} name="nome">
              <Input value={nome} onChange={(e) => { setNome(e.target.value); erros.limpar("nome"); }} maxLength={120} autoComplete="name" data-link-nome />
            </FormField>
            {modo === "aprovar" && (
              <FormField label="CPF ou cargo" name="documento">
                <Input value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={30} data-campo-documento />
              </FormField>
            )}
          </div>
          {modo === "aprovar" && pedeAssinatura && (
            <FormField label="Assinatura" required name="assinaturaUrl">
              <div>
                <div className="bg-surface-alt border-2 border-dashed border-surface-border rounded-lg overflow-hidden touch-none" data-quadro-assinatura
                  onPointerUp={() => erros.limpar("assinaturaUrl")}>
                  <SignatureCanvas ref={quadro} clearOnResize={false} penColor={neutro.texto} canvasProps={{ className: "w-full h-40 bg-white", "aria-label": "Quadro de assinatura" }} />
                </div>
                <button type="button" onClick={() => quadro.current?.clear()} className="mt-1 text-xs text-ink-muted hover:text-acento inline-flex items-center gap-1"><Eraser className="w-3 h-3" aria-hidden /> Limpar</button>
              </div>
            </FormField>
          )}
          {modo === "recusar" && (
            <FormField label="Motivo da recusa" required name="motivo">
              <Textarea value={motivo} onChange={(e) => { setMotivo(e.target.value); erros.limpar("motivo"); }} rows={3} maxLength={1000} data-campo-motivo-recusa />
            </FormField>
          )}
          <Button variant={modo === "aprovar" ? "success" : "danger"} onClick={enviar} loading={enviando} className="w-full justify-center py-3" data-enviar-resposta>
            {modo === "aprovar" ? <><CheckCircle2 className="w-5 h-5" aria-hidden /> {textos.botaoAprovar}</> : <><Undo2 className="w-5 h-5" aria-hidden /> {textos.botaoRecusar}</>}
          </Button>
        </div>
      </ErrosDoFormulario>
    </section>
  );
}
