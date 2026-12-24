"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, MailCheck, Send } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { Input } from "@/components/ui/input";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { validarFormato } from "@/lib/forms/erros";
import { CHAVE_EMAIL_DA_ENTRADA } from "@/lib/portal/senha-provisoria";

/** "Esqueci minha senha" do portal: a resposta é sempre a mesma (não revela se o e-mail tem acesso). */
export function PortalEsqueciSenhaForm() {
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  // ERRO NO CAMPO: e-mail mal digitado no campo; limite de pedidos/conexão na faixa
  const erros = useErrosDoFormulario();
  const [mensagem, setMensagem] = useState("");

  // O e-mail digitado na entrada vem junto (guardado só nesta aba)
  useEffect(() => {
    try { const e = sessionStorage.getItem(CHAVE_EMAIL_DA_ENTRADA); if (e) setEmail((atual) => atual || e); } catch { /* sem armazenamento */ }
  }, []);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!erros.validar(email.trim() && !validarFormato("email", email) ? {} : { email: "Informe um e-mail válido." })) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/portal/esqueci-senha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível enviar agora. Tente de novo."); return; }
      try { sessionStorage.setItem(CHAVE_EMAIL_DA_ENTRADA, email.trim()); } catch { /* sem armazenamento */ }
      setMensagem(d.mensagem);
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { setEnviando(false); }
  }

  const voltar = (
    <Link href="/portal/login" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-acento hover:underline">
      <ArrowLeft className="w-4 h-4" /> Voltar para a entrada
    </Link>
  );

  if (mensagem) return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink">Confira o e-mail</h2>
      </div>
      <p role="status" className="bg-ok-claro border border-ok/20 text-ok-texto text-sm rounded-lg px-3 py-2.5 flex items-start gap-2">
        <MailCheck className="w-4 h-4 shrink-0 mt-0.5" /> {mensagem}
      </p>
      {voltar}
    </div>
  );

  return (
    <ErrosDoFormulario valor={erros}>
    <form ref={erros.ref} method="post" onSubmit={enviar} className="space-y-5" noValidate>
      <div>
        <h2 className="text-lg font-semibold text-ink">Esqueci minha senha</h2>
        <p className="text-sm text-ink-muted mt-1">O link para criar uma nova senha vai para o e-mail de acesso.</p>
      </div>
      <ResumoDeErros className="py-2.5 px-3" />
      <FormField label="E-mail" name="email" formato="email">
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="seu@email.com" disabled={enviando}
          className="min-h-[44px] disabled:opacity-50" />
      </FormField>
      <button type="submit" disabled={enviando} className="btn-primary w-full min-h-[44px]">
        {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Enviar link
      </button>
      <div className="text-center">{voltar}</div>
    </form>
    </ErrosDoFormulario>
  );
}
