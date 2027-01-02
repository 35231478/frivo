"use client";

/**
 * O equipamento de cada linha do orçamento: um toque na linha, a lista dos equipamentos do cliente (do local escolhido
 * primeiro) e pronto. Sem equipamento cadastrado para o cliente, nada aparece. A escolha não muda quantidade nem preço.
 */
import { createContext, useContext, useMemo, useState } from "react";
import { AirVent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { EquipamentosCobertos, type EquipamentoDaProposta } from "@/components/orcamento/equipamentos-cobertos";
import { idsDeEquipamento, listaDeNomes } from "@/lib/orcamentos/equipamentos-do-item";
import { cn } from "@/lib/utils";

interface DoCliente { clienteId: string; lista: EquipamentoDaProposta[]; localId: string | null }
const Ctx = createContext<DoCliente | null>(null);

export function EquipamentosDaLinhaProvider({ clienteId, equipamentos, localId, children }: { clienteId: string; equipamentos: EquipamentoDaProposta[]; localId: string | null; children: React.ReactNode }) {
  const valor = useMemo(() => ({ clienteId, lista: equipamentos, localId }), [clienteId, equipamentos, localId]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/** Com o local escolhido, só os equipamentos dele e os que a linha já tem; local sem equipamento, os do cliente */
export function oferecidos(lista: EquipamentoDaProposta[], localId: string | null, marcados: readonly string[]): EquipamentoDaProposta[] {
  if (!localId || !lista.some((e) => e.localId === localId)) return lista;
  const ja = new Set(marcados);
  return lista.filter((e) => e.localId === localId || ja.has(e.id));
}

export function EquipamentosDaLinha({ ids, item, onChange }: { ids: readonly string[] | null | undefined; item: string; onChange: (ids: string[]) => void }) {
  const c = useContext(Ctx);
  const [aberto, setAberto] = useState(false);
  if (!c?.lista.length) return null;
  const marcados = idsDeEquipamento(ids);
  const nomes = c.lista.filter((e) => marcados.includes(e.id)).map((e) => e.curto ?? e.rotulo);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-equipamentos-da-linha={nomes.length}
        aria-label={`Equipamentos de ${item || "item"}${nomes.length ? `: ${listaDeNomes(nomes, Infinity)}` : ""}`}
        className={cn("inline-flex min-h-11 max-w-full items-center gap-1 rounded px-1 text-left text-[11px] font-medium hover:text-primary-600 sm:min-h-0",
          nomes.length ? "text-ink-muted sm:order-first" : "text-ink-subtle transition-opacity focus:opacity-100 sm:opacity-0 sm:group-focus-within/linha:opacity-100 sm:group-hover/linha:opacity-100")}>
        <AirVent className="h-3 w-3 shrink-0" aria-hidden />
        <span className="min-w-0 [overflow-wrap:anywhere]">{nomes.length ? listaDeNomes(nomes) : "Equipamento"}</span>
      </button>
      {aberto && <EscolherEquipamentos clienteId={c.clienteId} lista={oferecidos(c.lista, c.localId, marcados)} item={item} iniciais={marcados}
        onFechar={() => setAberto(false)} onSalvar={(novos) => { onChange(novos); setAberto(false); }} />}
    </>
  );
}

function EscolherEquipamentos({ clienteId, lista, item, iniciais, onFechar, onSalvar }: {
  clienteId: string; lista: EquipamentoDaProposta[]; item: string; iniciais: string[]; onFechar: () => void; onSalvar: (ids: string[]) => void;
}) {
  const [ids, setIds] = useState(iniciais);
  return (
    <Modal aberto onFechar={onFechar} titulo="Equipamentos do item" tamanho="media">
      <div className="space-y-3" data-escolher-equipamentos>
        {item && <p className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{item}</p>}
        <EquipamentosCobertos clienteId={clienteId} equipamentos={lista} locais={[]} selecionados={ids} onChange={setIds} />
      </div>
      <RodapeJanela>
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="button" onClick={() => onSalvar(ids)} data-salvar-equipamentos>Aplicar</Button>
      </RodapeJanela>
    </Modal>
  );
}
