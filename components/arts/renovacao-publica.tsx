"use client";

import { prepararArquivoArt } from "@/lib/arts/arquivo-cliente";
import { numeroArt } from "@/lib/arts/rotulo";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";

/** O formulário do link da renovação (o RT, sem login): o PDF, o número, o início e o término da ART nova */
export function RenovacaoArtPublica({ token, validade }: { token: string; validade: string }) {
  const [numero, setNumero] = useState("");
  const [inicio, setInicio] = useState("");
  const [termino, setTermino] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [pronto, setPronto] = useState<{ numero: string; avisado: boolean } | null>(null);

  async function enviar() {
    setOcupado(true); setErro(""); setErros({});
    const anexo = await prepararArquivoArt(arquivo);
    if (anexo.erro !== undefined) { setOcupado(false); setErros({ arquivo: anexo.erro }); return; }
    const f = new FormData();
    f.set("numero", numero); f.set("inicio", inicio); f.set("termino", termino);
    if (anexo.arquivo) f.set("arquivo", anexo.arquivo);
    const r = await fetch(`/api/publico/arts/${encodeURIComponent(token)}`, { method: "POST", body: f }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setErro(d?.campos && Object.keys(d.campos).length ? "" : d?.erro ?? (r ? "Não foi possível enviar. Tente de novo." : "Sem conexão. Tente de novo.")); setErros(d?.campos ?? {}); return; }
    setPronto({ numero: d.numero, avisado: d.avisado !== false });
  }

  if (pronto) {
    return (
      <div className="card flex items-start gap-3 p-5 text-sm" data-renovacao-recebida>
        <CheckCircle2 className="h-5 w-5 shrink-0 text-ok" />
        <p>ART {numeroArt(pronto.numero)} recebida.{pronto.avisado ? " O escritório já foi avisado." : " O aviso ao escritório não saiu: informar a empresa."}</p>
      </div>
    );
  }
  const erroDe = (k: string) => erros[k] && <span role="alert" className="text-xs font-normal text-atrasado-texto">{erros[k]}</span>;
  return (
    <form className="card space-y-3 p-4" onSubmit={(e) => { e.preventDefault(); void enviar(); }} data-form-renovacao>
      <h2 className="text-sm font-semibold text-ink">Enviar a ART nova</h2>
      <label className="flex flex-col gap-1 text-sm font-medium">Número da ART nova
        <Input value={numero} onChange={(e) => setNumero(e.target.value)} maxLength={60} data-campo-numero />{erroDe("numero")}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Início
          <InputData value={inicio} onChange={setInicio} aria-label="Início da ART nova" />{erroDe("inicio")}
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Término
          <InputData value={termino} onChange={setTermino} aria-label="Término da ART nova" />{erroDe("termino")}
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">PDF da ART nova
        <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} className="text-sm" data-campo-arquivo />{erroDe("arquivo")}
      </label>
      {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-renovacao>{erro}</p>}
      <p className="text-xs text-ink-muted">O link vale até {validade} e serve uma vez.</p>
      <Button type="submit" loading={ocupado} className="w-full" data-enviar-renovacao>Enviar a ART nova</Button>
    </form>
  );
}
