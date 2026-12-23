"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Image as Foto, Inbox, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { useModulos } from "@/components/providers/modulos-provider";
import { corpoDaLeitura } from "@/components/financeiro/lancamento/ler-documento";
import { enviarParaFila } from "@/components/financeiro/importacoes/fila-importacoes";
import { guardarDocumento, hrefNovaDespesaComDocumento } from "@/components/financeiro/lancamento/documento-pendente";
import { guardarCompartilhados, lerCompartilhados } from "@/lib/compartilhar/guardados";
import { motivoRecusa, tamanhoLegivel } from "@/lib/compartilhar/regras";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";

const SEM_CONEXAO = "Sem conexão. Os arquivos continuam aqui.";

export function ArquivosCompartilhados({ falhou }: { falhou?: boolean }) {
  const router = useRouter();
  const comLeitura = useModulos().tem("frivoIa");
  const [arquivos, setArquivos] = useState<File[] | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  useEffect(() => { lerCompartilhados().then(setArquivos).catch(() => setArquivos([])); }, []);

  const bons = (arquivos ?? []).filter((a) => !motivoRecusa(a));

  async function tirar(a: File) {
    const resto = (arquivos ?? []).filter((x) => x !== a);
    setArquivos(resto);
    await guardarCompartilhados(resto);
  }

  /** Lê o documento e abre a Nova despesa preenchida; sem leitura, abre só com o arquivo no Anexo */
  async function lancar(a: File) {
    setOcupado("Lendo…");
    try {
      const { corpo, arquivo } = await corpoDaLeitura(a);
      let leitura: LeituraCompleta | null = null;
      if (comLeitura) {
        const r = await fetch("/api/contas-pagar/ler-documento", { method: "POST", body: corpo });
        const d = await r.json().catch(() => ({}));
        if (r.ok) leitura = d as LeituraCompleta;
        else toast(typeof d?.erro === "string" ? d.erro : "Não foi possível ler o documento. O arquivo vai no Anexo.", "erro");
      }
      const id = guardarDocumento(leitura, arquivo);
      await guardarCompartilhados((arquivos ?? []).filter((x) => x !== a));
      router.push(hrefNovaDespesaComDocumento(id));
    } catch { toast(SEM_CONEXAO, "erro"); } finally { setOcupado(null); }
  }

  /** O mesmo envio da tela de Importações. A foto vai reduzida, como no Ler documento: a da câmera passa do limite de envio */
  async function mandarParaFila() {
    setOcupado("Enviando…");
    try {
      const envio = await Promise.all(bons.map(async (a) => (await corpoDaLeitura(a)).arquivo));
      const primeiro = await enviarParaFila(envio, (feitos, total) => setOcupado(total > 1 ? `Lendo ${feitos + 1} de ${total}…` : "Lendo…"));
      // Nada entrou: os arquivos continuam aqui, e o motivo já apareceu
      if (!primeiro) return;
      await guardarCompartilhados([]);
      router.push(`/financeiro/importacoes?aba=pendentes&doc=${encodeURIComponent(primeiro)}`);
    } finally { setOcupado(null); }
  }

  if (!arquivos) return <p className="text-sm text-ink-muted" role="status">Carregando…</p>;
  if (!arquivos.length) {
    return (
      <div className="card px-4 py-8 text-center text-sm text-ink-muted" data-sem-compartilhado>
        {falhou ? "O arquivo não chegou. Compartilhe de novo." : "Nenhum arquivo compartilhado."}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <ul className="card divide-y divide-surface-border" data-compartilhados>
        {arquivos.map((a, i) => {
          const recusa = motivoRecusa(a);
          const Icone = a.type.startsWith("image/") ? Foto : FileText;
          return (
            <li key={i} className="flex items-center gap-3 px-4 py-3" data-compartilhado>
              <Icone className="w-5 h-5 shrink-0 text-ink-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{a.name}</p>
                <p className={recusa ? "text-xs text-atrasado-texto" : "text-xs text-ink-muted"}>{recusa ?? tamanhoLegivel(a.size)}</p>
              </div>
              {!recusa && (
                <Button type="button" size="sm" variant="outline" disabled={!!ocupado} onClick={() => lancar(a)} data-lancar-um>Nova despesa</Button>
              )}
              <button type="button" onClick={() => tirar(a)} disabled={!!ocupado} aria-label={`Remover ${a.name}`}
                className="inline-flex items-center justify-center min-h-11 min-w-11 -mr-2 text-ink-muted hover:text-ink"><X className="w-4 h-4" /></button>
            </li>
          );
        })}
      </ul>
      {bons.length > 0 && (
        <Button type="button" className="max-sm:w-full" onClick={mandarParaFila} loading={!!ocupado} data-mandar-fila>
          <Inbox className="w-4 h-4" /> {ocupado ?? "Enviar à fila de Importações"}
        </Button>
      )}
    </div>
  );
}
