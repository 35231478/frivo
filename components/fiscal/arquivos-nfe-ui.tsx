"use client";

/**
 * NF-e de produto (PR5): os arquivos da nota (DANFE, XML, cancelamento, carta de correção) e o envio por e-mail ao
 * cliente, na nota (orçamento e receita) e na aba NF-e da central de notas. Só homologação (sandbox do PlugNotas).
 *  - BotoesArquivosNfe: os botões de baixar e o "Enviar por e-mail", só os que funcionam no status da nota.
 *  - EnviarNfeEmail: o diálogo; vem com o contato de faturamento do cliente e mostra os últimos envios.
 */
import { useEffect, useState } from "react";
import { Download, Mail } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { formatarDataHora } from "@/lib/utils";
import { arquivoDisponivel, lerDestinatarios, MAXIMO_DESTINATARIOS_NFE, TIPOS_ARQUIVO_NFE, type NotaParaArquivo, type TipoArquivoNfe } from "@/lib/nfe/arquivos-nfe";
import { rotuloNumeroNfe } from "@/lib/nfe/nota-nfe";

export const hrefArquivoNfe = (id: string, tipo: TipoArquivoNfe) => `/api/fiscal/nfe/${id}/arquivo?tipo=${tipo}`;

/** Os arquivos que existem para a nota, na ordem da tela */
export function arquivosDaNota(n: NotaParaArquivo): TipoArquivoNfe[] {
  return (Object.keys(TIPOS_ARQUIVO_NFE) as TipoArquivoNfe[]).filter((t) => arquivoDisponivel(n, t).ok);
}

export function BotoesArquivosNfe({ nota, podeEnviar }: { nota: NotaParaArquivo & { id: string; serie: number; numero: number; destNome?: string }; podeEnviar: boolean }) {
  const [email, setEmail] = useState(false);
  const tipos = arquivosDaNota(nota);
  if (!tipos.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm" data-arquivos-nfe>
      {tipos.map((t) => (
        <a key={t} href={hrefArquivoNfe(nota.id, t)} target={TIPOS_ARQUIVO_NFE[t].ext === "pdf" ? "_blank" : undefined} rel="noopener"
          className="inline-flex items-center gap-1 text-acento hover:underline" data-arquivo={t}>
          <Download className="w-3.5 h-3.5" />{TIPOS_ARQUIVO_NFE[t].rotulo}
        </a>
      ))}
      {podeEnviar && nota.status === "CONCLUIDO" && (
        <button type="button" onClick={() => setEmail(true)} className="inline-flex items-center gap-1 text-acento hover:underline" data-acao="abrir-email-nfe">
          <Mail className="w-3.5 h-3.5" />Enviar por e-mail
        </button>
      )}
      <EnviarNfeEmail nota={nota} aberto={email} onFechar={() => setEmail(false)} />
    </div>
  );
}

interface Sugestao { sugeridos: string[]; envios: { para: string; em: string }[] }

export function EnviarNfeEmail({ nota, aberto, onFechar }: { nota: { id: string; serie: number; numero: number; destNome?: string }; aberto: boolean; onFechar: () => void }) {
  const [texto, setTexto] = useState("");
  const [sugestao, setSugestao] = useState<Sugestao | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setErro(""); setSugestao(null); setTexto("");
    fetch(`/api/fiscal/nfe/${nota.id}/email`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) { setErro(d.erro ?? "Não foi possível carregar os e-mails do cliente. Tente de novo."); return; }
        setSugestao(d);
        setTexto((d.sugeridos ?? []).join(", "));
      })
      .catch(() => { if (vivo) setErro("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [aberto, nota.id]);

  const { validos, invalidos } = lerDestinatarios(texto);
  const valido = validos.length > 0 && !invalidos.length && validos.length <= MAXIMO_DESTINATARIOS_NFE;

  async function enviar() {
    if (!valido) {
      setErro(invalidos.length ? `E-mail inválido: ${invalidos.slice(0, 3).join(", ")}.` : validos.length ? `Até ${MAXIMO_DESTINATARIOS_NFE} e-mails por envio.` : "Informe ao menos um e-mail.");
      return;
    }
    setEnviando(true); setErro("");
    try {
      const r = await fetch(`/api/fiscal/nfe/${nota.id}/email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ para: texto }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível enviar. Tente de novo."); return; }
      toast(`NF-e enviada para ${d.para.length === 1 ? d.para[0] : `${d.para.length} e-mails`}.`);
      onFechar();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={`Enviar NF-e ${rotuloNumeroNfe(nota.serie, nota.numero)}`} tamanho="md">
      <div className="space-y-4" data-email-nfe>
        <span className="inline-flex rounded-full bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1">Homologação: sem valor fiscal</span>
        <p className="text-sm text-ink-muted">Vão o DANFE (PDF) e o XML{nota.destNome ? ` da nota de ${nota.destNome}` : ""}.</p>
        <FormField label="Para" required hint="Separe os e-mails por vírgula." dica="Vem com os e-mails de cobrança do cliente (o contato de faturamento). Até 10 por envio.">
          <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={sugestao ? "financeiro@cliente.com.br" : "Carregando…"} disabled={!sugestao && !erro} data-campo="para" />
        </FormField>
        {sugestao && !sugestao.sugeridos.length && <p className="text-xs text-atencao-texto" data-sem-email>O cliente está sem e-mail de cobrança no cadastro.</p>}
        {!!sugestao?.envios.length && (
          <div className="text-xs text-ink-muted space-y-0.5" data-envios>
            <p className="font-semibold text-ink">Já enviada</p>
            {sugestao.envios.map((e, i) => <p key={i}>{formatarDataHora(e.em)} · {e.para}</p>)}
          </div>
        )}
        {erro && <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-email>{erro}</div>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onFechar}>Voltar</Button>
          <Button onClick={enviar} loading={enviando} disabled={!valido} data-acao="enviar-email-nfe"><Mail className="w-4 h-4" />Enviar</Button>
        </div>
      </div>
    </Modal>
  );
}
