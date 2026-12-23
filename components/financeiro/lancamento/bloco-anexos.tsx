"use client";

import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { Download, FileText, Image as ImageIcon, Loader2, Paperclip, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DIAS_ANEXO_EXCLUIDO, ROTULO_LIMITE_ANEXO } from "@/lib/anexos";
import { enviarArquivo, prepararArquivo } from "@/lib/anexos-enviar";
import { SituacaoDoEnvio, useEnvioAnexos } from "@/components/anexos/envio";
import { AnexosExcluidos } from "@/components/anexos/excluidos";
import { confirmar } from "@/components/ui/avisos";
import { FormField } from "@/components/ui/form-field";
import { Tabs } from "@/components/ui/tabs";
import { tamanhoEmPalavras } from "@/lib/colaborador/documentos";
import {
  ACCEPT_ANEXO_RECEBER, MSG_TIPO_ANEXO_RECEBER, ROTA_RECEBER, ROTA_TRANSFERENCIA, TIPOS_ANEXO_RECEBER, erroDoArquivo, hrefAnexo, motivoAnexoRecusado, type AnexoReceberView,
  type RotaContas,
} from "@/lib/financeiro/anexos-receber";

const PREPARAR_CONTA = { tipos: TIPOS_ANEXO_RECEBER, mensagemTipo: MSG_TIPO_ANEXO_RECEBER };

/**
 * Separa o que a tela aceita do que ela recusa (tipo e tamanho), com a mensagem do primeiro recusado já com o nome do
 * arquivo. O servidor confere de novo pelos bytes.
 */
export function conferirArquivos(lista: readonly File[]): { aceitos: File[]; erro: string | null } {
  const aceitos: File[] = [];
  let erro: string | null = null;
  for (const f of lista) {
    const m = motivoAnexoRecusado({ name: f.name, type: f.type, size: f.size });
    if (m) erro ??= erroDoArquivo(f.name, m);
    else aceitos.push(f);
  }
  return { aceitos, erro };
}

/**
 * Envia os arquivos para a conta, UM por pedido (assim o aviso diz exatamente qual não foi). Devolve os anexos
 * gravados e os que falharam, com o motivo que o servidor deu. `rota`: a das contas do lado (receita ou despesa).
 */
export async function enviarAnexos(contaId: string, arquivos: readonly File[], rota: RotaContas = ROTA_RECEBER): Promise<{ enviados: AnexoReceberView[]; falhas: { nome: string; erro: string }[] }> {
  const enviados: AnexoReceberView[] = [];
  const falhas: { nome: string; erro: string }[] = [];
  for (const f of arquivos) {
    // O XML da NF-e lido em "Ler documento" acompanha a despesa: quem confere que é uma nota é o servidor
    const p = /\.xml$/i.test(f.name) ? { ok: true as const, arquivo: f } : await prepararArquivo(f, PREPARAR_CONTA);
    if (!p.ok) { falhas.push({ nome: f.name, erro: p.erro }); continue; }
    const r = await enviarArquivo<AnexoReceberView[]>(`${rota}/${contaId}/anexos`, p.arquivo);
    if (r.ok) enviados.push(...r.dados);
    else falhas.push({ nome: f.name, erro: semNome(r.erro) });
  }
  return { enviados, falhas };
}
/** O servidor põe o nome na frente ("“x.pdf”: …"); no aviso o nome já vem antes */
const semNome = (m: string) => String(m).replace(/^“[^”]*”:\s*/, "");

/**
 * Escolher ou arrastar PDF e imagem, mais de um. Um <label>: tocar abre o seletor do aparelho. `um`: um arquivo só;
 * `aceita` e `legenda`: outros tipos e limite (o manual do equipamento).
 */
