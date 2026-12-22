"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Loader2, Plus, Tag } from "lucide-react";
import { cn } from "@/lib/utils";
import { confirmar, toast } from "@/components/ui/avisos";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { useSelecaoMassa } from "@/components/acoes-massa/selecao";
import { MSG_UM_PERFIL, PERFIS, rotuloPerfil, type IdPerfil, type Perfis } from "@/lib/clientes/perfis";
import type { Alvo, Desfazer } from "@/lib/clientes/perfis-server";
import { plural } from "@/lib/texto/plural";

/** O que a pessoa pode trocar (o servidor confere de novo, por cadastro) */
export interface PodeEtiqueta { cliente: boolean; clienteCriar: boolean; fornecedor: boolean }

const podeTrocar = (pode: PodeEtiqueta, alvo: Alvo["tipo"], perfil: IdPerfil) =>
  perfil === "fornecedor" ? pode.fornecedor : alvo === "fornecedor" ? pode.clienteCriar : pode.cliente;

interface Resposta { feitos?: number; desfazer?: Desfazer[]; recusados?: { nome: string; motivo: string }[]; precisaConfirmar?: boolean; avisos?: { nome: string; aviso: string }[]; erro?: string }

async function enviar(corpo: unknown): Promise<{ ok: boolean; status: number; r: Resposta }> {
  try {
    const res = await fetch("/api/cadastros-perfis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    return { ok: res.ok, status: res.status, r: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, status: 0, r: { erro: "Erro de conexão. Tente de novo." } };
  }
}

/**
 * Troca a etiqueta de um ou mais cadastros: tirar com conta em aberto pergunta antes; no fim, o toast com Desfazer.
 * Devolve se algo mudou (a lista recarrega).
 */
export async function trocarEtiqueta(itens: Alvo[], perfil: IdPerfil, marcar: boolean, aoMudar: () => void): Promise<boolean> {
  let { ok, status, r } = await enviar({ itens, perfil, marcar });
  if (status === 409 && r.precisaConfirmar) {
    const avisos = r.avisos ?? [];
    const lista = avisos.slice(0, 4).map((a) => a.aviso).join("\n");
    const resto = avisos.length > 4 ? `\nE mais ${avisos.length - 4}.` : "";
    const sim = await confirmar({ titulo: `Tirar a etiqueta ${rotuloPerfil(perfil)}`, mensagem: lista + resto, confirmarTexto: "Tirar mesmo assim", perigo: true });
    if (!sim) return false;
    ({ ok, status, r } = await enviar({ itens, perfil, marcar, confirmar: true }));
  }
  if (!ok) { toast(r.erro ?? "Não foi possível trocar a etiqueta.", "erro"); return false; }
  const feitos = r.feitos ?? 0;
  const recusados = r.recusados ?? [];
  if (feitos) {
    const desfazer = r.desfazer ?? [];
    const texto = `Etiqueta ${rotuloPerfil(perfil)} ${marcar ? "marcada" : "desmarcada"}${itens.length > 1 ? ` em ${plural(feitos, "cadastro", "cadastros")}` : ""}.`;
    toast(texto, "sucesso", desfazer.length ? {
      rotulo: "Desfazer",
      onClick: async () => {
        const d = await enviar({ desfazer });
        if (d.ok) { toast("Troca desfeita.", "info"); aoMudar(); } else toast(d.r.erro ?? "Não foi possível desfazer.", "erro");
      },
    } : undefined);
  }
  if (recusados.length) toast(recusados.length === 1 ? `${recusados[0].nome}: ${recusados[0].motivo}` : `${plural(recusados.length, "cadastro ficou", "cadastros ficaram")} como estava: ${recusados[0].motivo}`, "erro");
  if (!feitos && !recusados.length) toast("Nada mudou: os cadastros já estavam assim.", "info");
  if (feitos) aoMudar();
  return feitos > 0;
}

/**
 * As etiquetas Cliente e Fornecedor na linha da lista. A marcada aparece cheia; a outra, tracejada. Um clique troca
 * (com a confirmação quando há conta em aberto e o Desfazer no toast). Sem permissão, a etiqueta não muda.
 */
export function EtiquetasPerfil({ alvo, nome, perfis, pode }: { alvo: Alvo; nome: string; perfis: Perfis; pode: PodeEtiqueta }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<IdPerfil | null>(null);
  async function clicar(e: React.MouseEvent, perfil: IdPerfil) {
    e.preventDefault(); e.stopPropagation();
    const marcar = !perfis[perfil];
    // Pelo menos uma etiqueta: tirar a única não grava (o servidor também recusa)
    if (!marcar && !perfis[perfil === "cliente" ? "fornecedor" : "cliente"]) { toast(MSG_UM_PERFIL, "erro"); return; }
    setOcupado(perfil);
    try { await trocarEtiqueta([alvo], perfil, marcar, () => router.refresh()); } finally { setOcupado(null); }
  }
  return (
    <span className="inline-flex items-center gap-1" data-etiquetas-perfil>
      {PERFIS.map(({ id, rotulo }) => {
        const marcada = perfis[id];
        const permitido = podeTrocar(pode, alvo.tipo, id);
        // Sem permissão: a marcada aparece só como etiqueta; a desmarcada não aparece
        if (!permitido && !marcada) return null;
        const Icone = ocupado === id ? Loader2 : marcada ? Check : Plus;
        const titulo = !permitido ? rotulo : marcada ? `Tirar a etiqueta ${rotulo} de ${nome}` : `Marcar ${nome} como ${rotulo}`;
        return (
          <button key={id} type="button" disabled={!permitido || !!ocupado} aria-pressed={marcada} title={titulo} aria-label={titulo}
            onClick={(e) => clicar(e, id)} data-etiqueta-perfil={id} data-marcada={marcada ? "1" : "0"}
            className={cn("inline-flex items-center gap-0.5 min-h-[24px] text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap transition-colors",
              "relative before:absolute before:-inset-y-2.5 before:-inset-x-0.5 before:content-['']",
              marcada ? "bg-primary-50 text-primary-700 border border-primary-100" : "border border-dashed border-surface-campo text-ink-subtle hover:text-primary-700 hover:border-primary-300",
              permitido ? "cursor-pointer" : "cursor-default")}>
            {permitido && <Icone className={cn("w-2.5 h-2.5", ocupado === id && "animate-spin")} aria-hidden />}
            {rotulo}
          </button>
        );
      })}
    </span>
  );
}

/** Na barra das ações em massa: marcar ou tirar a etiqueta de todos os selecionados, com Desfazer */
export function PerfisEmLote({ pode }: { pode: PodeEtiqueta }) {
  const sel = useSelecaoMassa();
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const itens: Alvo[] = [...sel.selecionados].map((k) => (k.startsWith("f:") ? { tipo: "fornecedor", id: k.slice(2) } : { tipo: "cliente", id: k }));
  const opcoes = PERFIS.flatMap(({ id, rotulo }) => {
    const permitido = id === "fornecedor" ? pode.fornecedor : pode.cliente || pode.clienteCriar;
    return permitido ? [{ id, rotulo, marcar: true }, { id, rotulo, marcar: false }] : [];
  });
  if (!opcoes.length || !itens.length) return null;
  async function aplicar(perfil: IdPerfil, marcar: boolean) {
    setOcupado(true);
    try {
      const mudou = await trocarEtiqueta(itens, perfil, marcar, () => router.refresh());
      if (mudou) sel.limpar();
    } finally { setOcupado(false); }
  }
  return (
    <MenuAcoes rotulo="Etiqueta" largura="min-w-56" ocupado={ocupado} dadosGatilho={{ "data-etiqueta-lote": "" }}
      gatilho={<span className="inline-flex items-center gap-1.5"><Tag className="w-4 h-4" aria-hidden /> Etiqueta <ChevronDown className="w-3.5 h-3.5" aria-hidden /></span>}
      classeGatilho="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white hover:bg-surface-page px-3 py-1.5 text-sm font-medium">
      {(fechar) => opcoes.map((o) => (
        <ItemMenu key={`${o.id}-${o.marcar}`} id={`etiqueta-${o.marcar ? "marcar" : "tirar"}-${o.id}`} icone={o.marcar ? Plus : Tag} dados={{ "data-etiqueta-lote-opcao": `${o.marcar ? "marcar" : "tirar"}-${o.id}` }}
          onClick={() => { fechar(); void aplicar(o.id, o.marcar); }}>
          {o.marcar ? `Marcar como ${o.rotulo}` : `Tirar a etiqueta ${o.rotulo}`}
        </ItemMenu>
      ))}
    </MenuAcoes>
  );
}
