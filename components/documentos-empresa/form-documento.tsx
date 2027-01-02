"use client";

import { EscolherArquivo } from "@/components/ui/escolher-arquivo";
import { aVista } from "@/components/ui/a-vista";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { validadeSugerida } from "@/lib/documentos-empresa/regras";
import { GRUPOS_DOCUMENTO, ROTULO_GRUPO, TIPOS_DOCUMENTO, siteDeEmissao } from "@/lib/documentos-empresa/tipos";

export interface Pessoa { id: string; nome: string }

export interface ValoresDocumento {
  id?: string; renovaId?: string; tipo: string; nome: string; numero: string; emitidoEm: string; validoAte: string;
  responsavelId: string; observacao: string; arquivoNome?: string | null;
}
export const documentoVazio = (tipo = ""): ValoresDocumento => ({ tipo, nome: "", numero: "", emitidoEm: "", validoAte: "", responsavelId: "", observacao: "" });

const Campo = ({ rotulo, erro, bloco: Caixa = "label", children, className = "" }: { rotulo: string; erro?: string; /** "div" quando o campo já traz o próprio rótulo (EscolherArquivo) */ bloco?: "label" | "div"; children: React.ReactNode; className?: string }) => (
  <Caixa className={`flex flex-col gap-1 text-sm font-medium text-ink ${className}`}>
    {rotulo}
    {children}
    {erro && <span role="alert" className="text-xs font-normal text-atrasado-texto">{erro}</span>}
  </Caixa>
);

/**
 * O formulário do documento da empresa (cadastrar, renovar e alterar). Grava por multipart (os campos e, opcional, o
 * arquivo). O "Válido até" é sugerido pela validade usual do tipo quando a pessoa informa a emissão; ela confere.
 */
export function FormDocumento({ inicial, pessoas, sites, onSalvo, onCancelar }: {
  inicial: ValoresDocumento; pessoas: Pessoa[]; sites: Record<string, string>;
  onSalvo: () => void; onCancelar: () => void;
}) {
  const [v, setV] = useState<ValoresDocumento>(inicial);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const mudar = <K extends keyof ValoresDocumento>(k: K, x: ValoresDocumento[K]) => setV((a) => ({ ...a, [k]: x }));
  const site = v.tipo ? siteDeEmissao(v.tipo, sites) : null;

  // A sugestão só preenche o "Válido até" vazio ou o que ela mesma tinha sugerido
  function mudarEmissao(emitidoEm: string) {
    setV((a) => {
      const antes = validadeSugerida(a.tipo, a.emitidoEm);
      const agora = validadeSugerida(a.tipo, emitidoEm);
      return { ...a, emitidoEm, validoAte: agora && (!a.validoAte || a.validoAte === antes) ? agora : a.validoAte };
    });
  }

  async function salvar() {
    setOcupado(true); setErro(""); setErros({});
    const f = new FormData();
    for (const k of ["tipo", "nome", "numero", "emitidoEm", "validoAte", "responsavelId", "observacao"] as const) f.set(k, v[k]);
    if (v.renovaId) f.set("renovaId", v.renovaId);
    if (arquivo) f.set("arquivo", arquivo);
    const r = await fetch(v.id ? `/api/documentos-empresa/${v.id}` : "/api/documentos-empresa", { method: v.id ? "PUT" : "POST", body: f }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r) { setErro("Sem conexão: nada foi salvo. Tente de novo."); return; }
    if (!r.ok) { setErro(d?.erro ?? "Não foi possível salvar. Tente de novo."); setErros(d?.campos ?? {}); return; }
    onSalvo();
  }

  return (
    <div className="space-y-3" data-form-documento>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Tipo" erro={erros.tipo} className={v.tipo === "OUTRO" ? "" : "sm:col-span-2"}>
          <Select value={v.tipo} onChange={(e) => mudar("tipo", e.target.value)} placeholder="Escolha o tipo" disabled={!!v.renovaId} data-campo-tipo>
            {GRUPOS_DOCUMENTO.map((g) => (
              <optgroup key={g} label={ROTULO_GRUPO[g]}>
                {TIPOS_DOCUMENTO.filter((t) => t.grupo === g).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </optgroup>
            ))}
          </Select>
        </Campo>
        {v.tipo === "OUTRO" && (
          <Campo rotulo="Nome" erro={erros.nome}>
            <Input value={v.nome} onChange={(e) => mudar("nome", e.target.value)} maxLength={120} data-campo-nome />
          </Campo>
        )}
        <Campo rotulo="Número" erro={erros.numero}>
          <Input value={v.numero} onChange={(e) => mudar("numero", e.target.value)} maxLength={60} placeholder="Opcional" data-campo-numero />
        </Campo>
        <Campo rotulo="Responsável" erro={erros.responsavelId}>
          <Select value={v.responsavelId} onChange={(e) => mudar("responsavelId", e.target.value)} placeholder="Ninguém" data-campo-responsavel>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </Select>
        </Campo>
        <Campo rotulo="Emitido em" erro={erros.emitidoEm}>
          <InputData value={v.emitidoEm} onChange={mudarEmissao} aria-label="Emitido em" />
        </Campo>
        <Campo rotulo="Válido até" erro={erros.validoAte}>
          <InputData value={v.validoAte} onChange={(x) => mudar("validoAte", x)} placeholder="Sem validade" aria-label="Válido até" />
        </Campo>
        <Campo bloco="div" rotulo="Arquivo" erro={erros.arquivo} className="sm:col-span-2">
          <EscolherArquivo arquivo={arquivo} onChange={setArquivo} atual={v.arquivoNome} data-arquivo="documento-empresa" />
        </Campo>
        <Campo rotulo="Observação" erro={erros.observacao} className="sm:col-span-2">
          <Input value={v.observacao} onChange={(e) => mudar("observacao", e.target.value)} maxLength={500} placeholder="Opcional" />
        </Campo>
      </div>
      {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto" data-erro-documento>{erro}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {site && (
          <a href={site} target="_blank" rel="noopener noreferrer" className="mr-auto inline-flex items-center gap-1 text-sm font-medium text-acento hover:underline" data-emitir-form>
            <ExternalLink className="h-4 w-4" /> Emitir no site oficial
          </a>
        )}
        <Button variant="ghost" size="sm" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
        <Button size="sm" onClick={salvar} loading={ocupado} data-salvar-documento>{v.id ? "Salvar" : v.renovaId ? "Renovar" : "Cadastrar"}</Button>
      </div>
    </div>
  );
}
