"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarClock, TriangleAlert, UserRoundCog, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import { MSG_HORA_INVALIDA } from "@/components/ui/input-data-hora";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { toast } from "@/components/ui/avisos";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { DistribuirVisitas, type Destinos } from "@/components/atividades/distribuir-visitas";
import { chaveDiaBR as diaDaVisita } from "@/lib/fuso";
import { cn, formatarData } from "@/lib/utils";
import type { LinhaAtividade } from "@/lib/atividades/lista";
import { DiasIndicados } from "@/components/visitas/dias-indicados";
import { diasParaRemarcar } from "@/lib/visitas/confirmacao";
import { MSG_NAO_E_DO_TECNICO, MSG_SEM_HORA_LIVRE, SEM_TECNICO_ATIVO, ROTULO_ACAO_LOTE, resumoAvisos, resumoLote, type AcaoLoteAtividades } from "@/lib/despacho/regras";

/**
 * O DIA DO DESPACHANTE (auditoria Field, lote 9): com visitas marcadas na lista de Atividades, a barra de baixo
 * oferece "Remarcar" (chuva, cliente que pediu, OS que passou do horário) e "Trocar técnico" (técnico que faltou,
 * carro quebrado). Uma janela, um Confirmar; o resultado volta visita por visita. O técnico recebe o push de sempre;
 * o cliente, o e-mail "Visita remarcada", se marcado. Regra: lib/despacho/regras e app/api/atividades/lote.
 */

interface Item { id: string; rotulo: string; ok: boolean; motivo?: string; conflito?: boolean; aviso?: string; avisado?: boolean; /** A hora livre em que entrou */ hora?: string }

const DICA_AVISO = "Vai o e-mail \"Visita remarcada\" com o novo dia e a hora para os contatos de OS do cliente. O resultado fica no Histórico da OS.";
const DICA_AVISO_TROCA = "Vai o e-mail \"Outro técnico na visita\", com o mesmo dia e hora, para os contatos de OS do cliente. O resultado fica no Histórico da OS.";

/** O pedido do lote com o que é próprio de cada ação (o motivo; quem fica com cada visita) */
const pedirLote = (extras: object, { body, ...pedido }: { method: string; headers: Record<string, string>; body: string }) =>
  fetch("/api/atividades/lote", { ...pedido, body: JSON.stringify({ ...JSON.parse(body), ...extras }) });

interface DadosDoLote {
  linhas: LinhaAtividade[];
  /** Os técnicos (o mesmo filtro "Colaborador") */
  colaboradores: OpcaoBusca[];
  /** O colaborador filtrado na lista: é quem sai, no "Trocar técnico" */
  tecnicoDoFiltro: string;
  /** "Pedir confirmação" das visitas marcadas (components/visitas/janela-confirmacao) */
  onPedirConfirmacao?: (linhas: LinhaAtividade[]) => void;
}

export function LoteAtividades(p: DadosDoLote) {
  const { selecionados, limpar } = useSelecaoLinhas();
  return <Lote {...p} selecionados={selecionados} limpar={limpar} />;
}

const nada = () => {};
/**
 * A mesma janela "Trocar técnico" aberta de fora da lista de Atividades, com as visitas já escolhidas: a demissão e a lista
 * de OS sem técnico (components/atividades/trocar-tecnico-das-abertas). `de`: quem sai, já sabido.
 */
export function JanelaTrocarTecnico({ linhas, colaboradores, de, aviso, onFechar }: {
  linhas: LinhaAtividade[]; colaboradores: OpcaoBusca[]; de: string; aviso?: ReactNode; onFechar: (mudou: boolean) => void;
}) {
  const [todas] = useState(() => new Set(linhas.map((l) => l.id)));
  return <Lote linhas={linhas} colaboradores={colaboradores} tecnicoDoFiltro={de} selecionados={todas} limpar={nada} direto={{ aviso, onFechar }} />;
}

/** A mesma janela "Remarcar" para uma visita só, com os dias que o cliente indicou: o primeiro já preenchido, os outros a um toque */
export function JanelaRemarcarVisita({ linha, onFechar }: { linha: LinhaAtividade; onFechar: () => void }) {
  const [inicial] = useState({ linhas: [linha], ids: new Set([linha.id]) });
  return <Lote linhas={inicial.linhas} colaboradores={[]} tecnicoDoFiltro="" selecionados={inicial.ids} limpar={nada}
    direto={{ acao: "remarcar", indicados: { dias: diasParaRemarcar(linha.confirmacao), periodo: linha.confirmacao?.periodo }, onFechar }} />;
}

