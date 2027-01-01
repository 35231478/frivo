"use client";

import { useEffect, useState } from "react";
import { ChevronRight, History } from "lucide-react";
import { ABERTO, aoMudar, guardadasDe, type JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";

/**
 * O Serviço já feito que ficou no celular sem virar OS (sem sinal para montar o cartão, ou o app fechou no meio): uma
 * linha no Meu dia até ser conferido ou excluído. Sem ela, só quem abrisse a tela de novo lembrava do registro.
 */
export function JaFeitosPorConferir({ usuarioId }: { usuarioId: string }) {
  const [lista, setLista] = useState<JaFeitaGuardada[]>([]);
  useEffect(() => {
    let vivo = true;
    const ler = () => void guardadasDe(usuarioId).then((l) => { if (vivo) setLista(l.filter((g) => !g.enviada && (!g.confirmadaEm || g.erro))); });
    ler();
    const parar = aoMudar(ler);
    return () => { vivo = false; parar(); };
  }, [usuarioId]);
  if (!lista.length) return null;
  const abrir = () => { if (lista.length === 1) try { sessionStorage.setItem(ABERTO, lista[0].chave); } catch { /* sem armazenamento */ } };
  return (
    <a href="/tecnico/ja-feita" onClick={abrir} data-ja-feitos-por-conferir={lista.length}
      className="flex min-h-[56px] items-center gap-3 rounded-card border border-surface-border bg-white px-4 py-3 active:bg-surface-alt touch-target">
      <History className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block font-semibold text-ink">{lista.length === 1 ? "Serviço já feito" : `${lista.length} serviços já feitos`}</span>
        <span className="block text-sm text-ink-muted">Falta conferir</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-ink-subtle" aria-hidden />
    </a>
  );
}
