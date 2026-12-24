"use client";

import { useId, useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { useAssinaturaPreservada } from "@/lib/assinatura-quadro";
import { Button } from "@/components/ui/button";
import { useAtualizarPagina } from "@/components/public/atualizar-pagina";
import { AlertCircle, CheckCircle2, Eraser, PenLine } from "lucide-react";
import { MSG_SEM_CONEXAO, foiRespondido } from "@/lib/publico/ja-respondido";
import { neutro } from "@/lib/ui/tokens";

function mascararCpf(v: string): string {
  const n = v.replace(/\D/g, "").slice(0, 11);
  if (n.length <= 3) return n;
  if (n.length <= 6) return `${n.slice(0, 3)}.${n.slice(3)}`;
  if (n.length <= 9) return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6)}`;
  return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9)}`;
}

/**
 * `documento`: como a tela chama o que se aprova. A página pública da medição diz "medição"; o portal do cliente
 * chama de Fatura (PC-20, docs/vocabulario.md).
 */
export function AprovacaoMedicao({ token, documento = "medicao", nomeSugerido }: {
  token: string; documento?: "medicao" | "fatura";
  /** Contrato público: o fiscal do contrato já vem no nome (quem assina pode trocar) */
  nomeSugerido?: string | null;
}) {
  const nomeDoc = documento === "fatura" ? "fatura" : "medição";
  const { atualizando, mostrarResultado } = useAtualizarPagina();
  const campoId = useId();
  const sigRef = useRef<SignatureCanvas | null>(null);
  useAssinaturaPreservada(sigRef);
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState(nomeSugerido ?? "");
  const [cpf, setCpf] = useState("");
  const [erro, setErro] = useState("");
  const [gravando, setEnviando] = useState(false);
  const enviando = gravando || atualizando; // travado até o resultado estar na tela
  // PC2-03: no portal, a aprovação confirma na própria tela (antes o quadro sumia sem aviso). A página pública segue
  // com o refresh, que mostra a medição aprovada pelo servidor
  const [aprovada, setAprovada] = useState(false);

  async function confirmar() {
    setErro("");
    if (nome.trim().length < 3) return setErro("Informe o nome completo.");
    if (cpf.replace(/\D/g, "").length !== 11) return setErro("CPF inválido: confira os dígitos.");
    if (!sigRef.current || sigRef.current.isEmpty()) return setErro("Assine no quadro para confirmar.");
    const dataUrl = sigRef.current.getCanvas().toDataURL("image/png");

    setEnviando(true);
    try {
      const res = await fetch(`/api/publico/medicoes/${token}/aprovar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.trim(), cpf, assinaturaUrl: dataUrl }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (foiRespondido(err)) { if (documento === "fatura") setAprovada(true); else mostrarResultado(); } // a resposta de antes se perdeu: a página mostra o que vale
        setErro(err.erro ?? "Não foi possível registrar a aprovação. Confira a internet e envie de novo.");
        return;
      }
      if (documento === "fatura") setAprovada(true);
      else mostrarResultado();
    } catch {
      setErro(MSG_SEM_CONEXAO);
    } finally {
      setEnviando(false);
    }
  }

  if (aprovada) {
    return (
      <div role="status" className="bg-ok-claro border border-ok/30 text-ok-texto rounded-card p-4 flex items-start gap-2.5" data-fatura-aprovada>
        <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold">Fatura aprovada</p>
          <p className="text-sm">A aprovação foi registrada com nome, CPF e assinatura.</p>
        </div>
      </div>
    );
  }

  if (!aberto) {
    return (
      <div className="bg-white border border-surface-border rounded-card p-6 text-center shadow-card">
        <h3 className="font-display text-ink text-xl font-bold mb-2">Aprovar esta {nomeDoc}</h3>
        <p className="text-ink-muted text-sm mb-4">A aprovação leva nome, CPF e assinatura de quem aprova.</p>
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="inline-flex items-center gap-2 bg-acento text-white hover:bg-acento-hover font-bold px-6 py-3 rounded-lg transition-colors"
        >
          <PenLine className="w-5 h-5" /> Aprovar {nomeDoc}
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-acento/40 rounded-card p-6 space-y-4 shadow-card">
      {/* PC2-04: no celular o título encostava em "Cancelar" ("aprovaçãoCancelar") */}
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-bold text-ink flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-success-600" /> Confirmar aprovação
        </h3>
        <button type="button" onClick={() => setAberto(false)} className="shrink-0 text-xs text-ink-muted hover:text-ink min-h-[32px] px-1 -mr-1" data-cancelar-aprovacao>Cancelar</button>
      </div>

      {erro && (
        <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {erro}
        </div>
      )}

      <div className="space-y-3">
        <div>
          <label htmlFor={`${campoId}-nome`} className="text-sm font-semibold text-ink">Nome completo</label>
          <input id={`${campoId}-nome`} autoComplete="name"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Como no documento de identidade"
            className="mt-1 w-full bg-white border border-surface-border rounded-lg px-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 transition-all"
            disabled={enviando}
          />
        </div>
        <div>
          <label htmlFor={`${campoId}-cpf`} className="text-sm font-semibold text-ink">CPF</label>
          <input id={`${campoId}-cpf`}
            value={cpf}
            onChange={(e) => setCpf(mascararCpf(e.target.value))}
            placeholder="000.000.000-00"
            inputMode="numeric"
            className="mt-1 w-full bg-white border border-surface-border rounded-lg px-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 transition-all"
            disabled={enviando}
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-semibold text-ink">Assinatura</label>
            <button type="button" onClick={() => sigRef.current?.clear()} className="-my-2 -mr-2 min-h-[44px] px-2 text-sm text-ink-muted hover:text-primary-600 inline-flex items-center gap-1">
              <Eraser className="w-3 h-3" /> Limpar
            </button>
          </div>
          <div className="bg-surface-alt border-2 border-dashed border-surface-border rounded-lg overflow-hidden touch-none">
            <SignatureCanvas ref={sigRef} clearOnResize={false} penColor={neutro.texto} canvasProps={{ className: "w-full h-40 bg-white" }} />
          </div>
          <p className="text-xs text-ink-subtle mt-1">Assine com o dedo ou o mouse.</p>
        </div>
      </div>

      <Button variant="success" onClick={confirmar} loading={enviando} className="w-full justify-center text-base py-3">
        <CheckCircle2 className="w-5 h-5" /> Confirmar aprovação
      </Button>
    </div>
  );
}
