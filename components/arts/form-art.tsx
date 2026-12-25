"use client";

import { aVista } from "@/components/ui/a-vista";
import { prepararArquivoArt } from "@/lib/arts/arquivo-cliente";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Dica } from "@/components/ui/dica";
import { ROTULO_TIPO_ART, TIPOS_ART, artSchema, type TipoArt } from "@/lib/arts/art";
import { nomeComFormacao, registroRt, rtPadrao } from "@/lib/rt/registro";

export interface OpcaoSimples { id: string; nome: string }
export interface RtOpcao extends OpcaoSimples { crea: string | null; formacao?: string | null; principal?: boolean }

export interface ValoresArt {
  id?: string; clienteId: string; numero: string; tipo: TipoArt; responsavelTecnicoId: string; registroRt: string;
  inicio: string; termino: string; valor: string; observacao: string; arquivoNome?: string | null;
}
export const ART_VAZIA: ValoresArt = { clienteId: "", numero: "", tipo: "INDIVIDUAL", responsavelTecnicoId: "", registroRt: "", inicio: "", termino: "", valor: "", observacao: "" };

const DICA_CLIENTE_PRINCIPAL = "Os outros clientes entram nos itens da ART, cada um com o próprio contrato, local e vigência.";

const Campo = ({ rotulo, dica, erro, children, className = "" }: { rotulo: string; dica?: string; erro?: string; children: React.ReactNode; className?: string }) => (
  <label className={`flex flex-col gap-1 text-sm font-medium text-ink ${className}`}>
    {dica ? <span className="flex items-center gap-1">{rotulo}<Dica texto={dica} rotulo={rotulo} /></span> : rotulo}
    {children}
    {erro && <span role="alert" className="text-xs font-normal text-atrasado-texto">{erro}</span>}
  </label>
);

/**
 * Anotações 01/12 (D): o formulário da ART (cadastrar e alterar). Grava por multipart (os campos e, opcional, o
 * arquivo). O cliente só se escolhe ao cadastrar (ou fixo, vindo de um cliente/contrato).
 */
