"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { DICA_SUGESTAO, textoMovidos, textoSugestao, type SugestaoDeEquipe } from "@/lib/equipes/contratos-da-equipe";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { passarContratos } from "@/components/equipes/passar-contratos";

/**
 * Contrato sem equipe: a que mais atendeu o cliente, com o número de visitas, e "Usar" para aceitar com um clique. Com
 * `contratoId`, grava na hora e leva as visitas futuras sem ninguém; com `onEscolher`, só preenche o formulário. Sem os
 * dois (quem não edita), fica a informação.
 */
export function UsarSugestao({ sugestao: s, contratoId, onEscolher, aoUsar }: { sugestao: SugestaoDeEquipe; contratoId?: string; onEscolher?: (equipeId: string) => void; aoUsar?: () => void }) {
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState("");
  async function usar() {
    if (!contratoId) { onEscolher?.(s.equipeId); return; }
    setGravando(true); setErro("");
    try { toast(textoMovidos(await passarContratos([contratoId], s.equipeId, true), s.nome)); aoUsar?.(); }
    catch (e) { setErro(e instanceof TypeError ? "Sem conexão. Tente de novo." : (e as Error).message); } finally { setGravando(false); }
  }
  return (
    <div className="mt-1 text-xs text-ink-muted" data-sugestao-equipe={s.equipeId}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>
          <Sparkles className="mr-1 inline w-3.5 h-3.5 align-text-bottom text-acento" aria-hidden />
          {textoSugestao(s)} <Dica texto={DICA_SUGESTAO} rotulo="Sugestão de equipe" />
        </span>
        {(contratoId || onEscolher) && (
          <button type="button" onClick={() => void usar()} disabled={gravando} aria-label={`Usar a ${s.nome}`} data-usar-sugestao
            className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-primary-300 px-2 font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-60">
            {gravando && <Loader2 className="w-3 h-3 animate-spin" aria-hidden />} Usar
          </button>
        )}
      </div>
      {erro && <span role="alert" className="block text-atrasado-texto">{erro}</span>}
    </div>
  );
}

/** A sugestão do cliente, na ficha e no formulário do contrato sem equipe. Sem histórico, nada aparece */
export function SugestaoDoCliente({ clienteId, contratoId, onEscolher }: { clienteId: string | null | undefined; contratoId?: string; onEscolher?: (equipeId: string) => void }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const podeGravar = pode("equipes", "gerenciar") && pode("contratos", "editar");
  const [r, setR] = useState<{ clienteId: string; sugestao: SugestaoDeEquipe | null }>({ clienteId: "", sugestao: null });
  useEffect(() => {
    if (!clienteId) return;
    let vivo = true;
    fetch(`/api/contratos/equipe-sugerida?clienteId=${encodeURIComponent(clienteId)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null)
      .then((d) => { if (vivo) setR({ clienteId, sugestao: d?.sugestao?.equipeId ? d.sugestao : null }); });
    return () => { vivo = false; };
  }, [clienteId]);
  if (!clienteId || r.clienteId !== clienteId || !r.sugestao) return null;
  return <UsarSugestao sugestao={r.sugestao} contratoId={podeGravar ? contratoId : undefined} onEscolher={onEscolher} aoUsar={() => router.refresh()} />;
}
