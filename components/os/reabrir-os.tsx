"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { formatarDataHora } from "@/lib/utils";
import {
  EVENTO_ATIVIDADE_REABERTA, MOTIVO_REABRIR_MAX, TEXTO_BLOQUEADO, lerMotivoReabrir, textoDoQueAcontece, type ImpedimentoReabrir,
} from "@/lib/os/reabrir";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

interface Previa {
  atividade: { id: string; titulo: string } | null;
  concluidas: { id: string; titulo: string; concluidaEm: string | null }[];
  impedimentos: ImpedimentoReabrir[];
}

/**
 * REABRIR OS (lib/os/reabrir.ts): a janela do "Reabrir" do menu da OS e do "..." da atividade concluída. Pergunta ao
 * servidor o que seria reaberto e o que impede; com impedimento, mostra o que é e onde resolver, sem o botão; sem,
 * pede o motivo. Pelo menu da OS, com mais de uma atividade concluída, dá para escolher qual (a última vem marcada).
 */
export function ReabrirOs({ osId, atividadeId, aberto, onFechar, onReaberto }: {
  osId: string;
  /** Do "..." da atividade: ela; sem, a última atividade concluída (o menu da OS) */
  atividadeId?: string | null;
  aberto: boolean;
  onFechar: () => void;
  onReaberto?: (r: { atividadeId: string | null; status: string | null }) => void;
}) {
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={atividadeId ? "Reabrir a atividade" : "Reabrir a OS"}>
      {aberto && <Conteudo osId={osId} atividadeFixa={atividadeId ?? null} onFechar={onFechar} onReaberto={onReaberto} />}
    </Modal>
  );
}

function Conteudo({ osId, atividadeFixa, onFechar, onReaberto }: {
  osId: string; atividadeFixa: string | null; onFechar: () => void;
  onReaberto?: (r: { atividadeId: string | null; status: string | null }) => void;
}) {
  const router = useRouter();
  const [escolhida, setEscolhida] = useState<string | null>(atividadeFixa);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    setErroCarga("");
    const q = escolhida ? `?atividadeId=${encodeURIComponent(escolhida)}` : "";
    fetch(`/api/ordens/${osId}/reabrir${q}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) { setErroCarga(d.erro ?? "Não foi possível abrir a reabertura. Tente de novo."); return; }
        setPrevia(d);
        if (!escolhida && d.atividade) setEscolhida(d.atividade.id);
      })
      .catch(() => { if (vivo) setErroCarga("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [osId, escolhida, tentativa]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const lido = lerMotivoReabrir(motivo);
    if (!lido.ok) { setErro(lido.erro); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch(`/api/ordens/${osId}/reabrir`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo: lido.motivo, ...(escolhida && { atividadeId: escolhida }) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (Array.isArray(d.impedimentos) && previa) { setPrevia({ ...previa, impedimentos: d.impedimentos }); return; }
        setErro(d.erro ?? "Não foi possível reabrir. Tente de novo."); return;
      }
      if (d.atividade) window.dispatchEvent(new CustomEvent(EVENTO_ATIVIDADE_REABERTA, { detail: { osId, atividade: d.atividade } }));
      toast(escolhida ? "Atividade reaberta." : "OS reaberta.");
      onReaberto?.({ atividadeId: escolhida, status: d.status ?? null });
      onFechar();
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  if (erroCarga) {
    return (
      <div className="space-y-3">
        <ErroAoCarregar oque="a reabertura" motivo={erroCarga} onTentar={() => setTentativa((n) => n + 1)} data-erro-reabrir />
        <div className="flex justify-end"><Button type="button" variant="secondary" onClick={onFechar}>Fechar</Button></div>
      </div>
    );
  }
  if (!previa) return <p className="text-sm text-ink-muted" data-reabrir-carregando>Conferindo o que a conclusão gerou...</p>;

  const escolha = !atividadeFixa && previa.concluidas.length > 1 && (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-ink">Atividade a reabrir</span>
      <Select value={escolhida ?? ""} onChange={(e) => { setPrevia(null); setEscolhida(e.target.value); }} data-reabrir-atividade>
        {previa.concluidas.map((a) => (
          <option key={a.id} value={a.id}>{a.titulo}{a.concluidaEm ? ` (concluída em ${formatarDataHora(a.concluidaEm)})` : ""}</option>
        ))}
      </Select>
    </label>
  );

  if (previa.impedimentos.length) {
    return (
      <div className="space-y-3" data-reabrir-bloqueado>
        {escolha}
        <p className="text-sm text-ink">{TEXTO_BLOQUEADO}</p>
        <ul className="space-y-2">
          {previa.impedimentos.map((i) => (
            <li key={i.codigo} className="flex gap-2 rounded-lg border border-atencao/40 bg-atencao-claro px-3 py-2" data-impedimento={i.codigo}>
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-atencao-texto" aria-hidden />
              <span className="text-sm">
                <strong className="block font-semibold text-ink">{i.mensagem}</strong>
                <span className="text-ink-muted">{i.onde}</span>
                {i.href && <Link href={i.href} className="ml-1 text-acento hover:underline" data-impedimento-link>Abrir</Link>}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex justify-end"><Button type="button" variant="secondary" onClick={onFechar}>Fechar</Button></div>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-3" data-form-reabrir noValidate>
      {escolha}
      {!escolha && previa.atividade && <p className="text-sm text-ink" data-reabrir-alvo>Atividade: <strong>{previa.atividade.titulo}</strong></p>}
      <p className="text-sm text-ink-muted">{textoDoQueAcontece(!!previa.atividade)}</p>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-ink">Motivo <span className="text-atrasado" aria-hidden="true">*</span></span>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={MOTIVO_REABRIR_MAX} rows={3} required aria-required="true" autoFocus
          aria-invalid={!!erro} placeholder="Ex.: concluída por engano no app, faltam aparelhos" data-motivo-reabrir />
      </label>
      {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-reabrir>{erro}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="submit" loading={salvando} data-confirmar-reabrir>Reabrir</Button>
      </div>
    </form>
  );
}
