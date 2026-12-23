"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink, Link2, Mail, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { InputData } from "@/components/ui/input-data";
import { FormField } from "@/components/ui/form-field";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { MSG_PERIODO_RELATORIO, type CanalEnvioRelatorio } from "@/lib/projetos/relatorio";

interface RespostaEnvio { erro?: string; publicUrl?: string; whatsappUrl?: string; mailtoUrl?: string; emailEnviado?: boolean; erroEmail?: string | null; para?: string | null }

/**
 * O RELATÓRIO DA OBRA PARA O CLIENTE (O-5, PR A): o período (opcional), mostrar as medições e o recebido (por obra), ver
 * o PDF como o cliente recebe e enviar por WhatsApp, e-mail ou link (registrado na trilha). Nunca custos.
 * PR B: incluir o diário de obra do período (e as anotações do escritório), escolhido neste envio, não guardado na obra.
 */
export function RelatorioEnvio({ projetoId, onFechar, onEnviado }: { projetoId: string; onFechar: () => void; onEnviado: () => void }) {
  const base = `/api/projetos/${projetoId}/relatorio`;
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [diario, setDiario] = useState(false);
  const [anotacoes, setAnotacoes] = useState(false);
  const [config, setConfig] = useState<{ financeiro: boolean; temLink: boolean } | null>(null);
  const [enviando, setEnviando] = useState<CanalEnvioRelatorio | "financeiro" | "link" | null>(null);
  const erros = useErrosDoFormulario();

  useEffect(() => {
    void fetch(base, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => setConfig(d ?? { financeiro: false, temLink: false })).catch(() => setConfig({ financeiro: false, temLink: false }));
  }, [base]);

  const periodoOk = () => erros.validar(de && ate && ate < de ? { ate: MSG_PERIODO_RELATORIO } : {});
  const opcoesDiario = diario ? { diario: true, anotacoes } : {};
  const qs = new URLSearchParams([
    ...Object.entries({ de, ate }).filter(([, v]) => v),
    ...(diario ? [["diario", "1"], ...(anotacoes ? [["anotacoes", "1"]] : [])] : []),
  ]).toString();

  async function pedir(canal: CanalEnvioRelatorio): Promise<RespostaEnvio | null> {
    if (!periodoOk()) return null;
    setEnviando(canal);
    try {
      const res = await fetch(`${base}/enviar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal, de: de || null, ate: ate || null, ...opcoesDiario }) });
      const d: RespostaEnvio = await res.json().catch(() => ({}));
      if (!res.ok) { erros.erroDaApi(d, "Não foi possível enviar. Tente de novo."); return null; }
      setConfig((c) => (c ? { ...c, temLink: true } : c));
      return d;
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); return null; } finally { setEnviando(null); }
  }
  async function whatsapp() {
    if (!periodoOk()) return;
    const aba = abaPendente();
    const d = await pedir("WHATSAPP");
    if (!d?.whatsappUrl) { aba.fechar(); return; }
    aba.ir(d.whatsappUrl);
    toast(d.para ? `Conversa aberta com ${d.para}.` : "WhatsApp aberto: escolha o contato do cliente.", d.para ? "sucesso" : "info");
    onEnviado();
  }
  async function email() {
    const d = await pedir("EMAIL");
    if (!d) return;
    if (d.emailEnviado) { toast(`E-mail enviado para ${d.para}.`); onEnviado(); return; }
    if (d.erroEmail) { erros.definirGeral(d.erroEmail); erros.focar(); return; }
    if (d.mailtoUrl) window.location.href = d.mailtoUrl;
    onEnviado();
  }
  async function link() {
    const d = await pedir("LINK");
    if (!d?.publicUrl) return;
    try { await navigator.clipboard.writeText(d.publicUrl); toast("Link copiado."); onEnviado(); }
    catch { erros.definirGeral(`Copie o link: ${d.publicUrl}`); }
  }
  async function mudarFinanceiro(v: boolean) {
    setEnviando("financeiro");
    try {
      const res = await fetch(base, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ financeiro: v }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar. Tente de novo."); return; }
      setConfig(d);
    } finally { setEnviando(null); }
  }
  async function novoLink() {
    if (!(await confirmar({ titulo: "Gerar novo link", mensagem: "O link enviado antes deixa de abrir.", confirmarTexto: "Gerar novo link", perigo: true }))) return;
    setEnviando("link");
    try {
      const res = await fetch(base, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ novoLink: true }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível gerar o link. Tente de novo."); return; }
      setConfig(d);
      toast("Novo link gerado.");
    } finally { setEnviando(null); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Relatório para o cliente" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-modal-relatorio>
          {erros.temErros && <ResumoDeErros />}
          <div className="grid grid-cols-2 gap-2">
            <FormField label="De" name="de" valor={de}><InputData value={de} onChange={setDe} aria-label="Início do período" /></FormField>
            <FormField label="Até" name="ate" valor={ate}><InputData value={ate} onChange={setAte} aria-label="Fim do período" /></FormField>
          </div>
          {config && (
            <ToggleSwitch checked={config.financeiro} onChange={mudarFinanceiro} disabled={!!enviando} label="Mostrar medições e recebimentos" />
          )}
          <div data-opcao-diario>
            <ToggleSwitch checked={diario} onChange={(v) => { setDiario(v); if (!v) setAnotacoes(false); }} disabled={!!enviando} label="Incluir o diário de obra do período" />
          </div>
          {diario && (
            <div data-opcao-anotacoes>
              <ToggleSwitch checked={anotacoes} onChange={setAnotacoes} disabled={!!enviando} label="Incluir anotações" />
            </div>
          )}
          <a href={`${base}/pdf${qs ? `?${qs}` : ""}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-acento hover:underline font-medium" data-ver-pdf-relatorio>
            Ver o PDF <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </a>
          <div className="grid gap-2">
            <Button variant="secondary" loading={enviando === "WHATSAPP"} disabled={!!enviando} onClick={whatsapp} data-canal="WHATSAPP"><MessageCircle className="w-4 h-4" aria-hidden /> Enviar por WhatsApp</Button>
            <Button variant="secondary" loading={enviando === "EMAIL"} disabled={!!enviando} onClick={email} data-canal="EMAIL"><Mail className="w-4 h-4" aria-hidden /> Enviar por e-mail</Button>
            <Button variant="secondary" loading={enviando === "LINK"} disabled={!!enviando} onClick={link} data-canal="LINK"><Copy className="w-4 h-4" aria-hidden /> Copiar link</Button>
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-surface-border">
            {config?.temLink ? (
              <Button variant="ghost" size="sm" loading={enviando === "link"} disabled={!!enviando} onClick={novoLink} data-novo-link><Link2 className="w-4 h-4" aria-hidden /> Gerar novo link</Button>
            ) : <span />}
            <Button variant="secondary" onClick={onFechar}>Fechar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
