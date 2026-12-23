"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Send } from "lucide-react";
import { EmitirNfseModal } from "@/components/fiscal/nfse-notas";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ListaVazia } from "@/components/listagem/listagem-ui";
import { Button } from "@/components/ui/button";
import { formatarData, formatarMoeda } from "@/lib/utils";
import type { EmAbertoNfse } from "@/lib/nfse/em-aberto-server";

/**
 * Notas fiscais › Em aberto: as faturas aprovadas ainda sem nota, com Emitir NFS-e na própria linha, como no Conta
 * Azul (docs/financeiro/cliques-conta-azul.csv, tarefa 18). A emissão é a mesma janela da fatura.
 */
export function EmAbertoNfseLista({ dados, hrefFaturas, onVoltar }: { dados: EmAbertoNfse; hrefFaturas: string; onVoltar: () => void }) {
  const router = useRouter();
  const { somenteLeitura, pode } = usePermissoes();
  // Sem Financeiro › Medições a fatura não abre: o número fica só como texto
  const abreFatura = pode("financeiro", "medicoes");
  const [emitindo, setEmitindo] = useState<string | null>(null);
  return (
    <div data-em-aberto-nfse>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-surface-border bg-surface-alt/40">
        <p className="text-sm font-semibold text-ink">Faturas sem nota</p>
        <button type="button" onClick={onVoltar} className="text-sm text-acento hover:underline inline-flex items-center gap-1" data-acao="voltar-notas">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden />Ver as notas
        </button>
      </div>
      {!dados.linhas.length ? <ListaVazia mensagem="Nenhuma fatura sem nota no período" /> : (
        <ul className="divide-y divide-surface-border">
          {dados.linhas.map((m) => (
            <li key={m.id} className="p-3 flex flex-wrap items-center justify-between gap-2" data-em-aberto={m.id}>
              <div className="min-w-0">
                <p className="text-sm text-ink truncate">{m.cliente}</p>
                <p className="text-xs text-ink-muted">{abreFatura ? <Link href={m.link} className="text-acento hover:underline">{m.rotulo}</Link> : m.rotulo} · {formatarData(m.criadoEm)}</p>
              </div>
              <div className="flex items-center gap-3 ml-auto">
                <span className="text-sm font-semibold text-ink tabular-nums">{formatarMoeda(m.valor)}</span>
                {!somenteLeitura && <Button type="button" size="sm" variant="secondary" onClick={() => setEmitindo(m.id)} data-emitir-em-aberto={m.id}><Send className="w-4 h-4" aria-hidden />Emitir NFS-e</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {dados.total > dados.linhas.length && (
        <p className="px-3 py-2 border-t border-surface-border text-sm">
          {abreFatura ? <Link href={hrefFaturas} className="text-acento hover:underline" data-ver-todas>Ver as {dados.total} faturas</Link> : <span className="text-ink-muted">{dados.linhas.length} de {dados.total} faturas</span>}
        </p>
      )}
      {emitindo && <EmitirNfseModal medicaoId={emitindo} origem="MEDICAO" onFechar={() => setEmitindo(null)} onEmitido={() => { setEmitindo(null); router.refresh(); }} />}
    </div>
  );
}