export function FormArt({ inicial, clientes, rts, clienteFixo, onSalvo, onCancelar }: {
  inicial: ValoresArt; clientes: OpcaoSimples[]; rts: RtOpcao[]; clienteFixo?: boolean;
  onSalvo: (id: string) => void; onCancelar: () => void;
}) {
  // ART nova já vem com o responsável técnico principal da empresa (e o registro dele); dá para trocar
  const [v, setV] = useState<ValoresArt>(() => {
    const principal = !inicial.id && !inicial.responsavelTecnicoId ? rts.find((r) => r.id === rtPadrao(rts)) : undefined;
    return principal ? { ...inicial, responsavelTecnicoId: principal.id, registroRt: inicial.registroRt || registroRt(principal.crea) || "" } : inicial;
  });
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const mudar = <K extends keyof ValoresArt>(k: K, x: ValoresArt[K]) => setV((a) => ({ ...a, [k]: x }));

  function escolherRt(id: string) {
    const rt = rts.find((r) => r.id === id);
    setV((a) => {
      // O registro acompanha a troca quando veio do responsável anterior (o digitado à mão fica)
      const doAnterior = registroRt(rts.find((r) => r.id === a.responsavelTecnicoId)?.crea);
      const manter = a.registroRt && a.registroRt !== doAnterior;
      return { ...a, responsavelTecnicoId: id, registroRt: manter ? a.registroRt : registroRt(rt?.crea) || "" };
    });
  }

  async function salvar() {
    setErro(""); setErros({});
    // as mesmas regras do servidor, aqui antes do envio: o campo faltando aparece na hora, sem a recusa (400)
    const conferido = artSchema.safeParse({ clienteId: v.clienteId, numero: v.numero, tipo: v.tipo, responsavelTecnicoId: v.responsavelTecnicoId, registroRt: v.registroRt, inicio: v.inicio, termino: v.termino, valor: v.valor, observacao: v.observacao });
    if (!conferido.success) {
      const campos: Record<string, string> = {};
      for (const i of conferido.error.issues) { const k = String(i.path[0] ?? ""); if (k && !campos[k]) campos[k] = i.message; }
      setErros(campos);
      setErro(conferido.error.issues[0]?.message ?? "Confira os campos.");
      return;
    }
    setOcupado(true);
    const anexo = await prepararArquivoArt(arquivo);
    if (anexo.erro !== undefined) { setOcupado(false); setErro(anexo.erro); setErros({ arquivo: anexo.erro }); return; }
    const f = new FormData();
    for (const k of ["clienteId", "numero", "tipo", "responsavelTecnicoId", "registroRt", "inicio", "termino", "valor", "observacao"] as const) f.set(k, v[k]);
    if (anexo.arquivo) f.set("arquivo", anexo.arquivo);
    const r = await fetch(v.id ? `/api/arts/${v.id}` : "/api/arts", { method: v.id ? "PUT" : "POST", body: f }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setErro(d?.erro ?? "Não foi possível salvar. Tente de novo."); setErros(d?.campos ?? {}); return; }
    onSalvo(v.id ?? d.id);
  }

  return (
    <div className="space-y-3" data-form-art>
      <div className="grid gap-3 sm:grid-cols-2">
        {!clienteFixo && (
          <Campo rotulo={v.tipo === "MULTIPLA" ? "Cliente principal" : "Cliente"} dica={v.tipo === "MULTIPLA" ? DICA_CLIENTE_PRINCIPAL : undefined} erro={erros.clienteId} className="sm:col-span-2">
            <Select value={v.clienteId} onChange={(e) => mudar("clienteId", e.target.value)} placeholder="Escolha o cliente" data-campo-cliente-art>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </Campo>
        )}
        <Campo rotulo="Número da ART" erro={erros.numero}>
          <Input value={v.numero} onChange={(e) => mudar("numero", e.target.value)} maxLength={60} placeholder="Ex.: SP20270012345" data-campo-numero-art />
        </Campo>
        <Campo rotulo="Tipo" erro={erros.tipo}>
          <Select value={v.tipo} onChange={(e) => mudar("tipo", e.target.value as TipoArt)} data-campo-tipo-art>
            {TIPOS_ART.map((t) => <option key={t} value={t}>{ROTULO_TIPO_ART[t]}</option>)}
          </Select>
        </Campo>
        <Campo rotulo="Responsável técnico" erro={erros.responsavelTecnicoId}>
          <Select value={v.responsavelTecnicoId} onChange={(e) => escolherRt(e.target.value)} placeholder="O do contrato ou o da empresa" data-campo-rt-art>
            {rts.map((r) => <option key={r.id} value={r.id}>{nomeComFormacao(r)}{r.principal ? " (principal)" : ""}</option>)}
          </Select>
        </Campo>
        <Campo rotulo="Registro do RT (CREA/CFT)" erro={erros.registroRt}>
          <Input value={v.registroRt} onChange={(e) => mudar("registroRt", e.target.value)} maxLength={60} placeholder="Ex.: CREA-SP 5061234567" data-campo-registro-art />
        </Campo>
        <Campo rotulo={v.tipo === "MULTIPLA" ? "Início (padrão dos itens)" : "Início"} erro={erros.inicio}>
          <InputData value={v.inicio} onChange={(x) => mudar("inicio", x)} aria-label="Início da ART" />
        </Campo>
        <Campo rotulo={v.tipo === "MULTIPLA" ? "Término (padrão dos itens)" : "Término"} erro={erros.termino}>
          <InputData value={v.termino} onChange={(x) => mudar("termino", x)} aria-label="Término da ART" />
        </Campo>
        <Campo rotulo="Valor (R$)" erro={erros.valor}>
          <Input value={v.valor} onChange={(e) => mudar("valor", e.target.value)} inputMode="decimal" placeholder="Opcional" data-campo-valor-art />
        </Campo>
        <Campo rotulo={v.arquivoNome ? `Arquivo (atual: ${v.arquivoNome})` : "Arquivo da ART (PDF)"} erro={erros.arquivo}>
          <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
            className="text-sm file:mr-2 file:rounded file:border-0 file:bg-surface-alt file:px-2 file:py-1" data-campo-arquivo-art />
        </Campo>
        <Campo rotulo="Observação" erro={erros.observacao} className="sm:col-span-2">
          <Input value={v.observacao} onChange={(e) => mudar("observacao", e.target.value)} maxLength={500} placeholder="Opcional" />
        </Campo>
      </div>
      {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto" data-erro-art>{erro}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
        <Button size="sm" onClick={salvar} loading={ocupado} data-salvar-art>{v.id ? "Salvar" : "Cadastrar ART"}</Button>
      </div>
    </div>
  );
}
