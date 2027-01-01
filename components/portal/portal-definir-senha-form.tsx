"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, CheckCircle2, Loader2, Mail } from "lucide-react";
import { REQUISITOS_SENHA, problemaSenha } from "@/lib/acesso/senha";
import { FormField } from "@/components/ui/form-field";
import { CampoSenha } from "@/components/portal/campo-senha";
import { CHAVE_EMAIL_DA_ENTRADA } from "@/lib/portal/senha-provisoria";
import { entrarComASenhaCriada } from "@/app/(portal)/portal/actions";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";

/** Define a nova senha do portal pelo link do e-mail (assinado, 1 hora, uso único). */
export function PortalDefinirSenhaForm({ erroDoLink, podePedirConvite, convite, email }: { erroDoLink?: string; podePedirConvite?: boolean; convite?: { nome: string }; email?: string }) {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [salvando, setSalvando] = useState(false);
  // ERRO NO CAMPO: senha fraca na senha, as duas diferentes na repetição; link vencido/conexão na faixa
  const erros = useErrosDoFormulario();
  const [ok, setOk] = useState(false);
  const [mostrar, setMostrar] = useState(false);
  const alternar = () => setMostrar((v) => !v);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const problema = problemaSenha(senha);
    if (!erros.validar(problema ? { senha: problema } : senha !== confirmar ? { confirmar: "As senhas não são iguais." } : {})) return;
    setSalvando(true);
    let entrou = false;
    try {
      const r = await fetch("/api/portal/definir-senha", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, senha }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível salvar a nova senha. Tente de novo."); return; }
      if (email) try { sessionStorage.setItem(CHAVE_EMAIL_DA_ENTRADA, email); } catch { /* sem armazenamento */ }
      // A senha acabou de ser digitada duas vezes: a entrada vem junto, pela conferência de sempre. Não deu (rede, acesso
      // bloqueado), fica a tela com o botão Entrar
      entrou = !!email && (await entrarComASenhaCriada(email, senha).catch(() => false));
      if (entrou) { router.replace("/portal/dashboard"); router.refresh(); return; }
      setOk(true);
      setTimeout(() => router.push("/portal/login"), 2500);
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { if (!entrou) setSalvando(false); }
  }

  if (podePedirConvite && !ok) return <ConviteVencido token={token} motivo={erroDoLink ?? ""} />;

  // Sem token, ou o link conferido ao abrir não vale (PC-21): o motivo e o caminho para um link novo, sem o formulário
  if ((!token || erroDoLink) && !ok) return (
    <div className="space-y-4" data-link-recusado>
      <p role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2.5">
        {erroDoLink ?? "Link inválido. Peça um novo em “Esqueci minha senha”, na tela de entrada do portal."}
      </p>
      <Link href="/portal/esqueci-senha" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-acento hover:underline"><ArrowLeft className="w-4 h-4" /> Pedir um novo link</Link>
    </div>
  );

  if (ok) return (
    <div className="space-y-4 text-center">
      <CheckCircle2 className="w-10 h-10 text-success-600 mx-auto" />
      <h2 className="text-lg font-semibold text-ink">Senha criada.</h2>
      <p className="text-sm text-ink-muted">{convite ? "A senha já vale." : "A nova senha já vale."}</p>
      <Link href="/portal/login" className="btn-primary w-full min-h-[44px]">Entrar</Link>
    </div>
  );

  return (
    <ErrosDoFormulario valor={erros}>
    <form ref={erros.ref} method="post" onSubmit={salvar} className="space-y-5" noValidate>
      <div>
        {/* O gerenciador de senhas do aparelho guarda a senha com o e-mail certo */}
        {email && <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />}
        <h2 className="text-lg font-semibold text-ink" data-titulo-senha={convite ? "convite" : "recuperacao"}>{convite ? "Criar a senha" : "Criar nova senha"}</h2>
        <p className="text-sm text-ink-muted mt-1">{convite ? `Primeiro acesso de ${primeiroNome(convite.nome)}.` : "Escolha a senha de acesso ao portal."}</p>
        {email && <p className="text-sm text-ink-muted mt-1">E-mail de acesso: <span className="inline-block max-w-full font-medium text-ink [overflow-wrap:anywhere]" data-email-de-acesso>{email}</span></p>}
      </div>
      <ResumoDeErros className="py-2.5 px-3" />
      <FormField label={convite ? "Senha" : "Nova senha"} name="senha">
        <CampoSenha mostrar={mostrar} aoAlternar={alternar} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" disabled={salvando} />
      </FormField>
      <FormField label="Repita a senha" name="confirmar">
        <CampoSenha mostrar={mostrar} aoAlternar={alternar} value={confirmar} onChange={(e) => setConfirmar(e.target.value)} autoComplete="new-password" disabled={salvando} />
      </FormField>
      <ul className="text-xs text-ink-muted space-y-1">
        {REQUISITOS_SENHA.map((r) => (
          <li key={r.texto} className={r.ok(senha) ? "text-success-700" : undefined}>
            <Check className="inline w-3 h-3 mr-1" /> {r.texto}
          </li>
        ))}
      </ul>
      <button type="submit" disabled={salvando} className="btn-primary w-full min-h-[44px]">
        {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {convite ? "Salvar senha" : "Salvar nova senha"}
      </button>
    </form>
    </ErrosDoFormulario>
  );
}

/** O convite venceu ou foi trocado (#607, item c): um toque manda outro para o mesmo e-mail, sem digitar nada */
function ConviteVencido({ token, motivo }: { token: string; motivo: string }) {
  const [pedindo, setPedindo] = useState(false);
  const [enviado, setEnviado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function pedir() {
    setPedindo(true); setErro(null);
    try {
      const r = await fetch("/api/portal/definir-senha/novo-convite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setEnviado(d.mensagem ?? "Novo convite enviado ao mesmo e-mail.");
      else setErro(d.erro ?? "Não foi possível pedir o convite. Tente de novo.");
    } catch { setErro(MSG_SEM_CONEXAO); } finally { setPedindo(false); }
  }

  if (enviado) return (
    <div className="space-y-4 text-center" data-convite-pedido>
      <CheckCircle2 className="w-10 h-10 text-success-600 mx-auto" />
      <p role="status" className="text-sm text-ink">{enviado}</p>
      <Link href="/portal/login" className="btn-secondary w-full min-h-[44px]">Ir para a entrada</Link>
    </div>
  );
  return (
    <div className="space-y-4" data-link-recusado="convite">
      <p role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2.5">{erro ?? motivo}</p>
      <button type="button" onClick={pedir} disabled={pedindo} className="btn-primary w-full min-h-[44px]" data-pedir-convite>
        {pedindo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Pedir novo convite
      </button>
      <Link href="/portal/login" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-acento hover:underline"><ArrowLeft className="w-4 h-4" /> Ir para a entrada</Link>
    </div>
  );
}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] || nome;
}
