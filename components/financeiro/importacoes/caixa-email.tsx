"use client";

/**
 * IMPORTAÇÕES › e-mail de entrada: o botão "E-mail" da fila e a janela da caixa da empresa — o endereço para copiar, ligar
 * e desligar, os remetentes autorizados (um por linha: e-mail inteiro ou @dominio) e o último e-mail recusado. Só
 * aparece quando o servidor tem o recebimento configurado (TelaCaixaEmail.ligado) e para quem lança na fila.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Copy, Loader2, Mail, RefreshCw } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { formatarDataHora } from "@/lib/utils";
import type { TelaCaixaEmail } from "@/lib/importacoes/email-server";

const AJUDA_REMETENTES = "Só entra o anexo de quem está nesta lista. Use o e-mail inteiro (ana@contabil.com.br) ou o domínio inteiro (@contabil.com.br). E-mail de outra pessoa é recusado e aparece aqui embaixo.";
const AJUDA_CAIXA = "Encaminhe ou mande para este endereço o PDF, a foto ou o XML da despesa. Cada anexo de até 10 MB vira um documento em Pendentes. O assunto e o texto do e-mail não são lidos.";

export function BotaoCaixaEmail({ inicial }: { inicial: TelaCaixaEmail }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" className="btn-secondary shrink-0 h-9 py-0" onClick={() => setAberto(true)} aria-label="Receber por e-mail" title="Receber por e-mail" data-abrir-caixa-email>
        <Mail className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">E-mail</span>
      </button>
      {aberto && <JanelaCaixaEmail inicial={inicial} fechar={() => setAberto(false)} />}
    </>
  );
}

function JanelaCaixaEmail({ inicial, fechar }: { inicial: TelaCaixaEmail; fechar: () => void }) {
  const router = useRouter();
  const [caixa, setCaixa] = useState(inicial);
  const [ativa, setAtiva] = useState(inicial.endereco ? inicial.ativa : true);
  const [texto, setTexto] = useState(inicial.remetentes.join("\n"));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(trocarEndereco = false) {
    if (trocarEndereco && !(await confirmar({ titulo: "Gerar outro endereço", mensagem: "O endereço atual para de receber na hora. Avise quem manda documentos para ele.", confirmarTexto: "Gerar outro" }))) return;
    setSalvando(true);
    setErro(null);
    try {
      const r = await fetch("/api/contas-pagar/importacoes/email", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativa, remetentes: texto.split(/[\n,;]+/), trocarEndereco }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar agora."); return; }
      setCaixa(d);
      setTexto((d.remetentes ?? []).join("\n"));
      toast(trocarEndereco ? "Endereço novo criado." : "Recebimento por e-mail salvo.");
      router.refresh();
    } finally {
      setSalvando(false);
    }
  }

  async function copiar() {
    if (!caixa.endereco) return;
    try { await navigator.clipboard.writeText(caixa.endereco); toast("Endereço copiado."); } catch { toast("Selecione o endereço e copie.", "info"); }
  }

  return (
    <Modal aberto onFechar={fechar} titulo="Receber por e-mail">
      <div className="space-y-4" data-caixa-email>
        <div className="space-y-1">
          <p className="flex items-center gap-1 text-xs text-ink-muted">Endereço da empresa <Dica texto={AJUDA_CAIXA} rotulo="Endereço da empresa" /></p>
          {caixa.endereco ? (
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-md bg-surface px-3 py-2 text-sm text-ink select-all" data-endereco-caixa>{caixa.endereco}</code>
              <button type="button" className="btn-secondary h-9 shrink-0 py-0" onClick={copiar} data-copiar-endereco><Copy className="w-4 h-4" aria-hidden />Copiar</button>
            </div>
          ) : (
            <p className="text-sm text-ink" data-sem-endereco>O endereço é criado ao salvar.</p>
          )}
        </div>

        <ToggleSwitch checked={ativa} onChange={setAtiva} label="Receber documentos por e-mail" disabled={salvando} />

        <FormField label="Remetentes autorizados" dica={AJUDA_REMETENTES} error={erro ?? undefined}>
          <Textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={"financeiro@fornecedor.com.br\n@contabilidade.com.br"} data-remetentes-caixa />
        </FormField>

        {caixa.ultimaRecusa && (
          <div className="flex items-start gap-2 rounded-md bg-atencao-claro p-3 text-sm text-atencao-texto" role="status" data-ultima-recusa>
            <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" aria-hidden />
            <span>Último e-mail recusado{caixa.ultimaRecusaEm ? ` em ${formatarDataHora(caixa.ultimaRecusaEm)}` : ""}: {caixa.ultimaRecusa}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {caixa.endereco && (
            <button type="button" className="btn-ghost mr-auto h-9 py-0 text-sm" onClick={() => salvar(true)} disabled={salvando} data-trocar-endereco>
              <RefreshCw className="w-4 h-4" aria-hidden />Gerar outro endereço
            </button>
          )}
          <button type="button" className="btn-secondary h-9 py-0" onClick={fechar} disabled={salvando}>Fechar</button>
          <button type="button" className="btn-primary h-9 py-0" onClick={() => salvar()} disabled={salvando} data-salvar-caixa>
            {salvando && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}Salvar
          </button>
        </div>
      </div>
    </Modal>
  );
}
