"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileUp, Loader2, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { corpoDaLeitura } from "@/components/financeiro/lancamento/ler-documento";
import { tituloDuplicidade } from "@/components/financeiro/lancamento/ler-documento";
import { tituloJaLancada } from "@/components/financeiro/lancamento/nova-receita";
import { adicionarNaFila, atualizarNaFila, removerDaFila, useFilaImportacao, type ItemImportacao } from "@/components/financeiro/lancamento/fila-importacao";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { nomeDoDocumento, nomeLegivel } from "@/lib/financeiro/documento-despesa";
import { nomeDoDocumentoReceita } from "@/lib/financeiro/documento-receita";
import type { LeituraReceitaCompleta } from "@/lib/financeiro/documento-receita-server";
import type { LeituraCompleta } from "@/lib/financeiro/documento-despesa-server";
import {
  MAX_ARQUIVOS_IMPORTACAO, ROTA_LEITURA, ROTULO_ESTADO, TEXTO_IMPORTACAO, avisoExcesso, hrefNovaDaImportacao, type TipoImportacaoIa,
} from "@/lib/financeiro/importacao-ia";

/** O que a fila mostra de cada documento lido: o documento, quem paga ou recebe, valor, vencimento e os avisos */
export interface ResumoImportacao {
  documento: string;
  contraparte: string | null;
  /** Lido, mas fora do cadastro da empresa (a Nova pede para cadastrar) */
  foraDoCadastro: boolean;
  valor: number | null;
  vencimento: string | null;
  alertas: string[];
}

export function resumoDaImportacao(tipo: TipoImportacaoIa, leitura: unknown): ResumoImportacao {
  if (tipo === "receita") {
    const lc = leitura as LeituraReceitaCompleta;
    const l = lc.leitura;
    const dup = tituloJaLancada(lc.duplicadas ?? []);
    return {
      documento: nomeDoDocumentoReceita(l), contraparte: lc.cliente?.nome ?? (nomeLegivel(l.clienteNome) || null),
      foraDoCadastro: !lc.cliente && !!(l.clienteDocumento || l.clienteNome), valor: l.valor, vencimento: l.vencimento,
      alertas: [...(dup ? [dup] : []), ...lc.avisos],
    };
  }
  const lc = leitura as LeituraCompleta;
  const l = lc.leitura;
  const dup = tituloDuplicidade(lc.duplicadas ?? []);
  return {
    documento: nomeDoDocumento(l), contraparte: lc.fornecedor?.nome ?? (nomeLegivel(l.fornecedorNome) || null),
    foraDoCadastro: !lc.fornecedor && !!(l.fornecedorDocumento || l.fornecedorNome), valor: l.valor, vencimento: l.vencimento,
    alertas: [...(dup ? [dup] : []), ...lc.avisos],
  };
}

const TOM: Record<ItemImportacao["estado"], string> = {
  lendo: "bg-surface-page text-ink-muted", lido: "bg-atencao-claro text-atencao-texto", erro: "bg-atrasado-claro text-atrasado-texto",
  lancado: "bg-ok-claro text-ok-texto",
};

