"use client";

import { useEffect, useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { lerResposta } from "@/components/assinatura/documento-para-assinar";
import type { EmitidoDaTela } from "@/components/colaborador/gerar-documento";
import { formatarData } from "@/lib/utils";

/** Enviar para assinar: cria o link do documento (ou mostra o que ainda vale), com copiar e WhatsApp. O app do colaborador passa a mostrar o documento. */
export function EnviarParaAssinar({ emitido, onFechar, onEnviado }: { emitido: Pick<EmitidoDaTela, "id" | "titulo">; onFechar: () => void; onEnviado: (e: EmitidoDaTela) => void }) {
  const [envio, setEnvio] = useState<{ link: string; whatsapp: string | null; documento: EmitidoDaTela } | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    lerResposta<{ link: string; whatsapp: string | null; documento: EmitidoDaTela }>(fetch(`/api/documentos-gerados/${emitido.id}/link`, { method: "POST" })).then((r) => {
      if (!vivo) return;
      if (!r.ok) { setErro(r.erro); return; }
      setEnvio(r.dados);
      onEnviado(r.dados.documento);
    });
    return () => { vivo = false; };
    // Uma vez por abertura: o link é do documento, não da tela
  }, [emitido.id]);

  async function copiar() {
    try { await navigator.clipboard.writeText(envio!.link); toast("Link copiado."); }
    catch { toast("Não foi possível copiar. Selecione o link e copie.", "erro"); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Enviar para assinar">
      <div className="space-y-4" data-enviar-para-assinar>
        <p className="text-sm text-ink-muted"><strong className="text-ink">{emitido.titulo}</strong> também aparece no app do colaborador, em Perfil › Documentos.</p>
        {erro ? <p role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</p>
          : !envio ? <p className="text-sm text-ink-muted">Carregando…</p> : (
            <>
              <FormField label="Link do documento" hint={`Válido até ${formatarData(envio.documento.linkExpiraEm)}. O CPF do colaborador é pedido na abertura.`}>
                <Input value={envio.link} readOnly onFocus={(e) => e.target.select()} data-link-para-assinar />
              </FormField>
              <div className="flex flex-col sm:flex-row gap-2 sm:justify-end">
                {envio.whatsapp && (
                  <a href={envio.whatsapp} target="_blank" rel="noopener noreferrer" data-whatsapp-documento
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-surface-border px-4 py-2 text-sm font-medium text-ink hover:bg-surface-alt">
                    <MessageCircle className="w-4 h-4" aria-hidden /> Abrir no WhatsApp
                  </a>
                )}
                <Button type="button" onClick={copiar} data-copiar-link-documento><Copy className="w-4 h-4" aria-hidden /> Copiar o link</Button>
              </div>
            </>
          )}
      </div>
    </Modal>
  );
}