function Lote({ linhas, colaboradores, tecnicoDoFiltro, selecionados, limpar, direto, onPedirConfirmacao }: DadosDoLote & {
  selecionados: ReadonlySet<string>; limpar: () => void;
  /** Sem a barra de baixo: abre no "Trocar técnico" (ou no "Remarcar") e avisa quem chamou ao fechar */
  direto?: { acao?: AcaoLoteAtividades; indicados?: { dias: string[]; periodo?: string | null }; aviso?: ReactNode; onFechar: (mudou: boolean) => void };
}) {
  const router = useRouter();
  const [acao, setAcao] = useState<AcaoLoteAtividades | null>(null);
  const [dia, setDia] = useState("");
  const [hora, setHora] = useState("");
  // A hora começada e incompleta não pode passar por vazia ("fica na hora que já tem")
  const [horaTexto, setHoraTexto] = useState("");
  // Chuva: o próximo dia com expediente em um toque, e o motivo para o Histórico e o e-mail
  const [proximoDia, setProximoDia] = useState("");
  const [motivo, setMotivo] = useState("");
  const [de, setDe] = useState("");
  const [para, setPara] = useState("");
  // Técnico faltou: cada visita para quem está livre e perto (o padrão) ou todas para um técnico só
  const [umSo, setUmSo] = useState(false);
  const [destinos, setDestinos] = useState<Destinos>({});
  const [avisar, setAvisar] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [itens, setItens] = useState<Item[] | null>(null);
  // O dia e a hora de cada visita quando a janela abriu: a lista se relê sozinha por trás, e quem decide viu os de antes
  const [naTela, setNaTela] = useState<Record<string, { dia: string; hora: string | null }>>({});

  // Dia cheio: as que sobraram voltam para a escolha do dia, sem marcar tudo de novo
  const [sobraram, setSobraram] = useState<string[] | null>(null);
  const [mudouAntes, setMudouAntes] = useState(false);

  const escolhidas = useMemo(() => linhas.filter((l) => (sobraram ? sobraram.includes(l.id) : selecionados.has(l.id))), [linhas, selecionados, sobraram]);
  const n = escolhidas.length;
  // Quem sai: o filtrado; senão, o responsável mais comum entre as marcadas
  const sugestaoDe = useMemo(() => {
    if (tecnicoDoFiltro) return tecnicoDoFiltro;
    const conta = new Map<string, number>();
    for (const l of escolhidas) if (l.colaboradorId) conta.set(l.colaboradorId, (conta.get(l.colaboradorId) ?? 0) + 1);
    return [...conta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  }, [tecnicoDoFiltro, escolhidas]);

  // Quem foi demitido ou inativado some da escolha de quem entra, mas é justamente quem sai: o nome vem das visitas marcadas
  const quemSai = useMemo(() => {
    const fora = new Map<string, string>();
    for (const l of escolhidas) if (l.colaboradorId && l.colaborador && !colaboradores.some((c) => c.value === l.colaboradorId)) fora.set(l.colaboradorId, l.colaborador);
    return fora.size ? [...[...fora].map(([value, nome]) => ({ value, label: `${nome} (inativo)` })), ...colaboradores] : colaboradores;
  }, [escolhidas, colaboradores]);

  function abrir(a: AcaoLoteAtividades) {
    setAcao(a); setErro(""); setItens(null); setAvisar(true); setMudouAntes(false);
    setNaTela(Object.fromEntries(escolhidas.filter((l) => l.agendada).map((l) => [l.id, { dia: chaveDiaBR(l.agendada!), hora: l.semHorario ? null : horaBR(l.agendada!) }])));
    if (a === "remarcar") { setDia(direto?.indicados?.dias[0] ?? ""); setHora(""); setHoraTexto(""); } else { setDe(sugestaoDe); setPara(""); }
    // Chuva: o próximo dia útil e o motivo; técnico que faltou: cada visita com quem está livre e perto, sem avisar o cliente de fábrica
    if (a === "remarcar") { setMotivo(direto?.indicados ? "Pedido do cliente" : ""); verProximoDia(); } else { setUmSo(false); setDestinos({}); setAvisar(false); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (direto) abrir(direto.acao ?? "trocar-tecnico"); }, []);
  async function verProximoDia(depois?: string) {
    setProximoDia("");
    const ultimo = depois ?? escolhidas.map((l) => (l.agendada ? diaDaVisita(l.agendada) : "")).sort().at(-1) ?? "";
    const d = await fetch(`/api/despacho/proximo-dia?depois=${ultimo}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (typeof d?.dia === "string") setProximoDia(d.dia);
  }
  function fechar() {
    if (enviando) return;
    const mudou = mudouAntes || itens?.some((i) => i.ok);
    setAcao(null); setItens(null); setSobraram(null);
    if (mudou) { limpar(); router.refresh(); }
    direto?.onFechar(!!mudou);
  }

  /** Só as que não couberam, com o motivo e o aviso já escolhidos: falta o dia */
  function escolherOutroDia() {
    setMudouAntes((antes) => antes || feitas.length > 0);
    setSobraram(comConflito.map((i) => i.id)); verProximoDia(dia);
    setItens(null); setErro(""); setDia("");
  }

  // OS sem técnico: ninguém sai da visita, então não há "outro técnico" a contar ao cliente
  const semSaida = de === SEM_TECNICO_ATIVO;
  const faltando = acao === "remarcar" ? (!dia ? "Informe o novo dia." : horaTexto && !hora ? MSG_HORA_INVALIDA : "") : !umSo ? (!de ? "Escolha quem sai." : !Object.values(destinos).some(Boolean) ? "Escolha quem entra em pelo menos uma visita." : "") : !de || !para ? "Escolha quem sai e quem entra." : de === para ? "Escolha outro técnico para cobrir." : "";

  async function enviar(ids: string[], conflito?: "mesmo-assim" | "horario-livre") {
    if (!acao || faltando) return;
    const confirmarConflito = conflito === "mesmo-assim";
    setEnviando(true); setErro("");
    try {
      const extras = acao === "remarcar" ? { motivo: motivo.trim() || undefined, horarioLivre: conflito === "horario-livre" || undefined }
        : { avisarClientes: avisar, para: umSo ? para : undefined, destinos: umSo ? undefined : Object.fromEntries(ids.map((i) => [i, destinos[i]])) };
      const r = await pedirLote(extras, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(acao === "remarcar"
          ? { acao, ids, dia, ...(hora && { hora }), avisarClientes: avisar, confirmarConflito, naTela }
          : { acao, ids, de, para, confirmarConflito,
              // As que já trocaram na primeira vez entram no mesmo aviso a quem saiu
              ...(confirmarConflito && { jaTrocadas: (itens ?? []).filter((i) => i.ok).map((i) => i.id) }) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível concluir. Tente de novo."); return; }
      const novos = (j.itens ?? []) as Item[];
      // Confirmar os conflitos repete só as que tinham conflito: o resultado das outras fica
      setItens((antes) => (antes ? antes.map((i) => novos.find((x) => x.id === i.id) ?? i) : novos));
      const feitas = novos.filter((i) => i.ok).length;
      if (feitas) toast(`${resumoLote(acao, feitas, novos.filter((i) => !i.ok && i.motivo !== MSG_NAO_E_DO_TECNICO).length)}.`);
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const comConflito = itens?.filter((i) => !i.ok && i.conflito) ?? [];
  // Chuva em dia cheio: cada visita que chocou vai para a primeira hora livre do técnico, em vez de duas na mesma hora
  const podeHoraLivre = acao === "remarcar" && comConflito.some((i) => i.motivo !== MSG_SEM_HORA_LIVRE);
  const feitas = itens?.filter((i) => i.ok) ?? [];
  // Trocar técnico com a página toda marcada: as visitas dos outros técnicos ficam como estavam (contadas, sem lista)
  const deOutros = itens?.filter((i) => !i.ok && i.motivo === MSG_NAO_E_DO_TECNICO) ?? [];
  const listadas = itens?.filter((i) => !deOutros.includes(i)) ?? [];
  const avisos = feitas.filter((i) => i.avisado !== undefined);

  return (
    <>
      {!direto && n > 0 && typeof document !== "undefined" && createPortal(
        <div className="fixed z-40 inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bottom-20 lg:bottom-6 sm:w-max"
          role="region" aria-label="Ações nas visitas marcadas" data-barra-lote-atividades>
          <div className="rounded-card bg-white text-ink border border-surface-border shadow-elevated px-3 sm:px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3">
            <button type="button" onClick={limpar} className="p-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-page" aria-label="Limpar seleção" title="Limpar seleção">
              <X className="w-4 h-4" />
            </button>
            <p className="text-sm font-semibold tabular-nums whitespace-nowrap" data-contagem-lote>{n} {n === 1 ? "marcada" : "marcadas"}</p>
            <div className="flex items-center gap-2 ml-auto max-sm:w-full max-sm:justify-between">
              {onPedirConfirmacao && (
                <Button size="sm" variant="outline" className="whitespace-nowrap max-sm:px-2" onClick={() => onPedirConfirmacao(escolhidas)} data-lote-confirmar>
                  <CalendarCheck className="w-4 h-4 hidden sm:inline" aria-hidden /> Pedir confirmação
                </Button>
              )}
              <Button size="sm" variant="outline" className="whitespace-nowrap max-sm:px-2" onClick={() => abrir("remarcar")} data-lote-remarcar>
                <CalendarClock className="w-4 h-4 hidden sm:inline" aria-hidden /> Remarcar
              </Button>
              <Button size="sm" variant="outline" className="whitespace-nowrap max-sm:px-2" onClick={() => abrir("trocar-tecnico")} data-lote-trocar-tecnico>
                <UserRoundCog className="w-4 h-4 hidden sm:inline" aria-hidden /> Trocar técnico
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      <Modal aberto={!!acao} onFechar={fechar} titulo={acao ? `${ROTULO_ACAO_LOTE[acao]}${acao === "trocar-tecnico" ? " de" : ""} ${n} ${n === 1 ? "visita" : "visitas"}` : ""} tamanho={acao === "trocar-tecnico" ? "md" : "sm"}>
        {acao && (
          <div className="space-y-3 text-sm" data-janela-lote={acao}>
            {!itens && acao === "remarcar" && (
              <div className="grid grid-cols-[1fr_7rem] gap-2">
                <label className="flex flex-col gap-1 text-xs text-ink-muted">Novo dia
                  <span data-lote-dia><InputData value={dia} onChange={setDia} aria-label="Novo dia" /></span>
                </label>
                <label className="flex flex-col gap-1 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1">Hora <Dica texto="Vazia, cada visita fica na hora que já tem; a visita sem hora continua sem hora." rotulo="Hora" /></span>
                  <span data-lote-hora><InputHora value={hora} onChange={setHora} onTexto={setHoraTexto} aria-label="Hora" /></span>
                </label>
                {direto?.indicados && <div className="col-span-2"><DiasIndicados {...direto.indicados} escolhido={dia} onEscolher={setDia} /></div>}
                {proximoDia && dia !== proximoDia && (
                  <button type="button" onClick={() => setDia(proximoDia)} className="col-span-2 max-lg:min-h-11 text-left text-xs font-medium text-acento hover:underline" data-proximo-dia>
                    Próximo dia útil: {formatarData(`${proximoDia}T12:00:00-03:00`, "EEEE, dd/MM")}
                  </button>
                )}
                <label className="col-span-2 flex flex-col gap-1 text-xs text-ink-muted">Motivo (opcional)
                  <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={80} placeholder="Chuva" list="motivos-remarcar" data-motivo-remarcar />
                  <datalist id="motivos-remarcar"><option value="Chuva" /><option value="Pedido do cliente" /><option value="Falta de peça" /></datalist>
                </label>
              </div>
            )}
            {!itens && acao === "trocar-tecnico" && (
              <div className="grid grid-cols-2 gap-2">
                {direto?.aviso && <div className="col-span-2">{direto.aviso}</div>}
                {!direto && (
                <label className="flex flex-col gap-1 text-xs text-ink-muted">Sai
                  <BuscaSelect value={de} onChange={(v) => setDe(v || "")} options={quemSai} placeholder="Escolha" rotulo="Sai" />
                </label>
                )}
                <label className={cn("flex flex-col gap-1 text-xs text-ink-muted", direto && "col-span-2")}>Quem entra
                  <select value={umSo ? "um" : "livres"} onChange={(e) => setUmSo(e.target.value === "um")} data-modo-troca className="h-9 max-lg:h-11 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink">
                    <option value="livres">Quem está livre e perto</option>
                    <option value="um">Um técnico só</option>
                  </select>
                </label>
                {!umSo && <div className="col-span-2"><DistribuirVisitas linhas={escolhidas} de={de} destinos={destinos} onChange={setDestinos} /></div>}
                {umSo && <label className="col-span-2 flex flex-col gap-1 text-xs text-ink-muted">Entra
                  <BuscaSelect value={para} onChange={(v) => setPara(v || "")} options={colaboradores.filter((c) => c.value !== de)} placeholder="Escolha" rotulo="Entra" />
                </label>}
                <p className="col-span-2 text-xs text-ink-muted">{semSaida ? "O dia e a hora não mudam. Quem entra recebe aviso no app." : "O dia e a hora não mudam. Quem sai e quem entra recebem aviso no app; a visita que já começou fica."}</p>
              </div>
            )}
            {!itens && !semSaida && (
              <label className="flex items-center gap-2 text-sm text-ink" data-lote-avisar>
                <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} className="w-4 h-4 accent-acento" />
                Avisar os clientes por e-mail <Dica texto={acao === "remarcar" ? DICA_AVISO : DICA_AVISO_TROCA} rotulo="Avisar os clientes" />
              </label>
            )}
            {!itens && acao === "remarcar" && <p className="text-xs text-ink-muted">O técnico recebe o aviso no app. A visita que já começou não muda.</p>}

            {itens && (
              <div className="space-y-2" data-resultado-lote>
                <p className="font-semibold text-ink">{resumoLote(acao, feitas.length, listadas.length - feitas.length)}</p>
                {deOutros.length > 0 && <p className="text-xs text-ink-muted" data-de-outros>{deOutros.length === 1 ? "1 visita de outro técnico ficou como estava." : `${deOutros.length} visitas de outros técnicos ficaram como estavam.`}</p>}
                {avisos.length > 0 && <p className="text-xs text-ink-muted" data-resumo-avisos>{resumoAvisos(avisos.filter((i) => i.avisado).length, avisos.filter((i) => !i.avisado).length)}</p>}
                {listadas.length > 0 && <ul className="max-h-56 overflow-y-auto divide-y divide-surface-border rounded-lg border border-surface-border">
                  {listadas.map((i) => (
                    <li key={i.id} className="px-3 py-1.5 text-xs flex flex-col" data-item-lote={i.ok ? "ok" : "falha"}>
                      <span className="font-medium text-ink">{i.rotulo}</span>
                      {i.ok && i.hora && <span className="text-ink-muted" data-hora-livre>Remarcada para {i.hora}</span>}
                      {!i.ok && <span className="text-atrasado-texto">{i.motivo}</span>}
                      {i.ok && i.avisado === false && <span className="text-atencao-texto">Cliente sem aviso: {i.aviso}</span>}
                    </li>
                  ))}
                </ul>}
                {comConflito.length > 0 && (
                  <p className="flex items-start gap-2 rounded-lg bg-atencao-claro text-atencao-texto px-3 py-2" data-conflito-lote>
                    <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                    <span>{comConflito.length === 1 ? "1 visita coincide com outra no horário." : `${comConflito.length} visitas coincidem com outras no horário.`}</span>
                  </p>
                )}
              </div>
            )}
            {erro && <p className="rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2" role="alert" data-erro-lote>{erro}</p>}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={fechar} disabled={enviando}>{itens ? "Fechar" : "Cancelar"}</Button>
              {!itens && (
                <Button size="sm" onClick={() => enviar(escolhidas.filter((l) => acao === "remarcar" || umSo || destinos[l.id]).map((l) => l.id))} disabled={enviando || !!faltando} title={faltando || undefined} data-confirmar-lote>
                  {enviando ? "Salvando…" : "Confirmar"}
                </Button>
              )}
              {podeHoraLivre && (
                <Button size="sm" className="order-last" onClick={() => enviar(comConflito.map((i) => i.id), "horario-livre")} disabled={enviando} data-horario-livre-lote>
                  {enviando ? "Salvando…" : "Usar horários livres"}
                </Button>
              )}
              {comConflito.length > 0 && (
                <Button size="sm" variant={acao === "remarcar" ? "outline" : "primary"} onClick={() => enviar(comConflito.map((i) => i.id), "mesmo-assim")} disabled={enviando} data-confirmar-conflito-lote>
                  {enviando ? "Salvando…" : "Mover mesmo assim"}
                </Button>
              )}
              {acao === "remarcar" && comConflito.length > 0 && !podeHoraLivre && (
                <Button size="sm" onClick={escolherOutroDia} disabled={enviando} data-outro-dia-lote>Escolher outro dia</Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
