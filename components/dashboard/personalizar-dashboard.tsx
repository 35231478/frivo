"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Eye, EyeOff, RotateCcw } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { cn } from "@/lib/utils";
import { COOKIE_PAINEL, prefPadrao, serializarPreferencia, type BlocoId, type PainelId } from "@/lib/dashboard/blocos";

interface Item { id: BlocoId; titulo: string; descricao: string }

const AJUDA = "Escolha as seções e a ordem. Vale para este navegador. Só aparecem as seções que o seu perfil pode ver.";

/**
 * Liga/desliga e reordena os blocos. A preferência fica num cookie deste navegador
 * (sem banco): o servidor lê o cookie e só consulta os blocos visíveis, já na ordem certa.
 */
export function PersonalizarDashboard({ painel, blocos, ocultosIniciais }: { painel: PainelId; blocos: Item[]; ocultosIniciais: BlocoId[] }) {
  const cookie = COOKIE_PAINEL[painel];
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<Item[]>(blocos);
  const [ocultos, setOcultos] = useState<Set<BlocoId>>(new Set(ocultosIniciais));

  function abrir() { setLista(blocos); setOcultos(new Set(ocultosIniciais)); setAberto(true); }

  function mover(i: number, delta: -1 | 1) {
    const j = i + delta;
    if (j < 0 || j >= lista.length) return;
    const nova = [...lista];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    setLista(nova);
  }

  function alternar(id: BlocoId) {
    setOcultos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  function gravar(valor: string | null) {
    const umAno = 60 * 60 * 24 * 365;
    document.cookie = valor === null
      ? `${cookie}=; path=/; max-age=0; samesite=lax`
      : `${cookie}=${valor}; path=/; max-age=${umAno}; samesite=lax`;
    setAberto(false);
    router.refresh();
  }

  function salvar() {
    // Guarda a ordem completa (inclui blocos de outros perfis na posição padrão)
    const meus = lista.map((b) => b.id);
    const ordem = [...meus, ...prefPadrao(painel).ordem.filter((id) => !meus.includes(id))];
    gravar(serializarPreferencia({ ordem, ocultos: [...ocultos] }));
  }

  const visiveis = lista.length - lista.filter((b) => ocultos.has(b.id)).length;

  return (
    <>
      {/* 18/12 (Visão geral): um link discreto no topo, não um botão */}
      <button type="button" onClick={abrir} data-acao="personalizar-dashboard"
        className="h-9 px-1 text-sm text-ink-muted hover:text-ink hover:underline underline-offset-2">
        Personalizar
      </button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Personalizar painel">
        {/* DSH-07: a explicação sai do corpo e vai para o (i) */}
        <p className="label-uppercase mb-2 flex items-center gap-1" data-personalizar-blocos>
          Seções <Dica texto={AJUDA} rotulo="Personalizar painel" />
        </p>
        <ul className="divide-y divide-surface-border border border-surface-border rounded-lg" data-lista="blocos-dashboard">
          {lista.map((b, i) => {
            const oculto = ocultos.has(b.id);
            return (
              <li key={b.id} data-item-bloco={b.id} className={cn("flex items-center gap-2 px-3 py-2.5", oculto && "bg-surface-alt")}>
                <button type="button" onClick={() => alternar(b.id)} aria-pressed={!oculto}
                  aria-label={oculto ? `Mostrar ${b.titulo}` : `Ocultar ${b.titulo}`}
                  className={cn("p-1.5 rounded-md shrink-0", oculto ? "text-ink-subtle hover:bg-white" : "text-primary-600 hover:bg-primary-50")}>
                  {oculto ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-medium", oculto ? "text-ink-subtle line-through" : "text-ink")}>{b.titulo}</p>
                  <p className="text-xs text-ink-subtle truncate">{b.descricao}</p>
                </div>
                <div className="flex shrink-0">
                  <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir ${b.titulo}`}
                    className="p-1.5 rounded-md text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
                  <button type="button" onClick={() => mover(i, 1)} disabled={i === lista.length - 1} aria-label={`Descer ${b.titulo}`}
                    className="p-1.5 rounded-md text-ink-muted hover:bg-surface-alt disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2 mt-4">
          <Button type="button" variant="ghost" onClick={() => gravar(null)}><RotateCcw className="w-4 h-4" /> Restaurar padrão</Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button type="button" onClick={salvar} disabled={visiveis === 0} data-acao="salvar-dashboard">Salvar</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
