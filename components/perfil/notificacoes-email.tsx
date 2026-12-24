"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface TipoEmailTela { id: string; rotulo: string; dica: string; ligado: boolean }

/**
 * Meu perfil › Preferências › E-mails: liga/desliga cada aviso da equipe que chega no e-mail da pessoa
 * (lib/notificacoes-email). Grava na hora, como as notificações do aparelho; falhou, volta como estava.
 */
export function NotificacoesEmail({ endpoint = "/api/perfil/notificacoes-email", vazio = "Seu perfil de acesso não recebe avisos por e-mail." }: {
  /** Os avisos de outra pessoa (Usuários › Editar); sem isto, os de quem está na tela */
  endpoint?: string; vazio?: string;
} = {}) {
  const [tipos, setTipos] = useState<TipoEmailTela[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let vivo = true;
    fetch(endpoint).then((r) => (r.ok ? r.json() : Promise.reject())).then((d: TipoEmailTela[]) => { if (vivo) setTipos(d); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [endpoint, tentativa]);

  async function trocar(id: string, ligado: boolean) {
    setTipos((ts) => ts?.map((t) => (t.id === id ? { ...t, ligado } : t)) ?? ts);
    const r = await fetch(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [id]: ligado }) }).catch(() => null);
    if (!r?.ok) { setTipos((ts) => ts?.map((t) => (t.id === id ? { ...t, ligado: !ligado } : t)) ?? ts); toast("Não foi possível salvar a preferência. Tente de novo.", "erro"); }
  }

  if (erro) return <ErroAoCarregar compacto oque="os avisos por e-mail" onTentar={() => { setErro(false); setTentativa((n) => n + 1); }} data-email-erro />;
  if (!tipos) return <p className="text-sm text-ink-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>;
  if (!tipos.length) return <PrimeiraVez compacto frase={vazio} data-email-vazio />;
  return (
    <div className="divide-y divide-surface-border" data-tipos-email>
      {tipos.map((t) => (
        <div key={t.id} data-tipo-email={t.id}>
          <ToggleSwitch checked={t.ligado} onChange={(v) => void trocar(t.id, v)} label={t.rotulo} dica={t.dica} />
        </div>
      ))}
    </div>
  );
}