function Situacao({ item }: { item: ItemImportacao }) {
  const Icone = item.estado === "lendo" ? Loader2 : item.estado === "erro" ? XCircle : item.estado === "lancado" ? CheckCircle2 : null;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${TOM[item.estado]}`} data-situacao-importacao={item.estado}>
      {Icone && <Icone className={`w-3.5 h-3.5 ${item.estado === "lendo" ? "animate-spin" : ""}`} aria-hidden />}{ROTULO_ESTADO[item.estado]}
    </span>
  );
}

function Acoes({ item, tipo }: { item: ItemImportacao; tipo: TipoImportacaoIa }) {
  return (
    <div className="flex items-center justify-end gap-2">
      {item.estado === "lido" && (
        <Link href={hrefNovaDaImportacao(tipo, item.id)} className="btn-primary inline-flex items-center text-sm px-3 py-1.5" data-conferir-importacao>
          Conferir e lançar
        </Link>
      )}
      {item.estado !== "lendo" && item.estado !== "lancado" && (
        <button type="button" onClick={() => removerDaFila(item.id)} title="Remover da lista" aria-label={`Remover ${item.nome} da lista`}
          className="rounded-md p-1.5 text-ink-muted hover:bg-surface-page hover:text-ink" data-remover-importacao>
          <Trash2 className="w-4 h-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

/**
 * IMPORTAR COM AJUDA DA IA (prova de 22/12, linha 61), como a tela de Importações do Conta Azul: até 10 documentos por
 * vez; cada um passa pelo Ler documento (o XML sem IA; a foto e o PDF pela IA, com os dígitos conferidos) e entra na
 * lista com o que foi lido e os avisos. "Conferir e lançar" abre a Nova preenchida; o Salvar volta para cá com o
 * documento marcado "Lançado". Nada é gravado na leitura.
 */
export function ImportarComIa({ tipo }: { tipo: TipoImportacaoIa }) {
  const fila = useFilaImportacao(tipo);
  const texto = TEXTO_IMPORTACAO[tipo];
  const entrada = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const lendo = fila.some((i) => i.estado === "lendo");

  async function enviar(lista: File[]) {
    setAviso(avisoExcesso(lista.length));
    const arquivos = lista.slice(0, MAX_ARQUIVOS_IMPORTACAO);
    // Cada um entra na lista na hora ("Lendo") e é lido um de cada vez (as leituras com IA contam no limite por hora)
    const ids = arquivos.map((f) => adicionarNaFila(tipo, f.name, null));
    for (let k = 0; k < arquivos.length; k++) {
      const id = ids[k];
      try {
        const { corpo, arquivo } = await corpoDaLeitura(arquivos[k]);
        const r = await fetch(ROTA_LEITURA[tipo], { method: "POST", body: corpo });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) atualizarNaFila(id, { estado: "erro", erro: typeof d?.erro === "string" ? d.erro : "Não foi possível ler o documento. Tente de novo." });
        else atualizarNaFila(id, { estado: "lido", leitura: d, arquivo });
      } catch {
        atualizarNaFila(id, { estado: "erro", erro: "Sem conexão. Tente de novo." });
      }
    }
  }

  return (
    <div className="space-y-4" data-importar-ia={tipo}>
      <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5 shadow-card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-ink-muted" data-importacao-instrucao>{texto.vazio} Até {MAX_ARQUIVOS_IMPORTACAO} por vez.</p>
          <Button type="button" onClick={() => entrada.current?.click()} loading={lendo} data-enviar-arquivos>
            <FileUp className="w-4 h-4" /> Enviar arquivos
          </Button>
        </div>
        <input ref={entrada} type="file" multiple accept=".xml,text/xml,application/xml,image/*,application/pdf" className="sr-only" tabIndex={-1}
          aria-label="Arquivos dos documentos" data-arquivos-importacao
          onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) void enviar(l); }} />
        {aviso && <p role="alert" className="mt-2 text-sm text-atencao-texto" data-aviso-excesso>{aviso}</p>}
      </section>

      {fila.length > 0 && (
        <section className="rounded-card border border-surface-border bg-white shadow-card overflow-hidden" aria-label="Documentos enviados">
          {/* Computador: a tabela */}
          <table className="hidden md:table w-full text-sm" data-tabela-importacao>
            <thead className="bg-surface-page text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Arquivo</th>
                <th className="px-4 py-2.5 text-left font-semibold">{texto.contraparte}</th>
                <th className="px-4 py-2.5 text-right font-semibold">Valor (R$)</th>
                <th className="px-4 py-2.5 text-left font-semibold">Vencimento</th>
                <th className="px-4 py-2.5 text-left font-semibold">Situação</th>
                <th className="px-4 py-2.5"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {fila.map((item) => {
                const r = item.estado === "lido" || item.estado === "lancado" ? resumoDaImportacao(tipo, item.leitura) : null;
                return (
                  <tr key={item.id} data-item-importacao={item.estado}>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-ink">{r?.documento ?? item.nome}</p>
                      <p className="text-xs text-ink-muted break-all">{item.nome}</p>
                      {item.erro && <p className="mt-1 text-xs text-atrasado-texto" data-erro-importacao>{item.erro}</p>}
                      {r?.alertas.map((a) => (
                        <p key={a} className="mt-1 flex items-start gap-1 text-xs text-atencao-texto" data-alerta-importacao>
                          <AlertTriangle className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden />{a}
                        </p>
                      ))}
                    </td>
                    <td className="px-4 py-3 align-top text-ink">
                      {r?.contraparte ?? "—"}
                      {r?.foraDoCadastro && <p className="text-xs text-atencao-texto">Fora do cadastro</p>}
                    </td>
                    <td className="px-4 py-3 align-top text-right tabular-nums">{r?.valor != null ? formatarMoeda(r.valor).replace(/^R\$\s?/, "") : "—"}</td>
                    <td className="px-4 py-3 align-top tabular-nums">{r?.vencimento ? formatarData(r.vencimento) : "—"}</td>
                    <td className="px-4 py-3 align-top"><Situacao item={item} /></td>
                    <td className="px-4 py-3 align-top"><Acoes item={item} tipo={tipo} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {/* Celular: um cartão por documento */}
          <ul className="md:hidden divide-y divide-surface-border" data-cartoes-importacao>
            {fila.map((item) => {
              const r = item.estado === "lido" || item.estado === "lancado" ? resumoDaImportacao(tipo, item.leitura) : null;
              return (
                <li key={item.id} className="p-4 space-y-1.5" data-item-importacao={item.estado}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-ink">{r?.documento ?? item.nome}</p>
                    <Situacao item={item} />
                  </div>
                  {r && (
                    <p className="text-sm text-ink">
                      {r.contraparte ?? "—"}{r.foraDoCadastro ? " (fora do cadastro)" : ""}
                      {r.valor != null && <> · <span className="tabular-nums">{formatarMoeda(r.valor)}</span></>}
                      {r.vencimento && <> · vence {formatarData(r.vencimento)}</>}
                    </p>
                  )}
                  {item.erro && <p className="text-xs text-atrasado-texto" data-erro-importacao>{item.erro}</p>}
                  {r?.alertas.map((a) => <p key={a} className="text-xs text-atencao-texto" data-alerta-importacao>{a}</p>)}
                  <Acoes item={item} tipo={tipo} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