export function EscolherAnexos({ onEscolher, ocupado = false, um = false, aceita = ACCEPT_ANEXO_RECEBER, legenda = `PDF ou imagem, até ${ROTULO_LIMITE_ANEXO} cada` }: {
  onEscolher: (arquivos: File[]) => void; ocupado?: boolean; um?: boolean; aceita?: string; legenda?: string;
}) {
  const [arrastando, setArrastando] = useState(false);
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    const fs = [...(e.dataTransfer?.files ?? [])];
    if (fs.length && !ocupado) onEscolher(um ? fs.slice(0, 1) : fs);
  };
  return (
    <label data-escolher-anexos
      onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)} onDrop={soltar}
      className={cn(
        "flex items-center gap-3 rounded-lg border-2 border-dashed px-4 py-3 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-acento",
        arrastando ? "border-acento bg-acento-claro" : "border-surface-border hover:border-acento/60 hover:bg-surface-alt/40",
        ocupado && "opacity-60 cursor-wait",
      )}>
      <input type="file" multiple={!um} accept={aceita} className="sr-only" disabled={ocupado} data-input-anexos
        // O FormField de fora limpa o erro a cada "digitação"; aqui quem decide o erro é a conferência dos arquivos
        onInput={(e) => e.stopPropagation()}
        onChange={(e) => { e.stopPropagation(); const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) onEscolher(fs); }} />
      <span className="p-2 rounded-full bg-acento-claro text-acento shrink-0" aria-hidden>
        {ocupado ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
      </span>
      <span className="min-w-0 text-sm">
        <span className="block font-medium text-ink">{um ? "Arraste o arquivo aqui ou clique para escolher" : "Arraste os arquivos aqui ou clique para escolher"}</span>
        <span className="block text-xs text-ink-muted">{legenda}</span>
      </span>
    </label>
  );
}

export interface ItemAnexo {
  chave: string;
  nome: string;
  tamanho: number;
  tipo?: string;
  /** Com endereço, o nome vira link de baixar */
  href?: string;
  /** Na gaveta da parcela: é do lançamento */
  doLancamento?: boolean;
}

