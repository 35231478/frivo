"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Check, Loader2, MailCheck, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

const ROTA = "/api/publico/confirmar-email";

/** O novo e-mail de login: o link só mostra; quem troca é o botão (o antivírus do e-mail abre links sozinho). */
export function ConfirmarEmailForm() {
  const token = useSearchParams().get("token") ?? "";
  const [dados, setDados] = useState<{ nome: string; email: string; empresa: string } | null>(null);
  const [erro, setErro] = useState("");
  // Sem conexão ou o servidor fora: o link pode estar bom, então a saída é tentar de novo
  const [semResposta, setSemResposta] = useState(false);
  const [ocupado, setOcupado] = useState(true);
  const [confirmado, setConfirmado] = useState("");

  const chamar = useCallback(async (url: string, init?: RequestInit) => {
    setOcupado(true); setErro(""); setSemResposta(false);
    try {
      const r = await fetch(url, init);
      const d = await r.json().catch(() => ({}));
      if (r.ok) return d;
      setErro(r.status >= 500 ? "Não foi possível conferir o link. Tente de novo." : d.erro ?? "Link inválido. Peça a troca de novo ao administrador.");
      setSemResposta(r.status >= 500);
    } catch { setErro("Sem conexão. Tente de novo."); setSemResposta(true); }
    finally { setOcupado(false); }
    return null;
  }, []);
  const conferir = useCallback(async () => setDados(await chamar(`${ROTA}?token=${encodeURIComponent(token)}`)), [chamar, token]);
  useEffect(() => { void conferir(); }, [conferir]);

  async function confirmar() {
    const d = await chamar(ROTA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
    if (d) setConfirmado(d.email);
  }

  if (confirmado) return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold text-ink">E-mail confirmado</h2>
      <p role="status" className="bg-ok-claro border border-ok/20 text-ok-texto text-sm rounded-lg px-3 py-2.5 flex items-start gap-2">
        <MailCheck className="w-4 h-4 shrink-0 mt-0.5" /> <span className="min-w-0"><strong className="block [overflow-wrap:anywhere]">{confirmado}</strong>É o e-mail de acesso a partir de agora. A senha é a mesma.</span>
      </p>
      <Link href="/login" className="text-sm font-semibold text-primary-600 hover:text-primary-700">Ir para o login</Link>
    </div>
  );
  if (!dados && ocupado) return <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Conferindo o link…</p>;
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-ink">Confirmar e-mail</h2>
        {dados && !erro && <p className="text-sm text-ink-muted mt-1">{dados.nome}, este passa a ser o e-mail de acesso ao sistema de {dados.empresa}:</p>}
      </div>
      {dados && !erro && <p className="text-base font-semibold text-ink [overflow-wrap:anywhere]" data-email-novo>{dados.email}</p>}
      {erro && <p role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2.5 flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {erro}</p>}
      {erro
        ? semResposta
          ? <Button type="button" variant="secondary" loading={ocupado} onClick={() => void (dados ? confirmar() : conferir())}><RefreshCw className="w-4 h-4" /> Tentar de novo</Button>
          : <Link href="/login" className="text-sm font-semibold text-primary-600 hover:text-primary-700">Ir para o login</Link>
        : <Button type="button" className="w-full min-h-[44px]" loading={ocupado} onClick={() => void confirmar()}><Check className="w-4 h-4" /> Confirmar e-mail</Button>}
    </div>
  );
}
