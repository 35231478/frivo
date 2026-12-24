"use client";

import { useActionState, useEffect, useRef, type FormEvent } from "react";
import Link from "next/link";
import { portalLogin, type LoginState } from "@/app/(portal)/portal/actions";
import { LogIn } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { validarFormato } from "@/lib/forms/erros";
import { CampoSenha } from "@/components/portal/campo-senha";
import { CHAVE_EMAIL_DA_ENTRADA } from "@/lib/portal/senha-provisoria";

export function PortalLoginForm({ destino = null }: { destino?: string | null }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(portalLogin, {});
  // ERRO NO CAMPO: e-mail mal digitado/senha vazia no campo (antes de enviar); e-mail ou senha errados (o
  // servidor não diz qual, para não revelar se o acesso existe) e o bloqueio ficam na faixa do topo
  const erros = useErrosDoFormulario();
  useEffect(() => { erros.definir({}, state?.erro ?? null); }, [state, erros.definir]);

  // Quem acabou de criar a senha pelo link, ou volta de "Esqueci minha senha", já vê o e-mail (guardado só nesta aba)
  const campoEmail = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      const email = sessionStorage.getItem(CHAVE_EMAIL_DA_ENTRADA);
      if (email && campoEmail.current && !campoEmail.current.value) campoEmail.current.value = email;
    } catch { /* sem armazenamento */ }
  }, []);

  // O e-mail digitado aqui segue para "Esqueci minha senha"
  function levarEmail() {
    const email = campoEmail.current?.value.trim();
    try { if (email) sessionStorage.setItem(CHAVE_EMAIL_DA_ENTRADA, email); } catch { /* sem armazenamento */ }
  }

  function conferir(e: FormEvent<HTMLFormElement>) {
    const dados = new FormData(e.currentTarget);
    const email = String(dados.get("email") ?? "");
    const campos: Record<string, string> = {};
    const fEmail = email.trim() ? validarFormato("email", email) : "Informe o e-mail.";
    if (fEmail) campos.email = fEmail;
    if (!String(dados.get("senha") ?? "")) campos.senha = "Informe a senha.";
    if (!erros.validar(campos)) e.preventDefault();
  }

  return (
    <ErrosDoFormulario valor={erros}>
    <form ref={erros.ref} action={formAction} onSubmit={conferir} className="space-y-4" noValidate>
      {destino && <input type="hidden" name="destino" value={destino} />}
      <ResumoDeErros className="py-2 px-3" />
      <FormField label="E-mail" name="email" formato="email">
        <Input
          // Y12: errou a senha? O e-mail digitado FICA (o action devolve e o reset do form usa o default)
          ref={campoEmail} name="email" type="email" required autoComplete="email" placeholder="seu@email.com"
          defaultValue={state?.email ?? ""} className="min-h-[44px]"
        />
      </FormField>
      <FormField label="Senha" name="senha">
        <CampoSenha name="senha" required autoComplete="current-password" />
      </FormField>
      <button
        type="submit" disabled={pending}
        className="btn-primary w-full min-h-[44px]"
      >
        <LogIn className="w-4 h-4" aria-hidden /> {pending ? "Entrando…" : "Entrar"}
      </button>
      {/* Y13: o cliente travado fora do horário comercial tem saída sozinho */}
      <p className="text-center">
        <Link href="/portal/esqueci-senha" onClick={levarEmail} className="inline-flex min-h-[44px] items-center px-3 text-sm font-medium text-acento hover:underline" data-esqueci-senha>
          Esqueci minha senha
        </Link>
      </p>
    </form>
    </ErrosDoFormulario>
  );
}