/** A lista: nome, tamanho e [x] (sem `onRemover`, só leitura). Numa coluna só: cabe no celular sem espremer o nome. */
export function ListaAnexos({ itens, onRemover, removendo, vazio }: {
  itens: readonly ItemAnexo[]; onRemover?: (chave: string) => void; removendo?: string | null; vazio?: string;
}) {
  if (!itens.length) return vazio ? <p className="text-sm text-ink-muted" data-anexos-vazio>{vazio}</p> : null;
  return (
    <ul className="divide-y divide-surface-border text-sm border border-surface-border rounded-lg" data-lista-anexos>
      {itens.map((a) => {
        const Icone = a.tipo?.startsWith("image/") ? ImageIcon : FileText;
        return (
          <li key={a.chave} className="flex items-center gap-3 px-3 py-2" data-anexo={a.chave} data-do-lancamento={a.doLancamento ? "" : undefined}>
            <Icone className="w-4 h-4 text-ink-muted shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              {a.href
                ? <a href={a.href} className="block truncate text-acento hover:underline" title={a.nome} data-baixar-anexo>{a.nome}</a>
                : <span className="block truncate text-ink" title={a.nome}>{a.nome}</span>}
              <span className="block text-xs text-ink-muted" data-tamanho-anexo>
                {tamanhoEmPalavras(a.tamanho)}{a.doLancamento ? " · do lançamento" : ""}
              </span>
            </span>
            {a.href && !onRemover && (
              <a href={a.href} className="p-1.5 rounded-md text-ink-muted hover:text-acento hover:bg-surface-alt shrink-0" aria-label={`Baixar ${a.nome}`}>
                <Download className="w-4 h-4" aria-hidden />
              </a>
            )}
            {onRemover && (
              <button type="button" onClick={() => onRemover(a.chave)} disabled={removendo === a.chave}
                className="p-1.5 rounded-md text-ink-muted hover:text-atrasado-texto hover:bg-surface-alt shrink-0 disabled:opacity-50"
                aria-label={`Remover ${a.nome}`} data-remover-anexo={a.chave}>
                {removendo === a.chave ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <X className="w-4 h-4" aria-hidden />}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * As duas abas do fim do lançamento, como no Conta Azul: "Observações" e "Anexo". Os dois painéis ficam montados (o
 * escondido só some da tela), então trocar de aba não perde o que foi digitado nem os arquivos escolhidos. Sem
 * `anexo` (a despesa, até o contas a pagar ter a tabela), só a aba Observações.
 */
export function AbasObservacoesAnexo({ observacoes, anexo, qtdAnexos = 0, errosAnexo = 0 }: {
  observacoes: ReactNode; anexo?: ReactNode; qtdAnexos?: number; errosAnexo?: number;
}) {
  const [aba, setAba] = useState("observacoes");
  const abas = [
    { id: "observacoes", label: "Observações" },
    ...(anexo ? [{ id: "anexo", label: "Anexo", badge: qtdAnexos, erros: errosAnexo }] : []),
  ];
  // Erro num arquivo com a aba de Observações aberta: a aba Anexo abre sozinha (o erro mora no campo)
  useEffect(() => { if (errosAnexo) setAba("anexo"); }, [errosAnexo]);
  return (
    <div data-abas-observacoes>
      <Tabs tabs={abas} active={aba} onChange={setAba}>
        {(ativa) => (
          <>
            <div className={ativa === "observacoes" ? "" : "hidden"} data-aba-painel="observacoes">{observacoes}</div>
            {anexo && <div className={ativa === "anexo" ? "" : "hidden"} data-aba-painel="anexo">{anexo}</div>}
          </>
        )}
      </Tabs>
    </div>
  );
}

/**
 * Os anexos de uma conta que já existe (o Editar): a lista com baixar e [x], e o escolher/arrastar. Cada arquivo é
 * gravado na hora (como os anexos da OS); o [x] pergunta antes. O erro de um arquivo fica no campo, com o nome dele.
 */
export function AnexosDaConta({ contaId, onQuantidade, rota = ROTA_RECEBER }: { contaId: string; onQuantidade?: (n: number) => void; rota?: RotaContas }) {
  const [anexos, setAnexos] = useState<AnexoReceberView[] | null>(null);
  // A aba "Anexo" mostra quantos arquivos a conta tem, como na Nova receita
  useEffect(() => { if (anexos) onQuantidade?.(anexos.length); }, [anexos, onQuantidade]);
  const [erro, setErro] = useState<string | null>(null);
  const [excluidos, setExcluidos] = useState(0);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const deOnde = rota === ROTA_TRANSFERENCIA ? "da transferência" : rota === "/api/pedidos-compra" ? "desta compra" : "desta conta";

  useEffect(() => {
    let vivo = true;
    fetch(`${rota}/${contaId}/anexos`)
      .then(async (r) => { const j = await r.json().catch(() => null); if (!vivo) return; if (r.ok && Array.isArray(j)) setAnexos(j); else { setAnexos([]); setErro(j?.erro ?? "Não foi possível carregar os anexos. Tente de novo."); } })
      .catch(() => { if (vivo) { setAnexos([]); setErro("Sem conexão. Tente de novo."); } });
    return () => { vivo = false; };
  }, [contaId, rota]);

  const envio = useEnvioAnexos<AnexoReceberView[]>({ url: `${rota}/${contaId}/anexos`, preparar: PREPARAR_CONTA, aoEnviar: (novos) => setAnexos((xs) => [...(xs ?? []), ...novos]) });
  const adicionar = (lista: File[]) => { setErro(null); void envio.enviar(lista); };
  async function recarregar() {
    const j = await fetch(`${rota}/${contaId}/anexos`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (Array.isArray(j)) setAnexos(j);
  }

  async function remover(id: string) {
    const a = anexos?.find((x) => x.id === id);
    if (!a || !(await confirmar({ titulo: "Remover o anexo?", mensagem: `“${a.nome}” sai ${deOnde}${rota === ROTA_TRANSFERENCIA ? ". Esta ação não pode ser desfeita." : ` e pode ser recuperado por ${DIAS_ANEXO_EXCLUIDO} dias.`}`, confirmarTexto: "Remover", perigo: true }))) return;
    setRemovendo(id);
    try {
      const res = await fetch(hrefAnexo(rota, contaId, id), { method: "DELETE" });
      if (res.ok) { setAnexos((xs) => (xs ?? []).filter((x) => x.id !== id)); setErro(null); setExcluidos((n) => n + 1); }
      else setErro((await res.json().catch(() => null))?.erro ?? "Não foi possível remover o anexo. Tente de novo.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setRemovendo(null); }
  }

  return (
    <div className="space-y-3" data-anexos-conta={contaId}>
      <FormField label="Anexos" rotuloOculto error={erro ?? undefined}>
        <EscolherAnexos onEscolher={adicionar} ocupado={envio.enviando} />
      </FormField>
      <SituacaoDoEnvio envio={envio} />
      {anexos === null
        ? <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>
        : <ListaAnexos itens={anexos.map((a) => ({ chave: a.id, nome: a.nome, tamanho: a.tamanho, tipo: a.tipo, href: hrefAnexo(rota, contaId, a.id) }))}
            onRemover={remover} removendo={removendo} vazio="Nenhum anexo." />}
{rota !== ROTA_TRANSFERENCIA && <AnexosExcluidos origem={rota === ROTA_RECEBER ? "CONTA_RECEBER" : rota === "/api/pedidos-compra" ? "PEDIDO_COMPRA" : "CONTA_PAGAR"} donoId={contaId} versao={excluidos} aoRecuperar={() => void recarregar()} />}
    </div>
  );
}
