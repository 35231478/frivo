"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Image as Foto, Inbox, ReceiptText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { useModulos } from "@/components/providers/modulos-provider";
import { corpoDaLeitura } from "@/components/financeiro/lancamento/ler-documento";
import { guardarDocumento, hrefNovaDespesaComDocumento } from "@/components/financeiro/lancamento/documento-pendente";
import { guardarCompartilhados, lerCompartilhados } from "@/lib/compartilhar/guardados";
import { motivoRecusa, tamanhoLegivel } from "@/lib/compartilhar/regras";
import { PAGINAS_DO_PAINEL } from "@/lib/navegacao/paginas-painel";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";

const URL_FILA = "/financeiro/importacoes";
/** A fila de Importações entra por outro PR: enquanto a página não existe, o caminho é a Nova despesa */
const COM_FILA = PAGINAS_DO_PAINEL.includes(URL_FILA);
const SEM_CONEXAO = "Sem conexão. Os arquivos continuam aqui.";

export function ArquivosCompartilhados({ falhou, comFila = COM_FILA }: { falhou?: boolean; comFila?: boolean }) {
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

  async function mandarParaFila() {
    setOcupado("Enviando…");
    try {
      const form = new FormData();
      for (const a of bons) form.append("arquivo", a);
      const r = await fetch("/api/contas-pagar/importacoes", { method: "POST", body: form });
      const d: { recebidos?: { id: string }[]; repetidos?: { id: string }[]; recusados?: { nome: string; erro: string }[]; erro?: string } = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível enviar para Importações.", "erro"); return; }
      const recebidos = d.recebidos ?? [];
      // A leitura é uma por pedido, como no envio pela tela; a que falhar fica na fila para preencher à mão
      for (const [i, x] of recebidos.entries()) {
        setOcupado(recebidos.length > 1 ? `Lendo ${i + 1} de ${recebidos.length}…` : "Lendo…");
        await fetch(`/api/contas-pagar/importacoes/${x.id}/ler`, { method: "POST" }).catch(() => null);
      }
      const recusados = d.recusados ?? [];
      if (recusados.length) toast(`Não entrou: ${recusados.map((x) => `${x.nome} (${x.erro})`).join("; ")}`, "erro");
      else if (!recebidos.length) toast("O arquivo já estava em Importações.");
      await guardarCompartilhados([]);
      const primeiro = recebidos[0]?.id ?? d.repetidos?.[0]?.id;
      router.push(primeiro ? `${URL_FILA}?aba=pendentes&doc=${encodeURIComponent(primeiro)}` : URL_FILA);
    } catch { toast(SEM_CONEXAO, "erro"); } finally { setOcupado(null); }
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
              {(comFila ? !recusa : !recusa && bons.length > 1) && (
                <Button type="button" size="sm" variant="outline" disabled={!!ocupado} onClick={() => lancar(a)} data-lancar-um>Nova despesa</Button>
              )}
              <button type="button" onClick={() => tirar(a)} disabled={!!ocupado} aria-label={`Remover ${a.name}`}
                className="inline-flex items-center justify-center min-h-11 min-w-11 -mr-2 text-ink-muted hover:text-ink"><X className="w-4 h-4" /></button>
            </li>
          );
        })}
      </ul>
      {bons.length > 0 && (comFila ? (
        <Button type="button" className="max-sm:w-full" onClick={mandarParaFila} loading={!!ocupado} data-mandar-fila>
          <Inbox className="w-4 h-4" /> {ocupado ?? "Enviar à fila de Importações"}
        </Button>
      ) : bons.length === 1 && (
        <div className="flex items-center gap-2">
          <Button type="button" className="max-sm:w-full" onClick={() => lancar(bons[0])} loading={!!ocupado} data-lancar>
            <ReceiptText className="w-4 h-4" /> {ocupado ?? "Abrir na Nova despesa"}
          </Button>
          {!comLeitura && <Dica texto="Com o módulo Frivo IA ligado, os campos entram preenchidos. Sem ele, o arquivo vai no Anexo." rotulo="Leitura do documento" />}
        </div>
      ))}
    </div>
  );
}
