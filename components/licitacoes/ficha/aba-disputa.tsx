"use client";

import { useState } from "react";
import { CheckSquare, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { Campo } from "@/components/licitacoes/form-licitacao";
import { FormEncerrar, FormEtapa } from "@/components/licitacoes/acoes-licitacao";
import { formatarDataHora, formatarMoeda } from "@/lib/utils";
import { ROTULO_ETAPA, ROTULO_MOTIVO } from "@/lib/licitacoes/regras";
import { numeroDe, valorFinalDosLances } from "@/lib/licitacoes/planilha";
import { Bloco, Dado, soNumero, type PropsAba } from "@/components/licitacoes/ficha/comum";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM_RESULTADO = { GANHA: "ok", PERDIDA: "atrasado", DESISTIDA: "previsto" } as const;

/**
 * Licitações › ficha › Disputa: os lances (nossos e dos concorrentes) com o aviso de lance abaixo do piso da planilha,
 * e o resultado (encerrar ou reabrir).
 */
export function AbaDisputa({ f, podeEditar, acao, recarregar }: PropsAba) {
  const l = f.licitacao;
  const encerrada = l.encerradaEm != null;
  const [lance, setLance] = useState({ valor: "", nosso: true, licitante: "", observacao: "" });
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [modal, setModal] = useState<"encerrar" | "reabrir" | null>(null);
  const temPiso = f.itens.length > 0 && !f.totais.semCusto;
  const digitado = numeroDe(lance.valor, 2);
  const abaixo = lance.nosso && temPiso && typeof digitado === "number" && digitado < f.totais.piso;

  async function lancar() {
    setOcupado(true); setErros({});
    const r = await acao({ acao: "lance.criar", ...lance }, "Lance registrado.", { campos: setErros });
    setOcupado(false);
    if (r) setLance({ ...lance, valor: "", observacao: "" });
  }
  async function excluir(id: string) {
    if (!(await confirmar({ titulo: "Excluir lance", mensagem: "Excluir este lance?", confirmarTexto: "Excluir", perigo: true }))) return;
    await acao({ acao: "lance.excluir", alvoId: id }, "Lance excluído.");
  }
  const feito = async (msg: string) => { setModal(null); toast(msg); await recarregar(); };

  return (
    <div className="space-y-4" data-aba-disputa>
      <Bloco titulo="Lances" dado="lances">
        {temPiso && (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Dado rotulo="Proposta da planilha">{formatarMoeda(f.totais.proposta)}</Dado>
            <Dado rotulo="Piso" dado="piso-disputa">{formatarMoeda(f.totais.piso)}</Dado>
          </dl>
        )}
        {!temPiso && <p className="text-xs text-ink-muted" data-sem-piso>Preencha o custo da planilha para ver o piso do lance.</p>}
        {podeEditar && !encerrada && (
          <form className="grid gap-3 rounded-md bg-surface-alt p-3 sm:grid-cols-6" onSubmit={(e) => { e.preventDefault(); void lancar(); }} data-form-lance>
            <div className="sm:col-span-6 flex gap-2" role="radiogroup" aria-label="De quem é o lance">
              {[{ v: true, r: "Nosso" }, { v: false, r: "Concorrente" }].map((o) => (
                <button key={o.r} type="button" role="radio" aria-checked={lance.nosso === o.v} onClick={() => setLance({ ...lance, nosso: o.v })}
                  className={`rounded-md border px-3 py-1 text-sm ${lance.nosso === o.v ? "border-acento bg-surface-card font-medium text-ink" : "border-surface-border text-ink-muted"}`} data-lance-de={o.v ? "nosso" : "concorrente"}>
                  {o.r}
                </button>
              ))}
            </div>
            <Campo rotulo="Valor" erro={erros.valor} className="sm:col-span-2">
              <Input value={lance.valor} onChange={(e) => setLance({ ...lance, valor: soNumero(e.target.value) })} inputMode="decimal" placeholder="0,00" data-campo-lance />
            </Campo>
            {!lance.nosso && (
              <Campo rotulo="Licitante" erro={erros.licitante} className="sm:col-span-2">
                <Input value={lance.licitante} onChange={(e) => setLance({ ...lance, licitante: e.target.value })} maxLength={200} placeholder="Opcional" />
              </Campo>
            )}
            <Campo rotulo="Observação" erro={erros.observacao} className={lance.nosso ? "sm:col-span-3" : "sm:col-span-1"}>
              <Input value={lance.observacao} onChange={(e) => setLance({ ...lance, observacao: e.target.value })} maxLength={300} placeholder="Opcional" />
            </Campo>
            <div className="flex items-end sm:col-span-1">
              <Button type="submit" size="sm" loading={ocupado} className="w-full" data-registrar-lance><Plus className="w-4 h-4" aria-hidden /> Registrar</Button>
            </div>
            {abaixo && <p className="sm:col-span-6 text-xs font-medium text-atrasado-texto" role="alert" data-aviso-piso>Lance abaixo do piso: dá prejuízo pela planilha.</p>}
          </form>
        )}
        {!f.lances.length
          ? <PrimeiraVez compacto frase="Nenhum lance registrado." data-sem-lances />
          : (
            <ul className="divide-y divide-surface-border" data-lista-lances>
              {f.lances.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm sm:flex-nowrap" data-lance={x.id}>
                  {/* No celular, quem deu o lance e a data ficam numa linha e o valor na de baixo: numa linha só o nome sumia */}
                  <span className="shrink-0 text-xs text-ink-muted whitespace-nowrap sm:w-32">{formatarDataHora(x.quando)}</span>
                  <span className="min-w-0 basis-[calc(100%-9rem)] truncate sm:flex-1 sm:basis-0">{x.nosso ? "Nosso" : x.licitante || "Concorrente"}{x.observacao ? ` · ${x.observacao}` : ""}</span>
                  {x.abaixoDoPiso && <StatusPill tom="atrasado" tamanho="sm" data-lance-abaixo>Abaixo do piso</StatusPill>}
                  <span className="ml-auto font-medium whitespace-nowrap">{formatarMoeda(x.valor)}</span>
                  {podeEditar && !encerrada && (
                    <button type="button" className="rounded p-1 text-ink-muted hover:text-atrasado-texto" aria-label="Excluir lance" onClick={() => void excluir(x.id)}><Trash2 className="w-4 h-4" aria-hidden /></button>
                  )}
                </li>
              ))}
            </ul>
          )}
      </Bloco>

      <Bloco titulo="Resultado" dado="resultado"
        acoes={podeEditar ? (encerrada
          ? <Button size="sm" variant="secondary" onClick={() => setModal("reabrir")} data-reabrir-ficha><RotateCcw className="w-4 h-4" aria-hidden /> Reabrir</Button>
          : <Button size="sm" onClick={() => setModal("encerrar")} data-encerrar-ficha><CheckSquare className="w-4 h-4" aria-hidden /> Encerrar</Button>) : null}>
        {!encerrada
          ? <p className="text-sm text-ink-muted">Em disputa. Encerre com o resultado depois da sessão.</p>
          : (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-resultado-ficha={l.etapa}>
              <div><dt className="text-xs text-ink-muted">Resultado</dt><dd><StatusPill tom={TOM_RESULTADO[l.etapa as keyof typeof TOM_RESULTADO] ?? "previsto"} tamanho="sm">{ROTULO_ETAPA[l.etapa as keyof typeof ROTULO_ETAPA] ?? l.etapa}</StatusPill></dd></div>
              {l.posicao != null && <Dado rotulo="Nossa posição">{l.posicao}º lugar</Dado>}
              {l.valorProposta != null && <Dado rotulo="Nossa proposta">{formatarMoeda(l.valorProposta)}</Dado>}
              {l.vencedor && <Dado rotulo="Vencedor">{l.vencedor}</Dado>}
              {l.valorVencedor != null && <Dado rotulo="Valor do vencedor">{formatarMoeda(l.valorVencedor)}</Dado>}
              {l.motivo && <Dado rotulo="Motivo">{ROTULO_MOTIVO[l.motivo as keyof typeof ROTULO_MOTIVO] ?? l.motivo}</Dado>}
              {l.resultadoObs && (
                <div className="col-span-2 sm:col-span-4" data-resultado-obs>
                  <dt className="text-xs text-ink-muted">Observação</dt>
                  <dd className="text-sm text-ink whitespace-pre-line break-words">{l.resultadoObs}</dd>
                </div>
              )}
            </dl>
          )}
      </Bloco>

      <Modal aberto={modal === "encerrar"} onFechar={() => setModal(null)} titulo={`Encerrar ${l.numero}`} tamanho="md">
        {modal === "encerrar" && <FormEncerrar l={{ ...l, valorProposta: valorFinalDosLances(f.lances) ?? l.valorProposta }} onCancelar={() => setModal(null)} onFeito={(m) => void feito(m)} />}
      </Modal>
      <Modal aberto={modal === "reabrir"} onFechar={() => setModal(null)} titulo={`Reabrir ${l.numero}`} tamanho="sm">
        {modal === "reabrir" && <FormEtapa l={l} tipo="reabrir" onCancelar={() => setModal(null)} onFeito={(m) => void feito(m)} />}
      </Modal>
    </div>
  );
}
