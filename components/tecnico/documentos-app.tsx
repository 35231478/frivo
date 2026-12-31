"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { CARTAO } from "@/components/tecnico/grade";
import { StatusPill } from "@/components/ui/status-pill";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import { DocumentoParaAssinarTela, lerResposta, type CanalDoDocumento } from "@/components/assinatura/documento-para-assinar";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { cn, formatarData } from "@/lib/utils";
import type { DocumentoNoApp, DocumentoParaAssinar } from "@/lib/documentos/documentos-server";

const URL_DOCUMENTOS = "/api/tecnico/documentos";
export const MSG_SEM_DOCUMENTOS = "Nenhum documento enviado pela empresa.";
const enviar = (url: string, corpo: object) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
const canalDe = (id: string): CanalDoDocumento => {
  const url = `${URL_DOCUMENTOS}/${id}`;
  return { ler: () => buscarComPrazo(url, { cache: "no-store" }), visto: (p) => enviar(`${url}/visto`, p), assinar: (e) => enviar(`${url}/assinar`, e), via: { url: `${url}/pdf` } };
};

/** Perfil › Documentos: os que a empresa enviou para assinar e os já assinados, só com sinal (a hora do visto é a do servidor) */
export function DocumentosApp() {
  const [lista, setLista] = useState<DocumentoNoApp[] | null>(null);
  const [aberto, setAberto] = useState<{ id: string; doc: DocumentoParaAssinar | null } | null>(null);
  const [falha, setFalha] = useState("");
  const [versao, setVersao] = useState(0);
  const id = aberto?.id ?? null;

  useEffect(() => {
    let vivo = true;
    setFalha("");
    lerResposta<{ documentos: DocumentoNoApp[] }>(buscarComPrazo(URL_DOCUMENTOS, { cache: "no-store" }))
      .then((r) => { if (!vivo) return; if (r.ok) setLista(r.dados.documentos); else setFalha(r.erro); });
    return () => { vivo = false; };
  }, [versao]);

  async function abrir(novo: string) {
    setFalha(""); setAberto({ id: novo, doc: null });
    const r = await lerResposta<DocumentoParaAssinar>(canalDe(novo).ler());
    if (r.ok) setAberto({ id: novo, doc: r.dados }); else { setAberto(null); setFalha(r.erro); }
  }

  if (falha) return <section className={cn(CARTAO, "p-4")}><ErroAoCarregar compacto onde="app" oque="os documentos" motivo={falha} onTentar={() => setVersao((n) => n + 1)} /></section>;
  if (!lista || (aberto && !aberto.doc)) return <section className={cn(CARTAO, "p-4")}><Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" /></section>;
  if (aberto?.doc) {
    return (
      <section className={cn(CARTAO, "p-4 space-y-3")} data-documento-app={id}>
        <button type="button" onClick={() => { setAberto(null); setVersao((n) => n + 1); }} className="-ml-1 inline-flex items-center gap-1 text-sm font-semibold text-primary-700 touch-target" data-voltar-documentos>
          <ChevronLeft className="w-4 h-4" aria-hidden /> Todos os documentos
        </button>
        <DocumentoParaAssinarTela key={aberto.id} inicial={aberto.doc} canal={canalDe(aberto.id)} />
      </section>
    );
  }
  if (!lista.length) return <section className={cn(CARTAO, "p-4")}><PrimeiraVez compacto frase={MSG_SEM_DOCUMENTOS} data-sem-documentos-app /></section>;
  return (
    <ul className={cn(CARTAO, "divide-y divide-surface-linha")} data-documentos-app>
      {lista.map((d) => (
        <li key={d.id}>
          <button type="button" onClick={() => abrir(d.id)} className="w-full min-h-[56px] flex items-center gap-3 px-4 py-2.5 text-left" data-abrir-documento-app={d.id}>
            <span className="min-w-0 flex-1">
              <span className="block text-base text-ink break-words">{d.titulo}</span>
              <span className="block text-sm text-ink-muted">{d.assinadoEm ? `Assinado em ${formatarData(d.assinadoEm)}` : formatarData(d.criadoEm)}</span>
            </span>
            {!d.assinadoEm && <StatusPill tom="atencao">Assinar</StatusPill>}
            <ChevronRight className="w-4 h-4 shrink-0 text-ink-subtle" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
