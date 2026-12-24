"use client";

import { useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { CheckCircle2, Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAtualizarPagina } from "@/components/public/atualizar-pagina";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { exportarAssinatura, useAssinaturaPreservada } from "@/lib/assinatura-quadro";
import { MSG_ASSINATURA_TERMO, MSG_NOME_TERMO } from "@/lib/projetos/entrega";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { neutro } from "@/lib/ui/tokens";

/**
 * A assinatura do termo de entrega pelo cliente, no link (O-5, PR C): o nome, o CPF ou cargo (opcional) e a assinatura no
 * quadro (o mesmo da aprovação da medição). Assinado, a obra é entregue.
 */
export function AssinaturaTermo({ token }: { token: string }) {
  const { atualizando, mostrarResultado } = useAtualizarPagina();
  const quadro = useRef<SignatureCanvas | null>(null);
  useAssinaturaPreservada(quadro);
  const [nome, setNome] = useState("");
  const [documento, setDocumento] = useState("");
  const [gravando, setEnviando] = useState(false);
  const enviando = gravando || atualizando; // travado até o resultado estar na tela
  const erros = useErrosDoFormulario();

  async function assinar() {
    const e: Record<string, string> = {};
    if (nome.trim().length < 3) e.nome = MSG_NOME_TERMO;
    if (!quadro.current || quadro.current.isEmpty()) e.assinaturaUrl = MSG_ASSINATURA_TERMO;
    if (!erros.validar(e)) return;
    setEnviando(true);
    try {
      const res = await fetch(`/api/publico/obras/termos/${token}/assinar`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.trim(), documento: documento.trim() || null, assinaturaUrl: exportarAssinatura(quadro.current!) }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { if (res.status === 409) mostrarResultado(); erros.erroDaApi(d ?? {}, "Não foi possível registrar a assinatura. Tente de novo."); return; }
      mostrarResultado();
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { setEnviando(false); }
  }

  return (
    <section className="bg-white rounded-card shadow-card p-4 md:p-6" data-assinatura-termo>
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Assinar o termo de entrega</h2>
          {erros.temErros && <ResumoDeErros />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Nome" required name="nome">
              <Input value={nome} onChange={(e) => { setNome(e.target.value); erros.limpar("nome"); }} maxLength={120} autoComplete="name" data-termo-nome />
            </FormField>
            <FormField label="CPF ou cargo" name="documento">
              <Input value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={30} data-termo-documento />
            </FormField>
          </div>
          <FormField label="Assinatura" required name="assinaturaUrl">
            <div>
              <div className="bg-surface-alt border-2 border-dashed border-surface-border rounded-lg overflow-hidden touch-none" data-quadro-assinatura onPointerUp={() => erros.limpar("assinaturaUrl")}>
                <SignatureCanvas ref={quadro} clearOnResize={false} penColor={neutro.texto} canvasProps={{ className: "w-full h-40 bg-white", "aria-label": "Quadro de assinatura" }} />
              </div>
              <button type="button" onClick={() => quadro.current?.clear()} className="mt-1 text-xs text-ink-muted hover:text-acento inline-flex items-center gap-1"><Eraser className="w-3 h-3" aria-hidden /> Limpar</button>
            </div>
          </FormField>
          <Button variant="success" onClick={assinar} loading={enviando} className="w-full justify-center py-3" data-assinar-termo>
            <CheckCircle2 className="w-5 h-5" aria-hidden /> Assinar e receber a obra
          </Button>
        </div>
      </ErrosDoFormulario>
    </section>
  );
}
