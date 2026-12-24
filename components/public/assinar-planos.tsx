"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SignatureCanvas from "react-signature-canvas";
import { Eraser, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useAssinaturaPreservada } from "@/lib/assinatura-quadro";
import { cpfValido } from "@/lib/documento";
import { neutro } from "@/lib/ui/tokens";

/** "52998224725" → "529.982.247-25", enquanto digita */
function mascararCpf(v: string): string {
  const n = v.replace(/\D/g, "").slice(0, 11);
  const [a, b, c, d] = [n.slice(0, 3), n.slice(3, 6), n.slice(6, 9), n.slice(9)];
  return [a, b, c].filter(Boolean).join(".") + (d ? `-${d}` : "");
}

/** A assinatura do cliente em todos os planos da página (nome, CPF e desenho). `versao`: só vale para o que está na tela */
export function AssinarPlanos({ token, versao, planos }: { token: string; versao: string; planos: number }) {
  const router = useRouter();
  const quadro = useRef<SignatureCanvas | null>(null);
  useAssinaturaPreservada(quadro);
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);

  async function assinar() {
    if (ocupado.current) return;
    const faltam: Record<string, string> = {};
    if (nome.trim().length < 3) faltam.nome = "Informe o nome completo.";
    if (!cpfValido(cpf)) faltam.cpf = "Informe um CPF válido.";
    setCampos(faltam); setErro("");
    if (Object.keys(faltam).length) return;
    if (!quadro.current || quadro.current.isEmpty()) { setErro("Falta a assinatura no quadro."); return; }
    ocupado.current = true; setEnviando(true);
    try {
      const r = await fetch(`/api/publico/pmoc-assinatura/${token}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: nome.trim(), cpf, assinaturaUrl: quadro.current.getCanvas().toDataURL("image/png"), versao }),
      });
      if (!r.ok) { setErro((await r.json().catch(() => ({}))).erro ?? "Não foi possível registrar a assinatura. Tente de novo."); return; }
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { ocupado.current = false; setEnviando(false); }
  }

  return (
    <section className="space-y-4 rounded-card border border-surface-border bg-white p-5 shadow-card" data-assinar-planos>
      <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><PenLine className="h-5 w-5 text-acento" aria-hidden /> {planos === 1 ? "Assinar o plano" : `Assinar os ${planos} planos`}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Nome completo" required error={campos.nome}><Input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" data-assinar-nome /></FormField>
        <FormField label="CPF" required error={campos.cpf}><Input value={cpf} onChange={(e) => setCpf(mascararCpf(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" data-assinar-cpf /></FormField>
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-sm font-medium text-ink">Assinatura <span className="text-atrasado">*</span></span>
          <button type="button" onClick={() => quadro.current?.clear()} className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-primary-600"><Eraser className="h-3 w-3" aria-hidden /> Limpar</button>
        </div>
        <div className="touch-none overflow-hidden rounded-lg border-2 border-dashed border-surface-border bg-white">
          <SignatureCanvas ref={quadro} clearOnResize={false} penColor={neutro.texto} canvasProps={{ className: "h-40 w-full bg-white", "aria-label": "Quadro da assinatura" }} />
        </div>
      </div>
      {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-assinar>{erro}</p>}
      <p className="text-xs text-ink-muted" data-aviso-registro>Ficam registrados o nome, o CPF, a data e a hora e o endereço IP.</p>
      <Button type="button" variant="primary" loading={enviando} onClick={() => void assinar()} className="w-full justify-center" data-confirmar-assinatura>Assinar</Button>
    </section>
  );
}
