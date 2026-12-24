"use client";

import { confirmar } from "@/components/ui/avisos";
import { useEffect, useState } from "react";
import { Ban, Check, Copy, ExternalLink, FileText, RefreshCw } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { copiarTexto } from "@/lib/ui/copiar";

const CONFIRMAR_NOVO =
  "Gerar um novo link para este relatório?\n\nO link atual e os links já enviados param de abrir na hora. Quem já recebeu vai precisar do novo.";
const CONFIRMAR_CANCELAR =
  "Cancelar o link deste relatório?\n\nO link atual e os links já enviados param de abrir. Para mandar de novo, gere um novo link ou reenvie.";

/**
 * Ações do relatório público de uma atividade: abrir, copiar o link curto (/r/<código>), gerar um novo link e
 * cancelar o link (os dois trocam o token; o anterior passa a dar 404). Novo link e cancelar exigem OS › Enviar
 * relatório ao cliente (leva 05/12, R2; antes, OS › Editar).
 */
export function LinkRelatorioAtividade({
  osId, atividadeId, link, linkCurto, onNovoLink,
}: {
  osId: string; atividadeId: string; link: string;
  /** O link curto de copiar já existente (null: é criado no primeiro "Copiar link") */
  linkCurto?: string | null;
  onNovoLink: (link: string) => void;
}) {
  const { pode } = usePermissoes();
  const [copiado, setCopiado] = useState(false);
  const [gerando, setGerando] = useState<"novo" | "cancelar" | "copiar" | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [curto, setCurto] = useState<string | null>(linkCurto ?? null);
  // O registro da OS recarregou (envio, cancelamento): vale o link curto que veio dele
  useEffect(() => { if (linkCurto !== undefined) setCurto(linkCurto); }, [linkCurto]);

  function avisarCopiado() {
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  async function copiar() {
    setMsg(null);
    // Já tem o link curto: a cópia começa no clique (o Safari recusa depois de esperar o servidor)
    if (curto) {
      if (await copiarTexto(curto)) avisarCopiado();
      else setMsg({ tipo: "erro", texto: `Não foi possível copiar. Selecione e copie: ${curto}` });
      return;
    }
    setGerando("copiar");
    try {
      const res = await fetch(`/api/ordens/${osId}/atividades/${atividadeId}/link-curto`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || typeof d.link !== "string") { setMsg({ tipo: "erro", texto: d.erro ?? "Não foi possível gerar o link. Tente de novo." }); return; }
      setCurto(d.link);
      if (await copiarTexto(d.link)) avisarCopiado();
      else setMsg({ tipo: "erro", texto: `Não foi possível copiar. Selecione e copie: ${d.link}` });
    } catch {
      setMsg({ tipo: "erro", texto: "Sem conexão. Tente de novo." });
    } finally {
      setGerando(null);
    }
  }

  async function trocar(acao: "novo" | "cancelar") {
    const novo = acao === "novo";
    const ok = await confirmar(novo
      ? { titulo: "Gerar novo link", mensagem: CONFIRMAR_NOVO, perigo: true, confirmarTexto: "Gerar novo link" }
      : { titulo: "Cancelar link", mensagem: CONFIRMAR_CANCELAR, perigo: true, confirmarTexto: "Cancelar link" });
    if (!ok) return;
    setGerando(acao); setMsg(null);
    try {
      const res = await fetch(`/api/ordens/${osId}/atividades/${atividadeId}/link-relatorio`, { method: novo ? "POST" : "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || typeof d.link !== "string") { setMsg({ tipo: "erro", texto: d.erro ?? "Não foi possível trocar o link. Tente de novo." }); return; }
      setCurto(typeof d.linkCurto === "string" ? d.linkCurto : null);
      onNovoLink(d.link);
      setMsg({ tipo: "ok", texto: novo ? "Novo link gerado. O anterior não abre mais." : "Link cancelado. Não abre mais." });
    } catch {
      setMsg({ tipo: "erro", texto: "Sem conexão. Tente de novo." });
    } finally {
      setGerando(null);
    }
  }

  const podeTrocar = pode("ordens", "enviarRelatorio");
  const botao = "inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700 hover:bg-primary-50 px-2.5 py-1.5 rounded-lg disabled:opacity-50";
  return (
    <div className="shrink-0 flex flex-wrap items-center gap-1 -ml-2.5 sm:ml-0 sm:flex-col sm:items-end sm:gap-0.5" data-acoes-relatorio={atividadeId}>
      <a href={link} target="_blank" rel="noopener noreferrer" className={botao} data-ver-relatorio>
        <FileText className="w-3.5 h-3.5" /> Ver relatório <ExternalLink className="w-3 h-3" />
      </a>
      <button type="button" onClick={copiar} disabled={gerando === "copiar"} className={botao} data-copiar-link>
        {copiado ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copiado ? "Link copiado" : "Copiar link"}
      </button>
      {podeTrocar && (
        <>
          <button type="button" onClick={() => trocar("novo")} disabled={!!gerando} className={botao} data-novo-link
            title="Troca o link: o atual para de abrir">
            <RefreshCw className={`w-3.5 h-3.5 ${gerando === "novo" ? "animate-spin" : ""}`} /> Novo link
          </button>
          <button type="button" onClick={() => trocar("cancelar")} disabled={!!gerando} className={botao} data-cancelar-link
            title="O link atual e os enviados param de abrir">
            <Ban className="w-3.5 h-3.5" /> Cancelar link
          </button>
        </>
      )}
      {msg && (
        <p role="status" className={`w-full sm:w-auto px-2.5 sm:px-0 text-[11px] sm:max-w-[14rem] sm:text-right break-all ${msg.tipo === "ok" ? "text-success-700" : "text-atrasado-texto"}`}>{msg.texto}</p>
      )}
    </div>
  );
}
