"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { DocumentoParaAssinarTela, lerResposta, type CanalDoDocumento } from "@/components/assinatura/documento-para-assinar";
import { digitos, formatarDocumento } from "@/lib/documento";
import type { DocumentoParaAssinar } from "@/lib/documentos/documentos-server";

/** O link próprio do documento: primeiro o CPF, que vai no corpo de cada chamada e nunca no endereço; depois a leitura. */
export function DocumentoDoLink({ token }: { token: string }) {
  const [cpf, setCpf] = useState("");
  const [doc, setDoc] = useState<DocumentoParaAssinar | null>(null);
  const [erro, setErro] = useState("");
  const [abrindo, setAbrindo] = useState(false);

  const url = `/api/publico/documento/${token}`;
  const opcoes = (corpo: object = {}): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corpo, cpf }) });
  const canal: CanalDoDocumento = {
    ler: () => fetch(url, opcoes()), visto: (p) => fetch(`${url}/visto`, opcoes(p)), assinar: (e) => fetch(`${url}/assinar`, opcoes(e)),
    via: { url: `${url}/pdf`, opcoes: opcoes() },
  };

  async function abrir(e: React.FormEvent) {
    e.preventDefault();
    if (digitos(cpf).length !== 11) { setErro("Informe os 11 números do CPF."); return; }
    setErro(""); setAbrindo(true);
    const r = await lerResposta<DocumentoParaAssinar>(canal.ler());
    if (r.ok) setDoc(r.dados); else setErro(r.erro);
    setAbrindo(false);
  }

  if (doc) return <section className="bg-white rounded-card shadow-card p-4 sm:p-5"><DocumentoParaAssinarTela inicial={doc} canal={canal} /></section>;
  return (
    <form onSubmit={abrir} className="bg-white rounded-card shadow-card p-5 space-y-4" data-conferir-cpf>
      <h1 className="font-display text-xl font-bold text-ink">Documento para assinar</h1>
      <FormField label="CPF" required error={erro || undefined} hint="O mesmo do cadastro na empresa.">
        <Input value={formatarDocumento(cpf)} onChange={(e) => { setCpf(digitos(e.target.value).slice(0, 11)); setErro(""); }} inputMode="numeric" autoComplete="off" data-cpf-documento />
      </FormField>
      <Button type="submit" loading={abrindo} className="w-full justify-center py-3" data-abrir-documento>
        Abrir o documento <ArrowRight className="w-4 h-4" aria-hidden />
      </Button>
    </form>
  );
}
