"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { PhoneInput } from "@/components/ui/phone-input";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { API_PERFIL_PORTAL, AJUDA_EMAIL, MSG_DADOS_SALVOS } from "@/lib/portal/perfil";

export interface DadosIniciais { nome: string; cargo: string; telefone: string; whatsapp: string; email: string }

/** PC2-15: os dados do próprio contato (o e-mail, que é o login, só para ver) */
export function PerfilDadosForm({ inicial }: { inicial: DadosIniciais }) {
  const router = useRouter();
  const [nome, setNome] = useState(inicial.nome);
  const [cargo, setCargo] = useState(inicial.cargo);
  const [telefone, setTelefone] = useState(inicial.telefone);
  const [whatsapp, setWhatsapp] = useState(inicial.whatsapp);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const erros = useErrosDoFormulario();

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvo(false);
    if (!erros.validar(nome.trim().length < 3 ? { nome: "Informe o nome." } : {})) return;
    setSalvando(true);
    try {
      const r = await fetch(API_PERFIL_PORTAL, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, cargo, telefone, whatsapp }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível salvar. Tente de novo."); return; }
      setSalvo(true);
      router.refresh();
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <form ref={erros.ref} onSubmit={salvar} className="space-y-4" data-perfil-dados noValidate>
        {erros.temErros && <ResumoDeErros className="py-2.5 px-3" />}
        <FormGrid>
          <FormField label="Nome" required name="nome">
            <Input value={nome} onChange={(e) => { setNome(e.target.value); setSalvo(false); }} autoComplete="name" className="min-h-[44px]" data-perfil-nome />
          </FormField>
          <FormField label="Cargo" name="cargo">
            <Input value={cargo} onChange={(e) => { setCargo(e.target.value); setSalvo(false); }} autoComplete="organization-title" className="min-h-[44px]" data-perfil-cargo />
          </FormField>
        </FormGrid>
        <FormGrid>
          <FormField label="Telefone" name="telefone" formato="telefone">
            <PhoneInput value={telefone} onChange={(e) => { setTelefone(e.target.value); setSalvo(false); }} className="min-h-[44px]" data-perfil-telefone />
          </FormField>
          <FormField label="WhatsApp" name="whatsapp" formato="telefone">
            <PhoneInput value={whatsapp} onChange={(e) => { setWhatsapp(e.target.value); setSalvo(false); }} className="min-h-[44px]" data-perfil-whatsapp />
          </FormField>
        </FormGrid>
        <FormField label="E-mail" hint={AJUDA_EMAIL}>
          <Input type="email" value={inicial.email} readOnly aria-readonly="true" className="min-h-[44px] bg-surface-linha text-ink-muted" data-perfil-email />
        </FormField>
        <div className="flex items-center gap-3 flex-wrap">
          <button type="submit" disabled={salvando} className="btn-primary min-h-[44px]" data-salvar-perfil>
            {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Salvar
          </button>
          {salvo && <p role="status" className="text-sm text-ok-texto" data-perfil-salvo>{MSG_DADOS_SALVOS}</p>}
        </div>
      </form>
    </ErrosDoFormulario>
  );
}
