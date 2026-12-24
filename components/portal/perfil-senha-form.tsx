"use client";

import { useState } from "react";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { SENHA_MINIMA, problemaSenha } from "@/lib/acesso/senha";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { API_TROCA_PORTAL } from "@/lib/portal/senha-provisoria";
import { MSG_SENHA_TROCADA, textosDaSenha } from "@/lib/portal/perfil";
import { RequisitosSenha } from "@/components/auth/requisitos-senha";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";

const TEXTOS = textosDaSenha(false);

/**
 * PC2-15: trocar a senha pela Minha conta (a mesma rota do 1º acesso; aqui a senha é a "atual"). Deu certo, esta
 * sessão continua e as outras, com a senha antiga, caem.
 */
export function PerfilSenhaForm() {
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [trocada, setTrocada] = useState(false);
  const erros = useErrosDoFormulario();

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setTrocada(false);
    const problema = problemaSenha(nova);
    if (!erros.validar(!atual ? { senhaAtual: TEXTOS.informe }
      : problema ? { novaSenha: problema }
      : nova !== confirmar ? { confirmar: "A confirmação não confere com a nova senha." }
      : nova === atual ? { novaSenha: TEXTOS.diferente } : {})) return;
    setSalvando(true);
    try {
      const r = await fetch(API_TROCA_PORTAL, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senhaAtual: atual, novaSenha: nova, confirmar }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível trocar a senha. Tente de novo."); return; }
      setAtual(""); setNova(""); setConfirmar(""); setTrocada(true);
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { setSalvando(false); }
  }

  const cls = "min-h-[44px]";
  const tipo = mostrar ? "text" : "password";
  return (
    <ErrosDoFormulario valor={erros}>
      <form ref={erros.ref} method="post" onSubmit={salvar} className="space-y-4 max-w-md" data-perfil-senha noValidate>
        {erros.temErros && <ResumoDeErros className="py-2.5 px-3" />}
        <FormField label="Senha atual" name="senhaAtual">
          <Input type={tipo} value={atual} onChange={(e) => { setAtual(e.target.value); setTrocada(false); }} autoComplete="current-password" className={cls} data-senha-atual />
        </FormField>
        <FormField label="Nova senha" name="novaSenha">
          <div className="relative">
            <Input type={tipo} value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" className={`${cls} pr-12`} placeholder={`Pelo menos ${SENHA_MINIMA} caracteres, com letra e número`} data-senha-nova />
            <button type="button" onClick={() => setMostrar((v) => !v)} className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center text-ink-subtle" aria-label={mostrar ? "Ocultar senhas" : "Mostrar senhas"}>
              {mostrar ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <RequisitosSenha senha={nova} className="pt-1" />
        </FormField>
        <FormField label="Confirme a nova senha" name="confirmar">
          <Input type={tipo} value={confirmar} onChange={(e) => setConfirmar(e.target.value)} autoComplete="new-password" className={cls} data-senha-confirmar />
        </FormField>
        <div className="flex items-center gap-3 flex-wrap">
          <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]" data-trocar-senha>
            {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />} Trocar a senha
          </button>
        </div>
        {trocada && <p role="status" className="text-sm text-ok-texto" data-senha-trocada>{MSG_SENHA_TROCADA}</p>}
      </form>
    </ErrosDoFormulario>
  );
}
