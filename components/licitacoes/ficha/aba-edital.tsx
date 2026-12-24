"use client";

import { useState } from "react";
import { Check, FileText, RotateCcw, ScanText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { formatarDataHora, formatarMoeda } from "@/lib/utils";
import { nomeDaData } from "@/lib/licitacoes/datas";
import { ROTULO_TIPO_ACHADO, TIPOS_ACHADO, type TipoAchado } from "@/lib/licitacoes/leitura";
import { tipoDocumento } from "@/lib/documentos-empresa/tipos";
import type { AchadoDaFicha } from "@/lib/licitacoes/ficha-servidor";
import { Bloco, Origem, num, type PropsAba } from "@/components/licitacoes/ficha/comum";

const dataBr = (d: string) => d.split("-").reverse().join("/");

/** O que o achado traz além do texto: a data, o documento, a quantidade */
function detalheDoAchado(a: AchadoDaFicha): string | null {
  const d = a.detalhe;
  if (a.tipo === "PRAZO") {
    const nome = d.tipoData === "SESSAO" ? "Sessão" : nomeDaData(d.tipoData ?? "OUTRA", null);
    return [nome, d.data ? `${dataBr(d.data)}${d.hora ? ` ${d.hora}` : ""}` : null].filter(Boolean).join(" · ");
  }
  if (a.tipo === "EXIGENCIA") return d.tipoDocumento ? tipoDocumento(d.tipoDocumento)?.nome ?? null : null;
  if (a.tipo === "ITEM") {
    return [
      [d.lote && `Lote ${d.lote}`, d.numeroItem && `Item ${d.numeroItem}`].filter(Boolean).join(" · ") || null,
      d.quantidade != null ? `${num(d.quantidade, 3)} ${d.unidade ?? ""}`.trim() : null,
      d.precoReferencia != null ? `Referência ${formatarMoeda(d.precoReferencia)}` : null,
    ].filter(Boolean).join(" · ");
  }
  return null;
}

const TOM_SITUACAO = { SUGERIDO: "previsto", ACEITO: "ok", DESCARTADO: "atrasado" } as const;
const ROTULO_SITUACAO = { SUGERIDO: "Para revisar", ACEITO: "Aceito", DESCARTADO: "Descartado" } as const;

/**
 * Licitações › ficha › Edital: a leitura do PDF do edital (resumo, prazos, exigências, riscos e itens), cada achado
 * com a página e o trecho de onde saiu. Nada entra na licitação sem a pessoa aceitar; desfazer devolve à revisão.
 */
export function AbaEdital({ f, podeEditar, acao, recarregar, temIA }: PropsAba & { temIA: boolean }) {
  const l = f.licitacao;
  const [lendo, setLendo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const podeLer = podeEditar && temIA && !!l.arquivo;
  const paraRevisar = f.achados.filter((a) => a.situacao === "SUGERIDO").length;

  async function ler() {
    if (f.achados.some((a) => a.situacao === "SUGERIDO") && !(await confirmar({ titulo: "Ler de novo", mensagem: "Os achados ainda não aceitos são trocados pela nova leitura.", confirmarTexto: "Ler de novo" }))) return;
    setLendo(true);
    const r = await fetch(`/api/licitacoes/${l.id}/edital/ler`, { method: "POST" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setLendo(false);
    if (!r) { toast("Sem conexão: o edital não foi lido. Tente de novo.", "erro"); return; }
    if (!r.ok) { toast(d?.erro ?? "Não foi possível ler o edital. Tente de novo.", "erro"); return; }
    toast(d.achados ? `${d.achados} achados para revisar.` : "Nenhum achado no edital.");
    if (d.cortada) toast("Parte do edital ficou de fora. Confira as páginas finais.", "info");
    await recarregar();
  }
  async function fazer(chave: string, corpo: Record<string, unknown>, msg: string | null) {
    setOcupado(chave); await acao(corpo, msg); setOcupado(null);
  }

  return (
    <div className="space-y-4" data-aba-edital>
      <Bloco titulo="Leitura do edital" dado="leitura"
        acoes={podeLer ? (
          <Button size="sm" loading={lendo} onClick={() => void ler()} data-ler-edital>
            {!lendo && <ScanText className="w-4 h-4" aria-hidden />} {lendo ? "Lendo o edital" : f.achados.length ? "Ler de novo" : "Ler o edital"}
          </Button>
        ) : null}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
          {l.arquivo
            ? <a href={`/api/licitacoes/${l.id}/arquivo?inline=1`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-acento hover:underline"><FileText className="w-4 h-4" aria-hidden /> {l.arquivo.nome}</a>
            : <span data-sem-edital>Sem edital anexado. Anexe o PDF em Editar.</span>}
          {l.leituraEm && <span data-lido-em>Lido em {formatarDataHora(l.leituraEm)}</span>}
          {paraRevisar > 0 && <StatusPill tom="atencao" tamanho="sm" data-para-revisar>{paraRevisar} para revisar</StatusPill>}
          <Dica texto="A leitura sugere; nada entra na licitação sem aceitar. Confira cada achado na página indicada do edital." rotulo="Sobre a leitura" />
        </div>
        {lendo && <p className="text-xs text-ink-muted" role="status">Um edital longo leva alguns minutos.</p>}
        {!temIA && podeEditar && l.arquivo && <p className="text-xs text-ink-muted" data-sem-ia>Ligue o módulo Frivo IA para ler o edital.</p>}
      </Bloco>

      {TIPOS_ACHADO.map((tipo: TipoAchado) => {
        const doTipo = f.achados.filter((a) => a.tipo === tipo);
        if (!doTipo.length) return null;
        const aceitaveis = doTipo.filter((a) => a.situacao === "SUGERIDO" && !a.bloqueio).length;
        return (
          <Bloco key={tipo} titulo={`${ROTULO_TIPO_ACHADO[tipo]} (${doTipo.length})`} dado={`achados-${tipo}`}
            acoes={podeEditar && aceitaveis > 1 ? (
              <Button size="sm" variant="outline" loading={ocupado === `grupo-${tipo}`} data-aceitar-grupo={tipo}
                onClick={() => void fazer(`grupo-${tipo}`, { acao: "achado.aceitarGrupo", tipo }, `${aceitaveis} aceitos.`)}>
                <Check className="w-4 h-4" aria-hidden /> Aceitar {aceitaveis}
              </Button>
            ) : null}>
            <ul className="divide-y divide-surface-border">
              {doTipo.map((a) => {
                const det = detalheDoAchado(a);
                return (
                  <li key={a.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-start" data-achado={a.id} data-situacao={a.situacao}>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className={`text-sm ${a.situacao === "DESCARTADO" ? "text-ink-muted line-through" : "text-ink"} whitespace-pre-line`}>{a.texto}</p>
                      {det && <p className="text-xs font-medium text-ink" data-achado-detalhe>{det}</p>}
                      <Origem pagina={a.pagina} trecho={a.trecho} licitacaoId={l.id} />
                      {a.bloqueio && <p className="text-xs text-atencao-texto" data-achado-bloqueio>{a.bloqueio}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <StatusPill tom={TOM_SITUACAO[a.situacao]} tamanho="sm">{ROTULO_SITUACAO[a.situacao]}</StatusPill>
                      {podeEditar && a.situacao === "SUGERIDO" && (
                        <>
                          {!a.bloqueio && (
                            <Button size="sm" variant="outline" loading={ocupado === a.id} data-aceitar={a.id}
                              onClick={() => void fazer(a.id, { acao: "achado.aceitar", alvoId: a.id }, "Achado aceito.")}>
                              <Check className="w-4 h-4" aria-hidden /> Aceitar
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" disabled={ocupado === a.id} aria-label="Descartar" data-descartar={a.id}
                            onClick={() => void fazer(a.id, { acao: "achado.descartar", alvoId: a.id }, null)}>
                            <X className="w-4 h-4" aria-hidden />
                          </Button>
                        </>
                      )}
                      {podeEditar && a.situacao !== "SUGERIDO" && (
                        <Button size="sm" variant="ghost" loading={ocupado === a.id} data-desfazer={a.id}
                          onClick={() => void fazer(a.id, { acao: "achado.desfazer", alvoId: a.id }, a.situacao === "ACEITO" ? "Aceite desfeito." : "Achado de volta à revisão.")}>
                          <RotateCcw className="w-4 h-4" aria-hidden /> Desfazer
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Bloco>
        );
      })}
      {!f.achados.length && l.arquivo && <p className="text-sm text-ink-muted" data-sem-achados>O edital ainda não foi lido.</p>}
    </div>
  );
}
