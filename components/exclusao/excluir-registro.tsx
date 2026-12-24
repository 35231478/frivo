"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { BOTAO_NOME } from "@/components/ui/acoes-linha";
import { cn } from "@/lib/utils";
import { TIPOS_EXCLUIVEIS, type PreviaExclusao, type TipoExcluivel } from "@/lib/exclusao/tipos";

type Alvo = {
  tipo: TipoExcluivel;
  id: string;
  /** Como o registro aparece na pergunta: "OBR-0003", "Equipe Norte" */
  nome: string;
  /** Para onde ir depois (a ficha do registro deixa de existir) */
  voltarPara?: string;
  aoExcluir?: () => void;
};

/**
 * CE-01: Excluir de vez o que foi criado por engano. Confere o uso antes de perguntar: sem uso, confirma e apaga; em
 * uso, o motivo aparece numa janela (não num title, que não existe no toque). Serve menu, linha e cabeçalho.
 */
export function useExcluirRegistro({ tipo, id, nome, voltarPara, aoExcluir }: Alvo) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const { singular, feminino } = TIPOS_EXCLUIVEIS[tipo];
  const o = feminino ? "a" : "o";
  const url = `/api/exclusao/${tipo}/${encodeURIComponent(id)}`;

  async function excluir() {
    setOcupado(true);
    try {
      const res = await fetch(url, { cache: "no-store" });
      const p = (await res.json().catch(() => null)) as (PreviaExclusao & { erro?: string }) | null;
      if (!res.ok || !p) { toast(p?.erro ?? "Não foi possível conferir o uso. Tente de novo.", "erro"); return; }
      if (!p.podeExcluir) {
        await confirmar({ titulo: `Não dá para excluir ${o} ${singular}`, mensagem: p.motivo ?? "Em uso.", confirmarTexto: "Fechar", soAviso: true });
        return;
      }
      if (!(await confirmar({
        titulo: `Excluir ${o} ${singular}?`, mensagem: p.leva ? `${nome} sai de vez, com ${p.leva}. Não dá para desfazer.` : `${nome}: sem uso, sai de vez. Não dá para desfazer.`,
        confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true,
      }))) return;
      const r = await fetch(url, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
      toast(`${singular[0].toUpperCase()}${singular.slice(1)} excluíd${o}.`);
      aoExcluir?.();
      if (voltarPara) router.replace(voltarPara);
      if (voltarPara || !aoExcluir) router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(false); }
  }
  return { excluir, ocupado };
}

/** Pode oferecer o Excluir? (o servidor confere de novo) */
export function usePodeExcluir(tipo: TipoExcluivel) {
  const { pode } = usePermissoes();
  const { modulo, acao } = TIPOS_EXCLUIVEIS[tipo];
  return pode(modulo, acao);
}

export function ExcluirRegistro({ variante = "icone", permitido, className, ...alvo }: Alvo & {
  /** "nome": o botão com o nome escrito, nas listas de Configurações */
  variante?: "icone" | "botao" | "nome";
  /** Permissão já decidida pela tela (módulo com regra própria) */
  permitido?: boolean;
  className?: string;
}) {
  const padrao = usePodeExcluir(alvo.tipo);
  const { excluir, ocupado } = useExcluirRegistro(alvo);
  if (!(permitido ?? padrao)) return null;
  const Icone = ocupado ? Loader2 : Trash2;
  const icone = <Icone className={cn("w-4 h-4", ocupado && "animate-spin")} aria-hidden />;
  const clique = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); void excluir(); };
  if (variante === "nome") return (
    <button type="button" onClick={clique} disabled={ocupado} title={`Excluir ${alvo.nome}`} aria-label={`Excluir ${alvo.nome}`} data-excluir-registro={alvo.tipo}
      className={cn(BOTAO_NOME, "text-atrasado-texto hover:border-atrasado/40 hover:bg-atrasado-claro disabled:opacity-50", className)}>Excluir</button>
  );
  return variante === "icone" ? (
    <button type="button" onClick={clique} disabled={ocupado} title="Excluir" aria-label={`Excluir ${alvo.nome}`} data-excluir-registro={alvo.tipo}
      className={cn("p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-surface-alt disabled:opacity-50", ALVO_TOQUE, className)}>{icone}</button>
  ) : (
    <button type="button" onClick={clique} disabled={ocupado} data-excluir-registro={alvo.tipo}
      className={cn("inline-flex items-center gap-1.5 text-sm border rounded-lg px-3 py-2 min-h-[44px] bg-white text-atrasado border-atrasado/20 hover:bg-atrasado-claro disabled:opacity-50", className)}>
      {icone} Excluir
    </button>
  );
}

/** O mesmo, como item do menu "Mais ações" */
export function ItemExcluirRegistro({ fechar, permitido, ...alvo }: Alvo & { fechar: () => void; permitido?: boolean }) {
  const padrao = usePodeExcluir(alvo.tipo);
  const { excluir } = useExcluirRegistro(alvo);
  if (!(permitido ?? padrao)) return null;
  return <ItemMenu id="excluir" icone={Trash2} perigo dados={{ "data-excluir-registro": alvo.tipo }} onClick={() => { fechar(); void excluir(); }}>Excluir</ItemMenu>;
}
