"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2 } from "lucide-react";

/** Grava (ou refaz) a foto do custo de pessoal do mês: o histórico não muda com reajustes futuros. */
export function FecharMes({ competencia, rotulo, jaFechado }: { competencia: string; rotulo: string; jaFechado: boolean }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null); // só erro: o sucesso é toast

  async function fechar() {
    const pergunta = jaFechado
      ? `${rotulo} já foi fechado. Refazer a foto com os dados de agora? A anterior é substituída.`
      : `Fechar ${rotulo}? Grava o custo de cada colaborador neste mês; o histórico não muda depois e os lançamentos do mês (hora extra, bônus, desconto) ficam travados.`;
    if (!(await confirmar({ titulo: "Fechar o mês", mensagem: pergunta, confirmarTexto: "Fechar o mês" }))) return;
    setEnviando(true); setMsg(null);
    try {
      const r = await fetch("/api/folha/fechar-mes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencia }) });
      const d = await r.json().catch(() => ({}));
      // Sucesso é toast (padrão da casa); o erro fica na tela, ao lado do botão
      if (!r.ok) { setMsg({ ok: false, texto: d.erro ?? "Não foi possível fechar o mês." }); return; }
      const n = Number(d.colaboradores ?? 0);
      const comDados = Number(d.comDados ?? n);
      const quantos = n === 1 ? "1 colaborador" : `${n} colaboradores`;
      // quem está sem salário entra na foto com custo zero: os dois números juntos para não parecer erro
      const detalhe = comDados === n ? "" : ` (${comDados} com dados)`;
      toast(`${rotulo} fechado: ${quantos}${detalhe} na foto do mês.`);
      router.refresh();
    } catch {
      setMsg({ ok: false, texto: "Erro de conexão." });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-atrasado" role="alert" data-erro-fechar>{msg.texto}</span>}
      <button type="button" onClick={fechar} disabled={enviando} data-acao="fechar-mes"
        className="btn-primary inline-flex items-center gap-1.5 text-sm disabled:opacity-60">
        {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
        {jaFechado ? "Refazer fechamento" : "Fechar mês"}
      </button>
    </div>
  );
}
