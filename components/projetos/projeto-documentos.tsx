"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Eye, EyeOff, History, RefreshCw, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { ACCEPT_ANEXO } from "@/lib/anexos";
import { dataBR, LABEL_TIPO_DOCUMENTO, labelTipoDocumento, MSG_ARQUIVO_OBRIGATORIO, TAMANHO_MAX_DOCUMENTO, TIPOS_DOCUMENTO } from "@/lib/projetos/regras";
import type { DocumentoTela, ProjetoTela } from "@/lib/projetos/servidor";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

type Versao = { id: string; arquivoNome: string; enviadoPorNome: string; criadoEm: string };
const tamanho = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const MSG_GRANDE = `Arquivo muito grande. Tamanho máximo: ${Math.round(TAMANHO_MAX_DOCUMENTO / 1024 / 1024)} MB.`;

/** A aba Documentos: contrato, projeto, ART, aditivos e outros — baixar, substituir (o anterior fica guardado) e excluir */
export function ProjetoDocumentos({ projeto, podeEditar }: { projeto: ProjetoTela; podeEditar: boolean }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [versoes, setVersoes] = useState<Record<string, Versao[]>>({});
  const [abertas, setAbertas] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [trocando, setTrocando] = useState<string | null>(null);
  const arquivoTroca = useRef<HTMLInputElement>(null);
  const alvoTroca = useRef<DocumentoTela | null>(null);
  const base = `/api/projetos/${projeto.id}/documentos`;

  useEffect(() => {
    fetch(base, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { setVersoes(d?.versoes ?? {}); setFalhou(false); }).catch(() => setFalhou(true));
  }, [base, projeto.documentos.length, tentativa]);

  async function excluir(d: DocumentoTela) {
    const sim = await confirmar({ titulo: `Excluir ${d.arquivoNome}?`, mensagem: "O documento sai da obra. A trilha registra a exclusão.", confirmarTexto: "Excluir", perigo: true });
    if (!sim) return;
    const res = await fetch(`${base}/${d.id}`, { method: "DELETE" }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { toast(j?.erro ?? "Não foi possível excluir o documento. Tente de novo.", "erro"); return; }
    toast("Documento excluído."); router.refresh();
  }

  async function visibilidade(d: DocumentoTela) {
    setTrocando(d.id);
    try {
      const res = await fetch(`${base}/${d.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visivelCliente: !d.visivelCliente }) });
      const j = await res.json().catch(() => null);
      if (!res.ok) { toast(j?.erro ?? "Não foi possível alterar. Tente de novo.", "erro"); return; }
      toast(d.visivelCliente ? "Documento oculto do cliente." : "Documento visível ao cliente no portal."); router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setTrocando(null); }
  }

  async function substituir(arquivo: File | undefined) {
    const d = alvoTroca.current;
    if (arquivoTroca.current) arquivoTroca.current.value = "";
    if (!d || !arquivo) return;
    if (arquivo.size > TAMANHO_MAX_DOCUMENTO) { toast(MSG_GRANDE, "erro"); return; }
    const fd = new FormData(); fd.append("arquivo", arquivo);
    setTrocando(d.id);
    try {
      const res = await fetch(`${base}/${d.id}`, { method: "PUT", body: fd });
      const j = await res.json().catch(() => null);
      if (!res.ok) { toast(j?.erro ?? "Não foi possível substituir o documento. Tente de novo.", "erro"); return; }
      toast("Documento substituído."); router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setTrocando(null); }
  }

  const docs = projeto.documentos;
  return (
    <div className="space-y-3" data-aba-documentos>
      {podeEditar && (
        <div className="flex justify-end">
          <Button onClick={() => setEnviando(true)} className="w-full sm:w-auto" data-enviar-documento><Upload className="w-4 h-4" aria-hidden /> Enviar documento</Button>
        </div>
      )}
      {falhou && <ErroAoCarregar compacto oque="as versões anteriores" onTentar={() => { setFalhou(false); setTentativa((n) => n + 1); }} />}
      {!docs.length ? (
        <div className="card"><PrimeiraVez frase="Nenhum documento anexado." data-documentos-vazio /></div>
      ) : (
        <ul className="card divide-y divide-surface-border" data-lista-documentos>
          {docs.map((d) => (
            <li key={d.id} className="p-3 sm:p-4 space-y-2" data-documento={d.id}>
              <div className="flex items-start gap-3 flex-wrap sm:flex-nowrap">
                <span className="text-[11px] font-semibold bg-surface-alt text-ink-muted px-2 py-0.5 rounded-full shrink-0 mt-0.5" data-tipo-documento={d.tipo}>{labelTipoDocumento(d.tipo)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink break-words">
                    {d.descricao || d.arquivoNome}
                    {d.visivelCliente && <span className="ml-2 align-middle text-[11px] font-semibold bg-acento-claro text-acento px-2 py-0.5 rounded-full" data-visivel-cliente>Visível ao cliente</span>}
                  </p>
                  <p className="text-xs text-ink-muted break-words">{d.descricao ? `${d.arquivoNome} · ` : ""}{tamanho(d.arquivoTamanho)} · {d.enviadoPorNome} · {dataBR(d.criadoEm)}</p>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <a href={`${base}/${d.id}`} aria-label={`Baixar ${d.arquivoNome}`} title="Baixar" className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt" data-baixar-documento><Download className="w-4 h-4" aria-hidden /></a>
                  {(versoes[d.id]?.length ?? 0) > 0 && (
                    <button type="button" onClick={() => setAbertas(abertas === d.id ? null : d.id)} aria-label="Versões anteriores" title="Versões anteriores" aria-expanded={abertas === d.id}
                      className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:bg-surface-alt" data-versoes-documento><History className="w-4 h-4" aria-hidden /></button>
                  )}
                  {podeEditar && (
                    <>
                      <button type="button" disabled={trocando === d.id} onClick={() => visibilidade(d)} aria-pressed={d.visivelCliente}
                        aria-label={d.visivelCliente ? "Ocultar do cliente" : "Mostrar ao cliente no portal"} title={d.visivelCliente ? "Ocultar do cliente" : "Mostrar ao cliente no portal"}
                        className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt disabled:opacity-40" data-visibilidade-documento>
                        {d.visivelCliente ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
                      </button>
                      <button type="button" disabled={trocando === d.id} onClick={() => { alvoTroca.current = d; arquivoTroca.current?.click(); }} aria-label={`Substituir ${d.arquivoNome}`} title="Substituir"
                        className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt disabled:opacity-40" data-substituir-documento><RefreshCw className={trocando === d.id ? "w-4 h-4 animate-spin" : "w-4 h-4"} aria-hidden /></button>
                      <button type="button" onClick={() => excluir(d)} aria-label={`Excluir ${d.arquivoNome}`} title="Excluir"
                        className="p-2 sm:p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-surface-alt" data-excluir-documento><Trash2 className="w-4 h-4" aria-hidden /></button>
                    </>
                  )}
                </div>
              </div>
              {abertas === d.id && (
                <ul className="ml-0 sm:ml-14 space-y-1" data-lista-versoes>
                  {versoes[d.id]!.map((v) => (
                    <li key={v.id} className="text-xs text-ink-muted flex items-center gap-2 flex-wrap">
                      <a href={`${base}/${v.id}`} className="text-acento hover:underline break-all">{v.arquivoNome}</a>
                      <span>{v.enviadoPorNome} · {dataBR(v.criadoEm)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <input ref={arquivoTroca} type="file" accept={ACCEPT_ANEXO} className="hidden" onChange={(e) => substituir(e.target.files?.[0])} data-arquivo-substituir />
      {enviando && <EnviarDocumento base={base} onFechar={() => setEnviando(false)} />}
    </div>
  );
}

function EnviarDocumento({ base, onFechar }: { base: string; onFechar: () => void }) {
  const router = useRouter();
  const [tipo, setTipo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();

  async function enviar() {
    const faltando: Record<string, string> = {};
    if (!tipo) faltando.tipo = "Escolha o tipo.";
    if (!arquivo) faltando.arquivo = MSG_ARQUIVO_OBRIGATORIO;
    else if (arquivo.size > TAMANHO_MAX_DOCUMENTO) faltando.arquivo = MSG_GRANDE;
    if (!erros.validar(faltando)) return;
    const fd = new FormData(); fd.append("tipo", tipo); fd.append("descricao", descricao); fd.append("arquivo", arquivo!);
    setSalvando(true);
    try {
      const res = await fetch(base, { method: "POST", body: fd });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível enviar o documento. Tente de novo."); return; }
      toast("Documento enviado."); onFechar(); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Enviar documento" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-gaveta-documento>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Tipo" required name="tipo">
            <Select value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder="Escolha o tipo" aria-label="Tipo do documento" data-campo-tipo-documento>
              {TIPOS_DOCUMENTO.map((t) => <option key={t} value={t}>{LABEL_TIPO_DOCUMENTO[t]}</option>)}
            </Select>
          </FormField>
          <FormField label="Descrição" name="descricao">
            <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={200} placeholder="Ex.: Projeto executivo revisão 2" />
          </FormField>
          <FormField label="Arquivo" required name="arquivo" valor={arquivo?.name ?? ""} hint={`PDF, DOC, XLS ou imagem, até ${Math.round(TAMANHO_MAX_DOCUMENTO / 1024 / 1024)} MB`}>
            <input type="file" accept={ACCEPT_ANEXO} onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-surface-alt file:px-3 file:py-2 file:text-sm file:font-medium file:text-ink" data-campo-arquivo />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={enviar} loading={salvando} data-confirmar-documento>Enviar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
