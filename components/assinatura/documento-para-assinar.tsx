"use client";

import { useState } from "react";
import { Check, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AssinaturaPorPartes, type EnvioDaAssinatura } from "@/components/assinatura/assinatura-por-partes";
import { baixarArquivo } from "@/lib/baixar-cliente";
import { formatarData } from "@/lib/utils";
import type { DocumentoParaAssinar } from "@/lib/documentos/documentos-server";

/** De onde o documento vem: o link próprio (com o CPF em cada chamada) ou o app (com a sessão) */
export interface CanalDoDocumento {
  ler: () => Promise<Response>;
  visto: (parte: { ordem: number; hash: string }) => Promise<Response>;
  assinar: (envio: EnvioDaAssinatura) => Promise<Response>;
  /** O endereço e as opções da via assinada */
  via: { url: string; opcoes?: RequestInit };
}

const SEM_REDE = "Sem conexão. Tente de novo.";
/** A resposta da rota com o motivo da recusa. `mudou`: o texto não é mais o lido (409) */
export async function lerResposta<T>(chamada: Promise<Response>): Promise<{ ok: true; dados: T } | { ok: false; erro: string; mudou: boolean }> {
  try {
    const r = await chamada, d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, dados: d as T } : { ok: false, erro: d?.erro ?? "Não foi possível salvar. Tente de novo.", mudou: r.status === 409 };
  } catch { return { ok: false, erro: SEM_REDE, mudou: false }; }
}

/** O documento do colaborador para ler e assinar à distância; assinado, a via para baixar. Igual no link e no app. */
export function DocumentoParaAssinarTela({ inicial, canal, aoAssinado }: { inicial: DocumentoParaAssinar; canal: CanalDoDocumento; aoAssinado?: () => void }) {
  const [doc, setDoc] = useState(inicial);
  const [erro, setErro] = useState("");
  const [baixando, setBaixando] = useState(false);

  async function recusou(r: { erro: string; mudou: boolean }) {
    setErro(r.erro);
    if (!r.mudou) return;
    const novo = await lerResposta<DocumentoParaAssinar>(canal.ler());
    if (novo.ok) setDoc(novo.dados);
  }
  async function visto(parte: { ordem: number; hash: string }) {
    setErro("");
    const r = await lerResposta<{ ordem: number; vistoEm: string }>(canal.visto(parte));
    if (!r.ok) { await recusou(r); return false; }
    setDoc((d) => ({ ...d, leitura: d.leitura && { ...d.leitura, partes: d.leitura.partes.map((p) => (p.ordem === parte.ordem ? { ...p, vistoEm: r.dados.vistoEm } : p)) } }));
    return true;
  }
  async function assinar(envio: EnvioDaAssinatura) {
    setErro("");
    const r = await lerResposta<DocumentoParaAssinar>(canal.assinar(envio));
    if (!r.ok) { await recusou(r); return; }
    setDoc(r.dados);
    aoAssinado?.();
  }
  async function baixar() {
    setErro(""); setBaixando(true);
    const r = await baixarArquivo(canal.via.url, `${doc.titulo}.pdf`, undefined, canal.via.opcoes);
    if (!r.ok) setErro(r.erro);
    setBaixando(false);
  }

  return (
    <div className="space-y-4" data-documento-para-assinar={doc.leitura ? "ABERTO" : "ASSINADO"}>
      <h2 className="font-display text-lg font-semibold text-ink break-words">{doc.titulo}</h2>
      {doc.leitura ? (
        <AssinaturaPorPartes leitura={doc.leitura} aoDarVisto={visto} aoAssinar={assinar} erro={erro} rotuloAssinar="Assinar o documento" rotuloFoto="Foto de quem assina" />
      ) : (
        <>
          <p className="flex items-start gap-2 text-sm text-ok-texto bg-ok-claro border border-ok/20 rounded-lg px-3 py-2.5" data-assinado-em>
            <Check className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
            Assinado por {doc.assinadoPor} em {formatarData(doc.assinadoEm, "dd/MM/yyyy HH:mm")}.
          </p>
          {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
          <Button type="button" variant="secondary" onClick={baixar} loading={baixando} className="w-full justify-center min-h-[44px]" data-baixar-via>
            <Download className="w-4 h-4" aria-hidden /> Baixar a via assinada
          </Button>
        </>
      )}
    </div>
  );
}
