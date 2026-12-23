"use client";

import { useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { Eraser, PenLine, Trash2 } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { formatarDataHora } from "@/lib/utils";
import { neutro } from "@/lib/ui/tokens";
import { exportarAssinatura, useAssinaturaPreservada } from "@/lib/assinatura-quadro";
import { MSG_ASSINATURA_TECNICO } from "@/lib/colaborador/assinatura";

/**
 * Ficha do colaborador › ASSINATURA (R1 "Executado por"). Desenhada uma vez; sai no fim dos relatórios que ele
 * executar. O quadro é o mesmo do aceite do cliente (não se apaga ao girar ou redimensionar; a imagem salva é só a
 * assinatura, recortada). Trocar não muda relatório já concluído: cada relatório guarda a assinatura da época.
 * Sem assinatura, o relatório sai com o nome em letra de rubrica.
 */
export function AssinaturaColaborador({ colaboradorId, inicial, inicialEm = null, podeEditar }: {
  colaboradorId: string;
  inicial: string | null;
  inicialEm?: string | null;
  podeEditar: boolean;
}) {
  const quadro = useRef<SignatureCanvas | null>(null);
  useAssinaturaPreservada(quadro);
  const [atual, setAtual] = useState<{ url: string | null; em: string | null }>({ url: inicial, em: inicialEm });
  const [desenhando, setDesenhando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  async function enviar(metodo: "PUT" | "DELETE", assinatura?: string) {
    setSalvando(true); setErro("");
    try {
      const r = await fetch(`/api/tecnicos/${colaboradorId}/assinatura`, {
        method: metodo, headers: { "Content-Type": "application/json" }, ...(assinatura ? { body: JSON.stringify({ assinatura }) } : {}),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível salvar a assinatura. Tente de novo."); return; }
      setAtual({ url: d?.assinatura ?? null, em: d?.assinaturaEm ?? null });
      setDesenhando(false);
      toast(metodo === "PUT" ? "Assinatura salva. Vale para os próximos relatórios." : "Assinatura excluída. Os próximos relatórios saem com o nome.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  async function excluir() {
    const ok = await confirmar({
      titulo: "Excluir a assinatura?",
      mensagem: "Os próximos relatórios saem com o nome em letra de rubrica. Relatório já concluído não muda.",
      confirmarTexto: "Excluir assinatura", perigo: true,
    });
    if (ok) await enviar("DELETE");
  }

  function salvar() {
    if (!quadro.current || quadro.current.isEmpty()) { setErro(MSG_ASSINATURA_TECNICO); return; }
    void enviar("PUT", exportarAssinatura(quadro.current));
  }

  return (
    <section className="card-padded mt-6" data-assinatura-colaborador>
      <h2 className="card-title mb-4 flex items-center gap-2">
        <PenLine className="w-4 h-4 text-primary-600" aria-hidden /> Assinatura
        <Dica rotulo="Assinatura" texto="Sai no fim dos relatórios deste colaborador, em “Executado por”. Trocar não muda relatório já concluído." />
      </h2>
      {erro && <p role="alert" className="text-sm font-medium text-atrasado mb-3" data-erro-assinatura-colaborador>{erro}</p>}

      {desenhando ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-ink">Assine no quadro</span>
            <button type="button" onClick={() => { quadro.current?.clear(); setErro(""); }} className="text-xs py-1 text-ink-muted hover:text-primary-600 inline-flex items-center gap-1" data-limpar-assinatura-colaborador>
              <Eraser className="w-3 h-3" aria-hidden /> Limpar
            </button>
          </div>
          <div className="bg-surface-alt border-2 border-dashed border-surface-border rounded-lg overflow-hidden touch-none max-w-xl">
            <SignatureCanvas ref={quadro} clearOnResize={false} penColor={neutro.texto} canvasProps={{ className: "w-full h-44 bg-white", "aria-label": "Quadro de assinatura do colaborador" } as React.CanvasHTMLAttributes<HTMLCanvasElement>} />
          </div>
          <div className="flex flex-wrap gap-2 justify-end max-w-xl">
            <Button type="button" variant="secondary" onClick={() => { setDesenhando(false); setErro(""); }} disabled={salvando}>Cancelar</Button>
            <Button type="button" onClick={salvar} loading={salvando} data-salvar-assinatura-colaborador>Salvar assinatura</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-end gap-4">
          {atual.url ? (
            <figure className="text-center" data-assinatura-atual>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={atual.url} alt="Assinatura do colaborador" className="h-16 max-w-[16rem] mx-auto object-contain bg-white" />
              <figcaption className="border-t border-ink/40 pt-1 text-xs text-ink-muted">{atual.em ? `Gravada em ${formatarDataHora(atual.em)}` : "Assinatura cadastrada"}</figcaption>
            </figure>
          ) : (
            <p className="text-sm text-ink-muted" data-sem-assinatura>Sem assinatura. O relatório sai com o nome em letra de rubrica.</p>
          )}
          {podeEditar && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => { setDesenhando(true); setErro(""); }} disabled={salvando} data-desenhar-assinatura-colaborador>
                <PenLine className="w-4 h-4" aria-hidden /> {atual.url ? "Trocar assinatura" : "Desenhar assinatura"}
              </Button>
              {atual.url && (
                <Button type="button" variant="ghost" onClick={() => void excluir()} loading={salvando} data-excluir-assinatura-colaborador>
                  <Trash2 className="w-4 h-4" aria-hidden /> Excluir
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
