"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { DICA_COMPLETA, PARTE_COMPLETA, ROTULO_COMPLETA, VALIDADE_COMPLETA_HORAS } from "@/lib/exportacao/segundo-plano-regras";

/**
 * Configurações › Exportar dados › Backup da conta (LGPD; no código, a exportação completa): o que a exportação comum deixa de fora (salário, folha,
 * documentos, anexos e notas). Pede a senha de novo, ou o código da verificação em duas etapas, a cada pedido.
 */
export function ExportacaoCompleta({ confirmarCom, ocupado, aoPedir }: { confirmarCom: "senha" | "codigo"; ocupado: boolean; aoPedir: () => Promise<unknown> }) {
  const [aberto, setAberto] = useState(false);
  const [confirmacao, setConfirmacao] = useState("");
  const [fotos, setFotos] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const erros = useErrosDoFormulario({});
  const porCodigo = confirmarCom === "codigo";

  function fechar() {
    setAberto(false); setConfirmacao("");
    erros.limparTudo();
  }

  async function pedir() {
    if (!erros.validar(!confirmacao.trim() ? { confirmacao: porCodigo ? "Informe o código de verificação." : "Informe a senha." } : {})) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/configuracoes/exportar-dados", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parte: PARTE_COMPLETA, comFotos: fotos, confirmacao }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setConfirmacao(""); erros.erroDaApi(d, "Não foi possível pedir a exportação. Tente de novo."); return; }
      fechar();
      await aoPedir();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
    finally { setEnviando(false); }
  }

  return (
    <div className="card p-4 space-y-4" data-exportacao-completa>
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-acento-claro text-acento">
          <ShieldCheck className="w-5 h-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink flex items-center gap-1">{ROTULO_COMPLETA} <Dica texto={DICA_COMPLETA} rotulo={ROTULO_COMPLETA} /></p>
          <p className="text-xs text-ink-muted mt-0.5">Inclui salário, folha, documentos dos colaboradores, anexos e notas.</p>
        </div>
      </div>
      <button
        type="button" onClick={() => setAberto(true)} disabled={ocupado}
        className="btn-secondary inline-flex items-center justify-center gap-1.5 min-h-[44px] w-full sm:w-auto" data-abrir-completa
      >
        Gerar Backup da conta
      </button>
      <p className="text-xs text-ink-muted">O link vale {VALIDADE_COMPLETA_HORAS} horas. Os outros administradores são avisados.</p>

      <Modal aberto={aberto} onFechar={fechar} titulo="Gerar Backup da conta" tamanho="sm">
        <ErrosDoFormulario valor={erros}>
          <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void pedir(); }} className="space-y-4" data-form-completa>
            <ResumoDeErros className="py-2.5 px-3" />
            <p className="text-sm text-atencao-texto" data-aviso-completa>O arquivo contém dados pessoais e salários. A guarda é de responsabilidade da empresa.</p>
            <label className="flex items-center gap-2 text-sm text-ink min-h-[44px]">
              <input type="checkbox" checked={fotos} onChange={(e) => setFotos(e.target.checked)} disabled={enviando} />
              Com as fotos das OS e dos equipamentos
            </label>
            <FormField label={porCodigo ? "Código de verificação" : "Senha de acesso"} required name="confirmacao">
              {porCodigo ? (
                <Input value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoComplete="one-time-code" autoFocus />
              ) : (
                <Input type="password" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoComplete="current-password" autoFocus />
              )}
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={fechar}>Cancelar</Button>
              <Button type="submit" variant="primary" loading={enviando} data-confirmar-completa>Gerar</Button>
            </div>
          </form>
        </ErrosDoFormulario>
      </Modal>
    </div>
  );
}
