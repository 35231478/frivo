"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { AlertCircle, Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { SENHA_MINIMA, problemaSenha } from "@/lib/acesso/senha";
import { RequisitosSenha } from "@/components/auth/requisitos-senha";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";

type Info = { nome: string; email: string; empresa: string; plano: string; diasTeste: number };

/**
 * O link do e-mail de confirmação: a pessoa cria a senha, o Frivo cria a empresa com o teste grátis e ela já entra na
 * Implantação. Link vencido ou usado mostra o motivo e o caminho.
 */
export function ConfirmarCadastro() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [conferindo, setConferindo] = useState(true);
  const [info, setInfo] = useState<Info | null>(null);
  const [erroLink, setErroLink] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();

  useEffect(() => {
    if (!token) { setErroLink("Link inválido. Faça o cadastro de novo."); setConferindo(false); return; }
    fetch(`/api/publico/cadastro/confirmar?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (r.ok) setInfo(d); else setErroLink(d.erro ?? "Link inválido.");
      })
      .catch(() => setErroLink("Sem conexão. Tente de novo."))
      .finally(() => setConferindo(false));
  }, [token]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const problema = problemaSenha(senha);
    if (!erros.validar(problema ? { senha: problema } : senha !== confirmar ? { confirmar: "A confirmação não confere com a senha." } : {})) return;
    setSalvando(true);
    try {
      const r = await fetch("/api/publico/cadastro/confirmar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, senha, confirmar }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível concluir o cadastro."); return; }
      const entrou = await signIn("credentials", { email: d.email ?? "", senha, lembrar: "false", redirect: false }).catch(() => null);
      if (entrou && !entrou.error) { router.push(d.destino ?? "/inicio"); router.refresh(); return; }
      router.push(`/login?senha=definida&email=${encodeURIComponent(d.email ?? "")}`);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  if (conferindo) return <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="h-4 w-4 animate-spin" /> Conferindo o link…</p>;
  if (erroLink) return (
    <div className="space-y-3" data-link-recusado>
      <h1 className="font-display text-xl font-bold text-ink">Confirmar cadastro</h1>
      <p role="alert" className="flex items-center gap-2 rounded-lg border border-atrasado/20 bg-atrasado-claro px-3 py-2.5 text-sm text-atrasado-texto"><AlertCircle className="h-4 w-4 shrink-0" /> {erroLink}</p>
      <div className="flex flex-wrap gap-4 text-sm font-semibold">
        <Link href="/teste-gratis" className="text-acento hover:underline">Fazer o cadastro</Link>
        <Link href="/login" className="text-acento hover:underline">Entrar</Link>
      </div>
    </div>
  );

  return (
    <ErrosDoFormulario valor={erros}>
      <form ref={erros.ref} onSubmit={salvar} className="space-y-5" noValidate data-confirmar-cadastro>
        <div>
          <h1 className="font-display text-xl font-bold text-ink">Criar a senha</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Acesso de <strong className="text-ink">{info?.email}</strong> à {info?.empresa}. Teste grátis do plano {info?.plano} por {info?.diasTeste} dias.
          </p>
        </div>
        <ResumoDeErros className="py-2.5 px-3" />
        <FormField label="Senha" name="senha">
          <div className="relative">
            <Input type={mostrar ? "text" : "password"} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" className="min-h-[44px] pr-12" placeholder={`Pelo menos ${SENHA_MINIMA} caracteres, com letra e número`} />
            <button type="button" onClick={() => setMostrar((v) => !v)} className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center text-ink-subtle" aria-label={mostrar ? "Ocultar senha" : "Mostrar senha"}>
              {mostrar ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <RequisitosSenha senha={senha} className="pt-1" />
        </FormField>
        <FormField label="Confirme a senha" name="confirmar">
          <Input type={mostrar ? "text" : "password"} value={confirmar} onChange={(e) => setConfirmar(e.target.value)} autoComplete="new-password" className="min-h-[44px]" />
        </FormField>
        <button type="submit" disabled={salvando} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-acento py-2.5 font-semibold text-white hover:bg-acento-hover disabled:opacity-60" data-criar-senha>
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Criar senha e entrar
        </button>
      </form>
    </ErrosDoFormulario>
  );
}
