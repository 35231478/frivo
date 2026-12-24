"use client";

import { useState } from "react";
import { Loader2, Newspaper } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

type Estado = { fase: "carregando" } | { fase: "pronto"; linhas: string[] } | { fase: "aviso"; texto: string } | { fase: "erro" };

/**
 * No celular, o resumo do dia a um toque do Painel: as mesmas linhas do resumo da manhã (Meu perfil › Preferências),
 * lidas na hora. Só lê: ligar o envio e escolher o canal continuam em Preferências. No computador não aparece.
 */
export function ResumoDeHoje() {
  const [aberto, setAberto] = useState(false);
  const [estado, setEstado] = useState<Estado>({ fase: "carregando" });

  async function carregar() {
    setEstado({ fase: "carregando" });
    try {
      const r = await fetch("/api/perfil/resumo-manha", { cache: "no-store" });
      const d = await r.json().catch(() => null) as { disponivel?: boolean; previa?: string[] | null } | null;
      if (!r.ok || !d) { setEstado({ fase: "erro" }); return; }
      setEstado(d.disponivel && d.previa?.length ? { fase: "pronto", linhas: d.previa } : { fase: "aviso", texto: "Resumo não disponível para este perfil." });
    } catch { setEstado({ fase: "erro" }); }
  }

  return (
    <>
      <button type="button" onClick={() => { setAberto(true); void carregar(); }} data-resumo-de-hoje
        className="lg:hidden inline-flex items-center gap-2 min-h-11 px-3 rounded-lg border border-surface-border bg-white text-sm font-medium text-ink">
        <Newspaper className="w-4 h-4" aria-hidden /> Resumo de hoje
      </button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Resumo de hoje" tamanho="sm">
        {estado.fase === "carregando" ? (
          <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-ink-subtle" aria-label="Carregando" /></div>
        ) : estado.fase === "erro" ? (
          <div className="space-y-3" data-resumo-erro-hoje>
            <p role="alert" className="text-sm text-atrasado-texto">Não foi possível carregar o resumo. Tente de novo.</p>
            <Button variant="secondary" onClick={() => void carregar()}>Tentar de novo</Button>
          </div>
        ) : estado.fase === "aviso" ? (
          <p className="text-sm text-ink-muted">{estado.texto}</p>
        ) : (
          <div className="space-y-2" data-linhas-resumo-hoje>
            {estado.linhas.map((l, i) => <p key={i} className={i === 0 ? "text-sm font-semibold text-ink" : "text-sm text-ink"}>{l}</p>)}
          </div>
        )}
      </Modal>
    </>
  );
}
