"use client";

import { EscolherArquivo } from "@/components/ui/escolher-arquivo";
import { aVista } from "@/components/ui/a-vista";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputDataHora } from "@/components/ui/input-data-hora";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { paraLocalBR } from "@/lib/fuso";
import { ETAPAS_ABERTAS, MODALIDADES, REGULAMENTOS, ROTULO_ETAPA, ROTULO_MODALIDADE, ROTULO_REGULAMENTO } from "@/lib/licitacoes/regras";

export interface Pessoa { id: string; nome: string }

export interface ValoresLicitacao {
  id?: string; numero: string; orgao: string; objeto: string; modalidade: string; regulamento: string; portal: string;
  linkEdital: string; valorEstimado: string; valorProposta: string; sessaoEm: string; etapa: string; responsavelId: string;
  observacao: string; arquivoNome?: string | null;
}
export const licitacaoVazia = (etapa = "TRIAGEM"): ValoresLicitacao => ({
  numero: "", orgao: "", objeto: "", modalidade: "", regulamento: "", portal: "", linkEdital: "", valorEstimado: "", valorProposta: "",
  sessaoEm: "", etapa, responsavelId: "", observacao: "",
});
/** 1234.5 → "1.234,50" (para o campo) */
export const valorParaCampo = (n: number | null | undefined) => (n == null ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export const Campo = ({ rotulo, erro, bloco: Caixa = "label", children, className = "" }: { rotulo: string; erro?: string; /** "div" quando o campo já traz o próprio rótulo (EscolherArquivo) */ bloco?: "label" | "div"; children: React.ReactNode; className?: string }) => (
  <Caixa className={`flex flex-col gap-1 text-sm font-medium text-ink ${className}`}>
    {rotulo}
    {children}
    {erro && <span role="alert" className="text-xs font-normal text-atrasado-texto">{erro}</span>}
  </Caixa>
);

/** O cartão da licitação (cadastrar e alterar). Grava por multipart (os campos e, opcional, o PDF do edital). */
export function FormLicitacao({ inicial, pessoas, onSalvo, onCancelar }: {
  inicial: ValoresLicitacao; pessoas: Pessoa[]; onSalvo: () => void; onCancelar: () => void;
}) {
  const [v, setV] = useState<ValoresLicitacao>(inicial);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [removerArquivo, setRemoverArquivo] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [horaRuim, setHoraRuim] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const mudar = <K extends keyof ValoresLicitacao>(k: K, x: ValoresLicitacao[K]) => setV((a) => ({ ...a, [k]: x }));

  async function salvar() {
    setErros({});
    if (horaRuim) { setErro(horaRuim); return; }
    setOcupado(true); setErro("");
    const f = new FormData();
    for (const k of ["numero", "orgao", "objeto", "modalidade", "regulamento", "portal", "linkEdital", "valorEstimado", "valorProposta", "responsavelId", "observacao"] as const) f.set(k, v[k]);
    f.set("sessaoEm", paraLocalBR(v.sessaoEm));
    if (!v.id) f.set("etapa", v.etapa);
    if (arquivo) f.set("arquivo", arquivo);
    if (removerArquivo) f.set("removerArquivo", "1");
    const r = await fetch(v.id ? `/api/licitacoes/${v.id}` : "/api/licitacoes", { method: v.id ? "PUT" : "POST", body: f }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r) { setErro("Sem conexão: nada foi salvo. Tente de novo."); return; }
    if (!r.ok) { setErro(d?.erro ?? "Não foi possível salvar. Tente de novo."); setErros(d?.campos ?? {}); return; }
    onSalvo();
  }

  return (
    <div className="space-y-3" data-form-licitacao>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Número" erro={erros.numero}>
          <Input value={v.numero} onChange={(e) => mudar("numero", e.target.value)} maxLength={60} placeholder="PE 45/2027" data-campo-numero />
        </Campo>
        <Campo rotulo="Órgão" erro={erros.orgao}>
          <Input value={v.orgao} onChange={(e) => mudar("orgao", e.target.value)} maxLength={200} data-campo-orgao />
        </Campo>
        <Campo rotulo="Objeto" erro={erros.objeto} className="sm:col-span-2">
          <Textarea value={v.objeto} onChange={(e) => mudar("objeto", e.target.value)} maxLength={2000} rows={2} data-campo-objeto />
        </Campo>
        <Campo rotulo="Modalidade" erro={erros.modalidade}>
          <Select value={v.modalidade} onChange={(e) => mudar("modalidade", e.target.value)} placeholder="Escolha" data-campo-modalidade>
            {MODALIDADES.map((m) => <option key={m} value={m}>{ROTULO_MODALIDADE[m]}</option>)}
          </Select>
        </Campo>
        <Campo rotulo="Regulamento" erro={erros.regulamento}>
          <Select value={v.regulamento} onChange={(e) => mudar("regulamento", e.target.value)} placeholder="Escolha" data-campo-regulamento>
            {REGULAMENTOS.map((m) => <option key={m} value={m}>{ROTULO_REGULAMENTO[m]}</option>)}
          </Select>
        </Campo>
        <Campo rotulo="Sessão" erro={erros.sessaoEm}>
          <InputDataHora value={v.sessaoEm} onChange={(iso) => mudar("sessaoEm", iso)} onProblema={setHoraRuim} aria-label="Sessão" />
        </Campo>
        {!v.id ? (
          <Campo rotulo="Etapa" erro={erros.etapa}>
            <Select value={v.etapa} onChange={(e) => mudar("etapa", e.target.value)} data-campo-etapa>
              {ETAPAS_ABERTAS.map((e) => <option key={e} value={e}>{ROTULO_ETAPA[e]}</option>)}
            </Select>
          </Campo>
        ) : (
          <Campo rotulo="Responsável" erro={erros.responsavelId}>
            <Select value={v.responsavelId} onChange={(e) => mudar("responsavelId", e.target.value)} placeholder="Ninguém" data-campo-responsavel>
              {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </Select>
          </Campo>
        )}
        <Campo rotulo="Valor estimado" erro={erros.valorEstimado}>
          <Input value={v.valorEstimado} onChange={(e) => mudar("valorEstimado", e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder="0,00" data-campo-valor-estimado />
        </Campo>
        <Campo rotulo="Valor da proposta" erro={erros.valorProposta}>
          <Input value={v.valorProposta} onChange={(e) => mudar("valorProposta", e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder="0,00" data-campo-valor-proposta />
        </Campo>
        {!v.id && (
          <Campo rotulo="Responsável" erro={erros.responsavelId}>
            <Select value={v.responsavelId} onChange={(e) => mudar("responsavelId", e.target.value)} placeholder="Ninguém" data-campo-responsavel>
              {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </Select>
          </Campo>
        )}
        <Campo rotulo="Portal" erro={erros.portal}>
          <Input value={v.portal} onChange={(e) => mudar("portal", e.target.value)} maxLength={120} placeholder="Opcional" data-campo-portal />
        </Campo>
        <Campo rotulo="Link do edital" erro={erros.linkEdital} className={v.id ? "" : "sm:col-span-2"}>
          <Input value={v.linkEdital} onChange={(e) => mudar("linkEdital", e.target.value)} maxLength={500} inputMode="url" placeholder="https://" data-campo-link />
        </Campo>
        <Campo bloco="div" rotulo="Edital em PDF" erro={erros.arquivo} className="sm:col-span-2">
          <EscolherArquivo arquivo={arquivo} onChange={setArquivo} atual={removerArquivo ? null : v.arquivoNome} aceita="application/pdf" data-arquivo="edital" />
        </Campo>
        {v.arquivoNome && !arquivo && (
          <label className="flex items-center gap-1.5 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={removerArquivo} onChange={(e) => setRemoverArquivo(e.target.checked)} data-remover-arquivo /> Tirar o PDF atual
          </label>
        )}
        <Campo rotulo="Observação" erro={erros.observacao} className="sm:col-span-2">
          <Textarea value={v.observacao} onChange={(e) => mudar("observacao", e.target.value)} maxLength={1000} rows={2} placeholder="Opcional" />
        </Campo>
      </div>
      {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto" data-erro-licitacao>{erro}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
        <Button size="sm" onClick={salvar} loading={ocupado} data-salvar-licitacao>{v.id ? "Salvar" : "Cadastrar"}</Button>
      </div>
    </div>
  );
}
