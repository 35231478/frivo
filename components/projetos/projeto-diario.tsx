"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CloudSun, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { textoNumero } from "@/lib/projetos/planilha";
import { CLIMAS, LABEL_CLIMA, miniaturaFotoDiario, type DiaDiario, type ItemDiario, type NotaDia } from "@/lib/projetos/diario";
import type { ProjetoTela } from "@/lib/projetos/servidor";
import { SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const tituloDia = (dia: string) => `${DIAS_SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]}, ${dia.split("-").reverse().join("/")}`;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const hojeBR = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const menosDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const MAX_FOTOS = 4;

/**
 * O DIÁRIO DE OBRA (O-5, PR A): por dia, montado sozinho das atividades das OS da obra (quem trabalhou, o que foi feito,
 * a quantidade executada, as fotos, as observações do campo, as pausas e os impedimentos com o motivo). O escritório
 * acrescenta a anotação do dia (clima, visita do cliente, observação), com trilha.
 */
export function ProjetoDiario({ projeto, podeEditar }: { projeto: ProjetoTela; podeEditar: boolean }) {
  const [ate, setAte] = useState(hojeBR());
  const [de, setDe] = useState(menosDias(hojeBR(), 29));
  const [dias, setDias] = useState<DiaDiario[] | null>(null);
  const [erro, setErro] = useState("");
  const [anotando, setAnotando] = useState<{ dia: string; nota: NotaDia | null; escolherDia: boolean } | null>(null);
  const errosPeriodo = useErrosDoFormulario();
  const errosRef = useRef(errosPeriodo);
  errosRef.current = errosPeriodo;

  const carregar = useCallback(async () => {
    setErro(""); errosRef.current.limparTudo();
    const r = await fetch(`/api/projetos/${projeto.id}/diario?de=${de}&ate=${ate}`, { cache: "no-store" }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (r?.status === 400 && d?.campos) { errosRef.current.erroDaApi(d, "Período inválido. Confira a data."); setDias([]); return; }
    if (!r?.ok) { setErro(d?.erro ?? "Não foi possível carregar o diário. Tente de novo."); setDias([]); return; }
    setDias(d.dias);
  }, [projeto.id, de, ate]);
  useEffect(() => { if (de && ate) void carregar(); }, [carregar, de, ate]);

  return (
    <div className="space-y-4" data-diario>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <ErrosDoFormulario valor={errosPeriodo}>
          <div ref={errosPeriodo.ref} className="grid grid-cols-2 gap-2 w-full sm:w-auto" data-periodo-diario>
            <FormField label="De" name="de" valor={de}><InputData value={de} onChange={setDe} aria-label="Início do período" /></FormField>
            <FormField label="Até" name="ate" valor={ate}><InputData value={ate} onChange={setAte} aria-label="Fim do período" /></FormField>
          </div>
        </ErrosDoFormulario>
        {podeEditar && (
          <Button variant="secondary" onClick={() => setAnotando({ dia: hojeBR(), nota: null, escolherDia: true })} className="w-full sm:w-auto" data-anotar-dia>
            <Plus className="w-4 h-4" aria-hidden /> Anotar dia
          </Button>
        )}
      </div>
      {erro && <div className="card"><ErroAoCarregar oque="o diário" motivo={erro} onTentar={() => void carregar()} data-erro-diario /></div>}
      {dias === null && <p className="text-sm text-ink-muted">Carregando…</p>}
      {dias && !dias.length && !erro && <div className="card"><SemResultado periodo frase="Nenhum registro no período." data-diario-vazio /></div>}
      {dias?.map((d) => (
        <section key={d.dia} className="card p-4 space-y-3" data-dia={d.dia}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-ink">{tituloDia(d.dia)}</h3>
              {d.pessoas.length > 0 && <p className="text-xs text-ink-muted flex items-start gap-1" data-pessoas-dia><Users className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden /> <span className="break-words">{d.pessoas.join(", ")}</span></p>}
            </div>
            {podeEditar && (
              <Button size="sm" variant="ghost" onClick={() => setAnotando({ dia: d.dia, nota: d.nota, escolherDia: false })} data-anotar={d.dia}>
                <Pencil className="w-3.5 h-3.5" aria-hidden /> {d.nota ? "Editar anotação" : "Anotar"}
              </Button>
            )}
          </div>
          {d.nota && (
            <div className="rounded-lg bg-surface-alt px-3 py-2 text-sm space-y-1" data-nota-dia>
              {d.nota.clima && <p className="flex items-center gap-1.5 text-ink"><CloudSun className="w-4 h-4 text-ink-muted" aria-hidden /> {LABEL_CLIMA[d.nota.clima]}</p>}
              {d.nota.visitaCliente && <p className="text-ink break-words"><span className="text-ink-muted">Visita do cliente:</span> {d.nota.visitaCliente}</p>}
              {d.nota.observacao && <p className="text-ink whitespace-pre-line break-words">{d.nota.observacao}</p>}
              <p className="text-xs text-ink-subtle">Anotado por {d.nota.atualizadoPorNome}</p>
            </div>
          )}
          {d.itens.length > 0 && <ul className="divide-y divide-surface-border/70">{d.itens.map((i) => <ItemDia key={i.atividadeId} i={i} />)}</ul>}
        </section>
      ))}
      {anotando && (
        <AnotarDia projetoId={projeto.id} dia={anotando.dia} nota={anotando.nota} escolherDia={anotando.escolherDia}
          onFechar={() => setAnotando(null)} onSalvo={() => { setAnotando(null); void carregar(); }} />
      )}
    </div>
  );
}

function ItemDia({ i }: { i: ItemDiario }) {
  return (
    <li className="py-2.5 space-y-1.5 text-sm" data-item-diario={i.atividadeId}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href={`/ordens/${i.osId}`} className="font-medium text-acento hover:underline">{i.osNumero}</Link>
        <span className="text-ink min-w-0 break-words">{i.titulo}</span>
        {i.etapa && <span className="text-xs text-ink-muted">· {i.etapa}</span>}
        {i.concluidaNoDia && <StatusPill tom="ok">Concluída</StatusPill>}
        {!i.concluidaNoDia && i.emAndamento && <StatusPill tom="acento">Em andamento</StatusPill>}
      </div>
      {i.pessoas.length > 0 && <p className="text-xs text-ink-muted break-words">{i.pessoas.join(", ")}</p>}
      {i.feito && <p className="text-ink whitespace-pre-line break-words" data-feito>{i.feito}</p>}
      {i.quantidade !== null && <p className="text-ink" data-quantidade-dia>Executado: <span className="tabular-nums font-medium">{textoNumero(i.quantidade)}</span>{i.unidade ? ` ${i.unidade}` : ""}</p>}
      {i.pausas.map((p, n) => (
        <p key={n} className={p.impedimento ? "text-atencao-texto" : "text-ink-muted"} data-pausa-dia={p.impedimento ? "impedimento" : "pausa"}>
          {p.naoConcluida ? "Não concluída" : p.impedimento ? "Impedimento" : "Pausa"}: {p.motivo} ({hora(p.inicio)}{p.fim ? `–${hora(p.fim)}` : ""}){p.observacao ? ` · ${p.observacao}` : ""}
        </p>
      ))}
      {i.comentarios.map((c, n) => (
        <p key={n} className="text-ink break-words" data-observacao-campo><span className="text-ink-muted">{c.autor}, {hora(c.em)}:</span> {c.texto}</p>
      ))}
      {i.fotos.length > 0 && (
        <div className="flex flex-wrap gap-1.5" data-fotos-dia={i.fotos.length}>
          {i.fotos.slice(0, MAX_FOTOS).map((f) => (
            <a key={f.id} href={f.src} target="_blank" rel="noopener noreferrer" className="block w-16 h-16 rounded-md overflow-hidden bg-surface-alt border border-surface-border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={miniaturaFotoDiario(f.src)} alt="Foto do atendimento" loading="lazy" className="w-full h-full object-cover" />
            </a>
          ))}
          {i.fotos.length > MAX_FOTOS && (
            <Link href={`/ordens/${i.osId}`} className="w-16 h-16 rounded-md bg-surface-alt border border-surface-border text-xs text-acento flex items-center justify-center" data-mais-fotos>+{i.fotos.length - MAX_FOTOS}</Link>
          )}
        </div>
      )}
    </li>
  );
}

function AnotarDia({ projetoId, dia: diaInicial, nota, escolherDia, onFechar, onSalvo }: {
  projetoId: string; dia: string; nota: NotaDia | null; escolherDia: boolean; onFechar: () => void; onSalvo: () => void;
}) {
  const [dia, setDia] = useState(diaInicial);
  const [clima, setClima] = useState<string>(nota?.clima ?? "");
  const [visita, setVisita] = useState(nota?.visitaCliente ?? "");
  const [observacao, setObservacao] = useState(nota?.observacao ?? "");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  // CE-10: excluir a anotação do dia (a rota apaga a que chega vazia)
  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir a anotação de ${tituloDia(diaInicial)}?`, mensagem: "O que veio das OS continua no diário.", confirmarTexto: "Excluir", perigo: true }))) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/projetos/${projetoId}/diario`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dia: diaInicial, clima: "", visitaCliente: "", observacao: "" }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível excluir. Tente de novo."); return; }
      toast("Anotação excluída."); onSalvo();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  async function salvar() {
    if (!erros.validar(dia ? {} : { dia: "Informe o dia." })) return;
    setSalvando(true);
    try {
      const res = await fetch(`/api/projetos/${projetoId}/diario`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dia, clima, visitaCliente: visita, observacao, ...(escolherDia ? {} : { base: nota?.atualizadoEm ?? null }) }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar. Tente de novo."); return; }
      if (d?.mudou) toast("Diário anotado.");
      onSalvo();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo={escolherDia ? "Anotar dia" : `Anotação de ${tituloDia(diaInicial)}`} tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-modal-anotar>
          {erros.temErros && <ResumoDeErros />}
          {escolherDia && <FormField label="Dia" required name="dia" valor={dia}><InputData value={dia} onChange={setDia} aria-label="Dia" /></FormField>}
          <FormField label="Clima" name="clima">
            <Select value={clima} onChange={(e) => setClima(e.target.value)} data-campo-clima>
              <option value="">Não anotado</option>
              {CLIMAS.map((c) => <option key={c} value={c}>{LABEL_CLIMA[c]}</option>)}
            </Select>
          </FormField>
          <FormField label="Visita do cliente" name="visitaCliente">
            <Textarea value={visita} onChange={(e) => setVisita(e.target.value)} rows={2} maxLength={1000} data-campo-visita />
          </FormField>
          <FormField label="Observação" name="observacao">
            <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={4} maxLength={4000} data-campo-observacao />
          </FormField>
          <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
            {nota && <Button variant="ghost" className="mr-auto text-atrasado-texto" onClick={excluir} disabled={salvando} data-excluir-anotacao><Trash2 className="w-4 h-4" aria-hidden /> Excluir</Button>}
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={salvar} loading={salvando} data-salvar-anotacao>Salvar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
