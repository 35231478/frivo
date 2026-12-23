"use client";

/**
 * NOVA OS: os ANEXOS escolhidos antes de a OS existir (a aba Anexos da gaveta do Field). Ficam na tela até a OS ser
 * criada e sobem em seguida, um por vez, pela mesma rota e com os mesmos limites da OS aberta (lib/os/enviar-anexo). O que
 * não subir fica na lista com o motivo, para tentar de novo: a OS já está criada.
 */
import { useRef, useState } from "react";
import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEnvioAnexos } from "@/components/anexos/envio";
import { ehFoto, enviarArquivo } from "@/lib/anexos-enviar";
import { MAX_IMAGEM_VIDEO, MSG_IMAGEM_GRANDE, TEXTO_LIMITES, problemaDoAnexo } from "@/lib/os/anexo-tamanho";
import { enviarAnexoDaOs, novoEnvioDeAnexo, type EnvioDeAnexo } from "@/lib/os/enviar-anexo";
import { REFERENCIA_GERAL } from "@/lib/os/galeria";
import { legendaDoArquivo } from "@/lib/os/nova-os";

const ACEITA = "image/*,.heic,.heif,.pdf,.doc,.docx,.xls,.xlsx,video/*";

/** O envio depois de criada: `enviarPara(osId, arquivos)` termina com quantos não subiram */
export function useAnexosDaNovaOs() {
  const os = useRef("");
  const metade = useRef(new WeakMap<File, EnvioDeAnexo>());
  const enviados = useRef(0);
  const envio = useEnvioAnexos<unknown>({
    url: "", conferir: async (arquivo) => ({ ok: true, arquivo }),
    mandar: async (arquivo, andamento) => {
      if (await ehFoto(arquivo)) {
        andamento(0);
        const { reduzirImagem, dataUrlParaArquivo, mensagemDaFoto, FOTO_GALERIA } = await import("@/lib/imagem-cliente");
        let pronta: File;
        try { pronta = dataUrlParaArquivo((await reduzirImagem(arquivo, FOTO_GALERIA.ladoMax, FOTO_GALERIA.qualidade)).imagem.dataUrl, `${legendaDoArquivo(arquivo.name)}.jpg`); }
        catch (e) { return { ok: false, erro: mensagemDaFoto(e), tentarDeNovo: false }; }
        const r = await enviarArquivo<any>(`/api/ordens/${os.current}/anexos`, pronta, { referencia: REFERENCIA_GERAL, legenda: legendaDoArquivo(arquivo.name) });
        if (r.ok) andamento(100);
        return r;
      }
      const e = metade.current.get(arquivo) ?? novoEnvioDeAnexo(arquivo);
      metade.current.set(arquivo, e);
      return enviarAnexoDaOs(os.current, e, andamento);
    },
    aoEnviar: () => { enviados.current++; },
  });
  async function enviarPara(osId: string, arquivos: File[]): Promise<number> {
    os.current = osId;
    enviados.current = 0;
    await envio.enviar(arquivos);
    return arquivos.length - enviados.current;
  }
  return { envio, enviarPara };
}

export function AnexosNovaOs({ arquivos, onChange, travado }: { arquivos: File[]; onChange: (a: File[]) => void; travado?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [recusados, setRecusados] = useState<string[]>([]);

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const novos = [...(e.target.files ?? [])];
    e.target.value = "";
    const bons: File[] = [], ruins: string[] = [];
    for (const f of novos) {
      const erro = (await ehFoto(f)) ? (f.size > MAX_IMAGEM_VIDEO ? MSG_IMAGEM_GRANDE : null) : await problemaDoAnexo(f).catch(() => "Não foi possível ler o arquivo. Escolha de novo.");
      if (erro) ruins.push(`“${f.name}”: ${erro}`);
      else if (![...arquivos, ...bons].some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) bons.push(f);
    }
    setRecusados(ruins);
    if (bons.length) onChange([...arquivos, ...bons]);
  }

  return (
    <div className="space-y-3" data-anexos-nova-os>
      <input ref={input} type="file" multiple accept={ACEITA} onChange={(e) => void escolher(e)} className="hidden" aria-label="Arquivos da OS" />
      {arquivos.length > 0 && (
        <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
          {arquivos.map((f, i) => {
            const Icone = f.type.startsWith("image/") ? ImageIcon : FileText;
            return (
              <li key={`${f.name}-${f.lastModified}-${i}`} className="flex items-center gap-3 px-3 py-2" data-anexo-escolhido>
                <Icone className="w-4 h-4 shrink-0 text-ink-subtle" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{f.name}</span>
                <span className="shrink-0 text-xs text-ink-muted tabular-nums">{Math.max(0.1, f.size / 1048576).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB</span>
                {!travado && (
                  <button type="button" onClick={() => onChange(arquivos.filter((_, k) => k !== i))} aria-label={`Remover ${f.name}`} className="rounded p-1 text-ink-subtle hover:bg-atrasado-claro hover:text-atrasado">
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {recusados.length > 0 && <ul className="space-y-1 text-sm text-atrasado-texto" role="alert" data-anexos-recusados>{recusados.map((r) => <li key={r} className="break-words">{r}</li>)}</ul>}
      {!travado && <Button type="button" variant="secondary" onClick={() => input.current?.click()} data-escolher-anexos><Paperclip className="w-4 h-4" aria-hidden /> Adicionar anexos</Button>}
      <p className="text-xs text-ink-muted">{TEXTO_LIMITES}</p>
    </div>
  );
}
