"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { BarraDaLista } from "@/components/listagem/filtros-lista";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { DesfazerReajuste } from "@/components/contratos/desfazer-reajuste";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { valorSemMoeda } from "@/lib/planilha";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { textoCompetencia, textoIndice, textoPercentual } from "@/lib/contratos/reajuste";
import { textoDoLote } from "@/lib/contratos/reajuste-lote";
import type { LinhaAplicado } from "@/lib/contratos/reajuste-server";

const COLUNAS: ColunaPro[] = [
  { id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" },
  { id: "cliente", titulo: "Cliente · contrato", minimo: 160, obrigatoria: true, classe: "truncate" },
  { id: "aniversario", titulo: "Aniversário", largura: 112 },
  { id: "indice", titulo: "Índice", largura: 128 },
  { id: "de", titulo: "Antes (R$)", largura: 112, alinhar: "direita" },
  { id: "para", titulo: "Depois (R$)", largura: 112, alinhar: "direita" },
  { id: "quando", titulo: "Aplicado", largura: 152 },
  { id: "desfazer", titulo: "Desfazer", largura: 152, fixa: true },
];

/**
 * Os reajustes aplicados há pouco, com o Desfazer de um ou de vários. O que já saiu em cobrança com o valor novo não se
 * desfaz (o servidor confere de novo, um contrato por vez).
 */
export function ReajustesAplicados({ aplicados }: { aplicados: LinhaAplicado[] }) {
  if (!aplicados.length) return null;
  return (
    <SelecaoLinhasProvider idsPagina={aplicados.filter((l) => l.desfazivel).map((l) => l.contratoId)}>
      <Corpo aplicados={aplicados} />
    </SelecaoLinhasProvider>
  );
}

function Corpo({ aplicados }: { aplicados: LinhaAplicado[] }) {
  const router = useRouter();
  const { selecionados, limpar } = useSelecaoLinhas();
  const [ocupado, setOcupado] = useState(false);
  const lote = aplicados.filter((l) => l.desfazivel && selecionados.has(l.contratoId));

  async function desfazerLote() {
    const n = lote.length;
    const ok = await confirmar({
      titulo: n === 1 ? "Desfazer 1 reajuste?" : `Desfazer ${n} reajustes?`,
      mensagem: "Cada contrato volta ao valor de antes, as cobranças previstas acompanham e o aniversário volta para a lista.",
      confirmarTexto: "Desfazer",
    });
    if (!ok) return;
    setOcupado(true);
    const r = { feitos: 0, falhas: [] as { numero: string; erro: string }[] };
    for (const l of lote) {
      try {
        const x = await fetch(`/api/contratos/${l.contratoId}/reajuste`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "DESFAZER", ano: l.ano }),
        });
        const d = await x.json().catch(() => ({}));
        if (x.ok) r.feitos++; else r.falhas.push({ numero: l.numero, erro: d.erro ?? "Não foi possível desfazer. Tente de novo." });
      } catch { r.falhas.push({ numero: l.numero, erro: "Sem conexão. Tente de novo." }); }
    }
    setOcupado(false);
    toast(textoDoLote(r, "reajuste desfeito", "reajustes desfeitos"), r.feitos ? undefined : "erro");
    limpar();
    router.refresh();
  }

  const barra = (
    <span className="flex flex-wrap items-center gap-3">
      <span className="font-medium text-ink">Aplicados há pouco <Dica rotulo="Aplicados há pouco" texto="Os reajustes aplicados nos últimos 60 dias. Desfazer vale enquanto nenhuma cobrança saiu com o valor novo." /></span>
      <span data-total-aplicados>{aplicados.length}</span>
      {lote.length > 0 && (
        <Button type="button" variant="outline" size="sm" loading={ocupado} onClick={desfazerLote} data-desfazer-lote={lote.length}>
          <Undo2 className="w-4 h-4" aria-hidden /> Desfazer {lote.length === 1 ? "1 selecionado" : `${lote.length} selecionados`}
        </Button>
      )}
    </span>
  );
  const Desfazer = ({ l }: { l: LinhaAplicado }) => l.desfazivel
    ? <DesfazerReajuste contratoId={l.contratoId} ano={l.ano} valorAnterior={l.valorAnterior} />
    : <span className="text-[11px] text-ink-subtle" data-ja-cobrado={l.contratoId}>Já cobrado</span>;
  const indice = (l: LinhaAplicado) => `${textoIndice(l.indice)} ${textoPercentual(l.percentual)}`;
  const quando = (l: LinhaAplicado) => `${formatarData(l.aplicadoEm)}${l.porNome ? `, por ${l.porNome}` : ""}`;

  return (
    <div data-reajustes-aplicados>
      <TabelaPro
        tela="contratos-reajustes-aplicados" colunasNoCabecalho colunas={COLUNAS} barra={barra}
        linhas={aplicados.map((l) => ({
          id: `${l.contratoId}-${l.ano}`, atributos: { "data-linha-aplicado": l.contratoId }, titulos: { cliente: l.cliente, quando: quando(l) }, classe: "align-top",
          celulas: {
            sel: l.desfazivel ? <CheckboxSelecao id={l.contratoId} rotulo={l.numero} /> : null,
            cliente: (
              <>
                <p className="font-medium text-ink truncate">{l.cliente}</p>
                <p className="text-[11px] text-ink-subtle truncate"><Link prefetch={false} href={`/contratos/${l.contratoId}`} className="hover:underline">{l.numero}</Link></p>
              </>
            ),
            aniversario: l.aniversario ? textoCompetencia(l.aniversario) : l.ano,
            indice: indice(l),
            de: <span className="text-ink-muted">{valorSemMoeda(l.valorAnterior)}</span>,
            para: <span className="font-semibold text-ink">{valorSemMoeda(l.valorNovo)}</span>,
            quando: (
              <>
                <p>{formatarData(l.aplicadoEm)}</p>
                {l.porNome && <p className="text-[11px] text-ink-subtle truncate">por {l.porNome}</p>}
              </>
            ),
            desfazer: <Desfazer l={l} />,
          },
        }))}
        cartoes={
          <ul className="divide-y divide-surface-border">
            <li><BarraDaLista esquerda={barra} /></li>
            {aplicados.map((l) => (
              <li key={`${l.contratoId}-${l.ano}`} className="px-4 py-3 space-y-1.5" data-linha-aplicado={l.contratoId}>
                <div className="flex items-start gap-2">
                  {l.desfazivel && <span className="pt-0.5"><CheckboxSelecao id={l.contratoId} rotulo={l.numero} /></span>}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink truncate">{l.cliente}</p>
                    <p className="text-xs text-ink-muted truncate"><Link prefetch={false} href={`/contratos/${l.contratoId}`} className="hover:underline">{l.numero}</Link> · {quando(l)}</p>
                  </div>
                  <Desfazer l={l} />
                </div>
                <p className="text-sm text-ink tabular-nums">{formatarMoeda(l.valorAnterior)} → <span className="font-semibold">{formatarMoeda(l.valorNovo)}</span><span className="text-ink-muted"> · {indice(l)}</span></p>
              </li>
            ))}
          </ul>
        }
      />
    </div>
  );
}
