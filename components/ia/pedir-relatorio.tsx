"use client";

import { useState } from "react";
import Link from "next/link";
import { FileSearch } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { MAX_PEDIDO_RELATORIO, hrefSalvarPedido, nomeDoPedido, type OpcaoRelatorio } from "@/lib/ia/pedido-relatorio";

/**
 * Relatórios: pedir o relatório por escrito (Frivo IA). A frase vira o relatório do catálogo com o período e o filtro
 * citados; a pessoa confere o nome e o período antes de abrir. "Abrir para salvar" abre com a barra que guarda em
 * Personalizados. Só com o módulo Frivo IA.
 */
export function PedirRelatorio() {
  const modulos = useModulos();
  const { somenteLeitura } = usePermissoes();
  const [pedido, setPedido] = useState("");
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  const [opcoes, setOpcoes] = useState<OpcaoRelatorio[] | null>(null);
  if (!modulos.tem("frivoIa")) return null;

  async function procurar(e: React.FormEvent) {
    e.preventDefault();
    if (lendo) return;
    if (pedido.trim().length < 3) { setErro("Descreva o relatório."); return; }
    setLendo(true); setErro(""); setOpcoes(null);
    try {
      const r = await fetch("/api/ia/relatorio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedido: pedido.trim() }) });
      const d = await r.json();
      if (r.ok) setOpcoes(d.opcoes ?? []); else setErro(d.erro ?? "Não foi possível procurar o relatório. Tente de novo.");
    } catch { setErro("Sem conexão. Tente de novo."); }
    setLendo(false);
  }

  return (
    <section className="rounded-card border border-surface-border bg-white px-4 py-3 max-sm:px-3" data-pedir-relatorio aria-label="Pedir relatório por escrito">
      <form onSubmit={procurar} className="flex items-end gap-2">
        <div className="min-w-0 flex-1 md:flex md:items-center md:gap-3">
          <label htmlFor="pedido-relatorio" className="max-md:mb-1 block shrink-0 text-sm font-medium text-ink">Pedir relatório por escrito</label>
          <Input id="pedido-relatorio" value={pedido} maxLength={MAX_PEDIDO_RELATORIO} autoComplete="off"
            onChange={(e) => { setPedido(e.target.value); setErro(""); }} placeholder="Ex.: contas a pagar por fornecedor em novembro" aria-invalid={!!erro} />
        </div>
        <button type="submit" className="btn-secondary shrink-0" disabled={lendo} data-procurar-relatorio><FileSearch className="w-4 h-4" aria-hidden /> <span className="max-sm:sr-only">{lendo ? "Pesquisando…" : "Pesquisar"}</span></button>
      </form>
      {erro && <p className="mt-2 text-sm text-atrasado" role="alert">{erro}</p>}
      {opcoes && opcoes.length === 0 && <p className="mt-3 text-sm text-ink-muted" role="status" data-pedido-vazio>Nenhum relatório corresponde ao pedido. Citar o assunto e o período ajuda.</p>}
      {opcoes && opcoes.length > 0 && (
        <ul className="mt-3 divide-y divide-surface-border rounded-lg border border-surface-border" data-opcoes-relatorio>
          {opcoes.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5" data-opcao-relatorio={o.id}>
              <span className="min-w-0 flex-1 basis-40 text-sm"><span className="font-medium text-ink">{o.nome}</span>{o.periodo && <span className="text-ink-muted"> · {o.periodo}</span>}</span>
              {o.personalizavel && !somenteLeitura && <Link href={hrefSalvarPedido(o, nomeDoPedido(o))} className="btn-ghost h-9 px-3 py-0" data-salvar-pedido>Abrir para salvar</Link>}
              <Link href={o.href} target={o.personalizavel ? undefined : "_blank"} className="btn-primary h-9 px-3 py-0" data-abrir-pedido>Abrir</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
