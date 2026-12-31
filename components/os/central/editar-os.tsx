"use client";

import { useEquipesDoContrato } from "@/components/os/equipe-do-contrato";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { ALVO_TOQUE_LG } from "@/lib/listas/alvo-toque";
import { MOTIVOS_REAGENDAR } from "@/lib/os/motivo-reagendar";
import { MSG_JA_COMECOU } from "@/lib/linha-do-tempo/regras";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClienteELocal } from "@/components/os/central/cliente-e-local";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer } from "@/components/ui/drawer";
import { Dica } from "@/components/ui/dica";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import type { ErrosDeCampo } from "@/lib/forms/erros";
import { InputData, isoParaBr } from "@/components/ui/input-data";
import { CamposAgendamento } from "@/components/os/campos-agendamento";
import { CaixaAvisarCliente, avisarClienteRemarcada } from "@/components/os/avisar-remarcada";
import { MSG_HORA_INVALIDA } from "@/components/ui/input-data-hora";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { toast } from "@/components/ui/avisos";
import { SeletorExecucao, corpoExecucao, msgSemExecutor, temExecutor, useOpcoesExecucao, valorExecucaoDaAtividade, type ValorExecucao } from "@/components/os/seletor-execucao";
import { conhecidosDaAtividade } from "@/components/os/seletor-tecnicos";
import { camposAlterados } from "@/lib/edicao-contexto";
import { chaveDiaCivil, chaveHojeBR, deLocalBR, ehDiaCivil, horaBR } from "@/lib/fuso";
import { osEncerrada } from "@/lib/os/prazo-execucao";
import { somarDiasIso } from "@/lib/os/sugestao-prazo";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { cn, LABELS_PRIORIDADE } from "@/lib/utils";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { AvisoConflito } from "@/components/os/nova/aviso-conflito";

/** Os campos PRÓPRIOS da OS que vão pelo PUT (o dia e a hora vão pelo PATCH do reagendar). */
const CAMPOS = ["clienteId", "unidadeId", "contratoId", "responsavelId", "prazoExecucao", "prioridade", "descricao", "observacoes", "quantidadePrevista", "tipoOsId"] as const;
type Campo = (typeof CAMPOS)[number];

/**
 * "AAAA-MM-DD" para o campo de data. A OS chega do servidor com as datas como Date (e, depois de um
 * salvar, como texto ISO): `chaveDiaCivil` lê os dois — gravada como dia, o próprio dia; gravada com
 * hora, o dia dela em Brasília. (Cortar o texto de um Date dava "Fri Nov 20" e o campo abria vazio.)
 */
const soData = (v: Date | string | null | undefined) => (v ? chaveDiaCivil(v) : "");
/** A hora de Brasília da data prevista ("" quando ela é só o dia) */
const soHora = (v: Date | string | null | undefined) => (v && !ehDiaCivil(v) ? horaBR(v) : "");

/**
 * A VISITA que trouxe a OS ao calendário: a atividade agendada daquele cartão. Quando vem, o Dia e a
 * Hora da gaveta são os DELA e salvam pelo mesmo PATCH que o arrastar usa. Técnico e equipe: no
 * computador a gaveta só os mostra (o lugar deles é o painel de Atividades da OS); no celular, "Trocar
 * técnico" abre ali o mesmo seletor do Editar atividade e salva pela mesma rota.
 */
export interface VisitaDaGaveta {
  atividadeId: string;
  /** "AAAA-MM-DD" */
  data: string;
  /** "HH:mm" (vazio quando a visita está "sem horário") */
  hora: string;
}

/* Explicações de cada campo (vão para o ⓘ: o texto longo não fica solto na gaveta) */
const DICA_RESPONSAVEL = "Quem responde pela OS no escritório. Técnico e equipe da visita mudam no painel de Atividades da OS.";
const DICA_DIA_VISITA = "O dia desta visita na agenda. Mudar aqui é o mesmo que arrastar o cartão; a data prevista da OS acompanha a última visita.";
const DICA_DIA_OS = "O dia em que a OS está na agenda enquanto não tem visita agendada (a antiga \"Data prevista\"). Com visitas, ele acompanha a última visita.";
const DICA_HORA = "O horário combinado com o cliente; vazio deixa a OS só com o dia. A sugestão só vale depois de clicar nela e salvar.";
const DICA_PRAZO = "Depois desta data, a OS fica atrasada; vazio vale o dia agendado. A sugestão vem da média das OS deste tipo já concluídas.";
const DICA_AGENDA_PELAS_VISITAS = "Esta OS tem visitas agendadas: o dia dela acompanha a última visita. Mude pela visita (na agenda ou no painel de Atividades da OS).";
const DICA_AGENDA_ENCERRADA = "OS concluída ou cancelada não é reagendada.";
const DICA_TIPO = "O tipo de serviço da visita (ou das atividades da OS). Muda no painel de Atividades da OS.";
const DICA_TIPO_OS = "A atividade nova já vem com este tipo, e cada atividade pode ter outro.";
const DICA_PREVISTO = "Quantos equipamentos a OS deve atender. A OS gerada do orçamento já vem com o número dele (Configurações › Ordens de serviço). Diferente dos vinculados, a OS e o relatório avisam, como em \"Previstos 16, vinculados 15\". Vazio: não compara.";

const diaMes = (iso: string) => isoParaBr(iso).slice(0, 5);
const nomeEquipamento = (e: { nome?: string | null; marca?: string | null; modelo?: string | null; patrimonio?: string | null }) =>
  [e.patrimonio, nomeOuFabricante(e)].filter(Boolean).join(" · ") || "Equipamento sem nome";

interface Sugestoes { hora: { hora: string; motivo: string } | null; prazo: { dias: number; motivo: string } | null }
const SEM_SUGESTAO: Sugestoes = { hora: null, prazo: null };
/** A resposta de GET /api/ordens/[id]/sugestao, conferida (qualquer outra coisa = sem sugestão) */
function lerSugestoes(d: unknown): Sugestoes {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, any>;
  const hora = o.hora && typeof o.hora.hora === "string" && /^\d{2}:\d{2}$/.test(o.hora.hora) ? { hora: o.hora.hora as string, motivo: String(o.hora.motivo ?? "") } : null;
  const prazo = o.prazo && Number.isInteger(o.prazo.dias) && o.prazo.dias >= 0 ? { dias: o.prazo.dias as number, motivo: String(o.prazo.motivo ?? "") } : null;
  return { hora, prazo };
}

/** Rótulo de um bloco só de leitura (com o ⓘ, quando há o que explicar) */
function Rotulo({ texto, dica }: { texto: string; dica?: string }) {
  return (
    <div className="flex items-center gap-1">
      <p className="text-xs font-medium text-ink-muted">{texto}</p>
      {dica && <Dica texto={dica} rotulo={texto} lado="direita" />}
    </div>
  );
}

/**
 * Gaveta "Editar OS" — a mesma no botão Editar da central e no clique do cartão do calendário. A ordem
 * é a de quem agenda (anotações de 01/12): cliente e local, equipamentos, responsável e equipe, dia,
 * hora, prazo, tipo e observações; prioridade e descrição ficam em "Mais detalhes", no fim.
 *
 *   • Equipamentos, equipe e tipo são LEITURA aqui (cada um tem o seu lugar de editar). O CLIENTE e o LOCAL se corrigem
 *     com `trocaCliente` (a tela da OS); na Agenda seguem só para ler.
 *   • DIA e HORA: com `visita`, os da visita (PATCH com a atividade, o do arrastar); sem visita, a agenda
 *     da própria OS — a antiga "Data prevista", que era um segundo campo de dia e saiu (a coluna ficou):
 *     o mesmo PATCH, sem a atividade. OS com visitas agendadas não muda o dia por aqui (ele segue a última
 *     visita), nem a OS concluída/cancelada.
 *   • SUGESTÕES (nunca gravadas sozinhas): "Usar 08:30" ao lado da hora, quando a visita está sem horário,
 *     e "Usar dd/mm" ao lado do prazo — preenchem o campo; quem grava é o Salvar.
 *   • O calendário do prazo abre no mês do dia agendado, com esse dia marcado.
 *
 * Os campos da OS vão só se mudaram, para o mesmo PUT /api/ordens/[id] (Ordens › editar). Registro
 * fechado (OS assinada, faturada ou com nota) não abre na central; do calendário, abre em leitura.
 *   • `somenteLeitura` — quem não tem "ordens › editar", ou um registro fechado, vê tudo e não muda nada;
 *   • `rodapeExtra`    — um lugar no rodapé para "Abrir a OS" (o resto da central é lá).
 */
export function EditarOs({
  os, aberto, onFechar, onAtualizado, visita, somenteLeitura = false, motivoLeitura, rodapeExtra, onReagendado, trocaCliente = false,
}: {
  os: any;
  aberto: boolean;
  onFechar: () => void;
  onAtualizado: (os: any) => void;
  visita?: VisitaDaGaveta;
  somenteLeitura?: boolean;
  /** Por que está em leitura (sem permissão, registro fechado) — aparece no alto da gaveta */
  motivoLeitura?: string | null;
  rodapeExtra?: React.ReactNode;
  /** A visita mudou de dia/hora: quem abriu a gaveta atualiza o cartão sem esperar o servidor */
  onReagendado?: (v: { atividadeId: string; data: string; hora: string }) => void;
  /** Cliente e local como campos (24/12): a OS aberta no cliente errado, ou sem local, se corrige aqui */
  trocaCliente?: boolean;
}) {
  const router = useRouter();
  const [usuarios, setUsuarios] = useState<{ id: string; nome: string }[]>([]);
  const [tiposOs, setTiposOs] = useState<{ id: string; nome: string; ativo?: boolean }[]>([]);
  const [salvando, setSalvando] = useState(false);
  // ERRO NO CAMPO: cada erro no campo dele (dia/hora, descrição); a faixa no alto da gaveta é o resumo
  const erros = useErrosDoFormulario();
  const inicial = (): Record<Campo, string> => ({
    clienteId: os.clienteId ?? os.cliente?.id ?? "",
    unidadeId: os.unidadeId ?? os.unidade?.id ?? "",
    contratoId: os.contratoId ?? os.contrato?.id ?? "",
    responsavelId: os.responsavelId ?? "",
    prazoExecucao: soData(os.prazoExecucao),
    prioridade: os.prioridade ?? "NORMAL",
    descricao: os.descricao ?? "",
    observacoes: os.observacoes ?? "",
    quantidadePrevista: os.quantidadePrevista == null ? "" : String(os.quantidadePrevista),
    // OS igual ao Field (parte 7): o Tipo de OS da própria OS
    tipoOsId: os.tipoOsId ?? os.tipoOs?.id ?? "",
  });
  const agendaInicial = () => (visita ? { dia: visita.data, hora: visita.hora } : { dia: soData(os.previsaoConclusao), hora: soHora(os.previsaoConclusao) });
  const [form, setForm] = useState<Record<Campo, string>>(inicial);
  const upd = (c: Campo, v: string) => setForm((f) => ({ ...f, [c]: v }));
  const [dia, setDia] = useState(() => agendaInicial().dia);
  const [hora, setHora] = useState(() => agendaInicial().hora);
  // O que a gaveta abriu: o servidor avisa se outra pessoa mudou o mesmo campo enquanto isso
  const [aberta, setAberta] = useState(() => ({ form: inicial(), ...agendaInicial() }));
  const [sugestoes, setSugestoes] = useState<Sugestoes>(SEM_SUGESTAO);
  // Celular: por que a visita mudou de dia (opcional; vai para o histórico da OS)
  const [motivo, setMotivo] = useState("");
  // O cliente que pediu outra data: o e-mail "Visita remarcada" sai junto, se marcado
  const [avisar, setAvisar] = useState(false);
  const travado = somenteLeitura || salvando;

  const atividades: any[] = Array.isArray(os.atividades) ? os.atividades : [];
  const daVisita = visita ? atividades.find((a) => a.id === visita.atividadeId) : undefined;
  // O dia da OS sem visita segue as visitas quando há alguma agendada: não se muda por aqui
  const temVisitaAgendada = atividades.some((a) => a.status !== "CANCELADA" && a.dataAgendada);
  // VO-38: a visita que já começou (em andamento ou concluída) não muda de dia por aqui (a mesma regra da Linha do tempo)
  const motivoAgendaFixa = osEncerrada(os.status ?? "") ? DICA_AGENDA_ENCERRADA
    : daVisita?.status && daVisita.status !== "AGENDADA" ? MSG_JA_COMECOU
      : !visita && temVisitaAgendada ? DICA_AGENDA_PELAS_VISITAS : null;
  const agendaTravada = travado || !!motivoAgendaFixa;
  const atividadeDaVisita = visita?.atividadeId;

  // Celular: quem executa a visita, trocado aqui mesmo. `null` = ainda não tocou em "Trocar técnico"
  const [execucao, setExecucao] = useState<ValorExecucao | null>(null);
  const [execGravada, setExecGravada] = useState<ValorExecucao | null>(null);
  const execInicial = execGravada ?? valorExecucaoDaAtividade(daVisita);
  const opcoesExecucao = useOpcoesExecucao(aberto && execucao !== null);
  const doContrato = useEquipesDoContrato(aberto && execucao !== null ? os.contratoId ?? os.contrato?.id : null);
  const podeTrocarTecnico = !!daVisita && !somenteLeitura && !["CONCLUIDA", "CANCELADA"].includes(daVisita.status);
  useEffect(() => { if (aberto) { setExecucao(null); setExecGravada(null); } }, [aberto, os.id, atividadeDaVisita]);

  // Reabrir a gaveta começa do que está gravado (descarta o rascunho de uma edição cancelada)
  useEffect(() => {
    if (aberto) { setAberta({ form: inicial(), ...agendaInicial() }); setForm(inicial()); const a = agendaInicial(); setDia(a.dia); setHora(a.hora); setMotivo(""); setAvisar(false); erros.limparTudo(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, os.id, atividadeDaVisita]);
  // A OS chegou nova com a gaveta aberta (outra pessoa mudou, ou um "Salvar" gravou parte): o campo que ninguém tocou passa a
  // mostrar o que está gravado; o que a pessoa digitou fica, e a mudança do outro no mesmo campo é avisada ao salvar
  const osLida = useRef(os);
  useEffect(() => {
    if (osLida.current === os) return;
    osLida.current = os;
    if (!aberto) return;
    const novo = inicial(), agenda = agendaInicial();
    const intacto = (c: Campo) => form[c] === aberta.form[c], salvo = (c: Campo) => form[c] === novo[c];
    const campos = Object.keys(novo) as Campo[];
    const agendaIntacta = dia === aberta.dia && hora === aberta.hora, agendaSalva = dia === agenda.dia && hora === agenda.hora;
    setForm((f) => Object.fromEntries(campos.map((c) => [c, intacto(c) ? novo[c] : f[c]])) as Record<Campo, string>);
    setAberta((a) => ({
      form: Object.fromEntries(campos.map((c) => [c, intacto(c) || salvo(c) ? novo[c] : a.form[c]])) as Record<Campo, string>,
      ...(agendaIntacta || agendaSalva ? agenda : { dia: a.dia, hora: a.hora }),
    }));
    if (agendaIntacta) { setDia(agenda.dia); setHora(agenda.hora); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [os]);
  useEffect(() => {
    if (!aberto || somenteLeitura || usuarios.length) return;
    fetch("/api/usuarios", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then((l) => setUsuarios(Array.isArray(l) ? l : [])).catch(() => {});
  }, [aberto, somenteLeitura, usuarios.length]);
  // Parte 7: os tipos de OS da empresa (só na OS; na visita o tipo é o da atividade)
  useEffect(() => {
    if (!aberto || somenteLeitura || visita || tiposOs.length) return;
    fetch("/api/tipos-os", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then((l) => setTiposOs(Array.isArray(l) ? l : [])).catch(() => {});
  }, [aberto, somenteLeitura, visita, tiposOs.length]);
  // As sugestões (horário e prazo) para o dia que está no campo — só leitura no servidor; nada é gravado
  useEffect(() => {
    if (!aberto || somenteLeitura || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) { setSugestoes(SEM_SUGESTAO); return; }
    let vivo = true;
    const q = new URLSearchParams({ data: dia, ...(atividadeDaVisita ? { atividadeId: atividadeDaVisita } : {}) });
    fetch(`/api/ordens/${os.id}/sugestao?${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo) setSugestoes(lerSugestoes(d)); }).catch(() => {});
    return () => { vivo = false; };
  }, [aberto, somenteLeitura, dia, os.id, atividadeDaVisita]);

  const ini = agendaInicial();
  const agendaMudou = dia !== ini.dia || hora !== ini.hora;
  const prazoSugerido = sugestoes.prazo && dia ? somarDiasIso(dia, sugestoes.prazo.dias) : null;
  const mostrarSugestaoHora = !!visita && !hora && !agendaTravada && !!sugestoes.hora;
  const mostrarSugestaoPrazo = !travado && !!prazoSugerido && prazoSugerido !== form.prazoExecucao;

  // Em leitura não há botão Salvar (e o servidor recusa de qualquer jeito): salvar() só roda editando.
  // VO-39: o dia|hora cujo conflito de horário já foi avisado (o próximo Salvar com eles confirma)
  const [conflitoAvisado, setConflitoAvisado] = useState<string | null>(null);
  // O choque já na tela para este horário e estes técnicos: o primeiro Salvar basta
  const [conflitoVisto, setConflitoVisto] = useState<string | null>(null);
  const quandoNovo = dia && hora ? deLocalBR(`${dia}T${hora}`)?.toISOString() ?? "" : "";
  const tecnicosNovos = execucao?.tecnicoIds ?? execInicial.tecnicoIds;
  const conflitoConfirmado = conflitoAvisado === `${dia}|${hora}` || (!!quandoNovo && conflitoVisto === `${quandoNovo}|${tecnicosNovos.join(",")}`);

  async function salvar() {
    const faltando: ErrosDeCampo = {};
    if (agendaMudou && !dia && visita) faltando.visitaData = "Informe o dia da visita.";
    // A hora só é exigida quando já havia uma: a visita "sem horário" continua sem, se ninguém escolher
    else if (agendaMudou && dia && !hora && ini.hora) faltando.visitaHora = MSG_HORA_INVALIDA;
    if (!form.clienteId && trocaCliente) faltando.clienteId = "Selecione o cliente da OS.";
    if (!form.descricao.trim()) faltando.descricao = "Descreva o serviço da OS.";
    const mudouTecnico = !!execucao && JSON.stringify(corpoExecucao(execucao)) !== JSON.stringify(corpoExecucao(execInicial));
    if (mudouTecnico && !temExecutor(execucao)) faltando.executor = msgSemExecutor(execucao);
    if (!erros.validar(faltando)) return;
    const alterados = camposAlterados(inicial(), form, CAMPOS);
    // OS sem visita com o dia apagado: a OS sai da agenda (o PATCH só move, não apaga)
    const limparAgenda = !visita && agendaMudou && !dia;
    const reagendar = agendaMudou && !!dia;
    if (!alterados.length && !limparAgenda && !reagendar && !mudouTecnico) { onFechar(); return; }
    setSalvando(true);
    try {
      let atualizada = os;
      if (alterados.length || limparAgenda) {
        const corpo: Record<string, unknown> = Object.fromEntries(alterados.map((c) => [c, form[c as Campo] || null]));
        if (limparAgenda) corpo.previsaoConclusao = null;
        const res = await gravarConferindoMudanca(`/api/ordens/${os.id}`, { ...corpo, antes: aberta.form });
        const d = await res.json().catch(() => null);
        // Recusado (sem permissão, registro fechado): a gaveta fica aberta com o que foi digitado
        if (!res.ok) { erros.erroDaApi(d, "Não foi possível salvar a OS. Tente de novo."); return; }
        atualizada = d;
      }
      let salvouCampos = alterados.length > 0 || limparAgenda;
      // Antes do dia: o conflito de horário do reagendar é conferido já com o técnico novo
      if (mudouTecnico && visita) {
        const res = await gravarConferindoMudanca(`/api/ordens/${os.id}/atividades/${visita.atividadeId}`, { ...corpoExecucao(execucao), antes: corpoExecucao(execInicial) });
        const d = await res.json().catch(() => null);
        if (!res.ok) {
          const motivo = (d && typeof d.erro === "string" && d.erro) || "Não foi possível trocar o técnico. Tente de novo.";
          erros.definirGeral(salvouCampos ? `Os campos da OS foram salvos, mas o técnico não: ${motivo}` : motivo); erros.focar();
          if (salvouCampos) onAtualizado(atualizada);
          return;
        }
        setExecGravada(execucao);
        salvouCampos = true;
      }
      if (reagendar) {
        // O MESMO caminho do arrastar no calendário (PATCH): o dia, a hora (se houver) e, com visita, a atividade
        const res = await gravarConferindoMudanca(`/api/ordens/${os.id}`, {
            data: dia, antes: { agenda: `${aberta.dia} ${aberta.hora}` }, ...(hora ? { hora } : {}), ...(visita ? { atividadeId: visita.atividadeId } : {}),
            // VO-39: com o conflito já avisado para o mesmo dia e hora, Salvar confirma
            ...(conflitoConfirmado ? { confirmarConflito: true } : {}),
            ...(motivo ? { motivo } : {}),
        }, "PATCH");
        const d = await res.json().catch(() => null);
        if (!res.ok) {
          const conflito = res.status === 409 && Array.isArray(d?.conflitos) && d.conflitos.length > 0;
          setConflitoAvisado(conflito ? `${dia}|${hora}` : null);
          const motivo = conflito
            ? `${d.erro} Para mover mesmo assim, clique em Salvar de novo.`
            : (d && typeof d.erro === "string" && d.erro) || (visita ? "Não foi possível reagendar a visita. Tente de novo." : "Não foi possível reagendar a OS. Tente de novo.");
          const feito = mudouTecnico && !alterados.length ? "O técnico foi trocado" : "Os campos da OS foram salvos";
          // O erro vai para o campo (dia/hora) quando o servidor diz qual; senão, para a faixa
          erros.erroDaApi({ ...(d ?? {}), erro: salvouCampos ? `${feito}, mas o dia não: ${motivo}` : motivo }, motivo);
          if (salvouCampos) onAtualizado(atualizada);
          return;
        }
        if (visita) onReagendado?.({ atividadeId: visita.atividadeId, data: dia, hora });
        if (visita && avisar) void avisarClienteRemarcada(visita.atividadeId, motivo);
        const quando = `${isoParaBr(dia)}${hora ? ` às ${hora}` : " (sem horário)"}`;
        toast(salvouCampos
          ? `OS salva e ${visita ? "visita reagendada" : "reagendada"} para ${quando}.`
          : `${visita ? "Visita" : "OS"} reagendada para ${quando}.`);
      } else {
        toast(mudouTecnico && !alterados.length ? "Técnico da visita alterado." : "OS salva.");
      }
      onAtualizado(atualizada);
      onFechar();
      // Cliente e local mudam a tela inteira da OS (equipamentos, vínculos, cobrança): ela se refaz no servidor
      if (alterados.some((c) => c === "clienteId" || c === "unidadeId" || c === "contratoId")) router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  /* ── o que a gaveta só mostra ── */
  const cliente = os.cliente as { id: string; nome: string; nomeFantasia?: string | null } | undefined;
  const unidade = os.unidade as { nome: string; cidade?: string | null; estado?: string | null } | null | undefined;
  const vinculos: any[] = visita ? (daVisita?.equipamentos ?? []) : atividades.flatMap((a) => a.equipamentos ?? []);
  const equipamentos: any[] = [...new Map(
    [os.equipamento, ...vinculos.map((v) => v?.equipamento)].filter((e) => e && e.id).map((e) => [e.id, e]),
  ).values()];
  const quemExecuta: string[] = daVisita
    ? [...new Set([daVisita.tecnico?.nome, ...(daVisita.tecnicosEquipe ?? []).map((t: any) => t?.tecnico?.nome)].filter(Boolean) as string[])]
    : [];
  const tipos: string[] = visita
    ? [daVisita?.tipoOs?.nome].filter(Boolean)
    : [...new Set(atividades.filter((a) => a.status !== "CANCELADA").map((a) => a.tipoOs?.nome).filter(Boolean) as string[])];

  return (
    <ErrosDoFormulario valor={erros}>
    <Drawer
      aberto={aberto} onFechar={onFechar} titulo={somenteLeitura ? rotuloDaOs(os.chamadoNumero ?? os.numero) : `Editar a ${rotuloDaOs(os.chamadoNumero ?? os.numero)}`}
      rodape={
        <div className="flex items-center justify-between gap-2 w-full">
          <div>{rodapeExtra}</div>
          <div className="flex justify-end gap-2">
            {somenteLeitura ? (
              <Button variant="secondary" onClick={onFechar} data-fechar-os>Fechar</Button>
            ) : (
              <>
                <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
                <Button onClick={salvar} loading={salvando} data-salvar-os>Salvar</Button>
              </>
            )}
          </div>
        </div>
      }
    >
      <div ref={erros.ref} className="space-y-4" data-editar-os data-somente-leitura={somenteLeitura || undefined}>
        {somenteLeitura && motivoLeitura && (
          <p role="note" className="text-sm text-ink-muted bg-surface-alt border border-surface-border rounded-lg px-3 py-2" data-motivo-leitura>{motivoLeitura}</p>
        )}
        {/* A faixa no alto da gaveta é só o resumo: o erro mora no campo (ERRO NO CAMPO) */}
        {erros.temErros && <div data-erro-os><ResumoDeErros /></div>}

        {/* 1. Cliente e local */}
        {trocaCliente && !somenteLeitura && aberto ? (
          <ClienteELocal key={aberta.form.clienteId + aberta.form.unidadeId} os={os} valores={form} original={aberta.form} travado={travado}
            onMudar={(p) => setForm((f) => ({ ...f, ...p }))} />
        ) : (
        <div className="text-sm" data-cliente-os>
          <Rotulo texto="Cliente e local" />
          {cliente ? (
            <p className="text-ink">
              <Link href={`/clientes/${cliente.id}`} className="font-medium text-acento hover:text-acento-hover" data-link-cliente-os>{cliente.nomeFantasia || cliente.nome}</Link>
              {unidade && <span className="text-ink-muted"> · {unidade.nome}{unidade.cidade ? ` — ${unidade.cidade}${unidade.estado ? `/${unidade.estado}` : ""}` : ""}</span>}
            </p>
          ) : <p className="text-ink-muted">—</p>}
        </div>
        )}

        {/* Celular: quem executa logo abaixo do cliente, com a troca ali mesmo (no computador, a linha do item 3) */}
        {daVisita && (
          <div className="lg:hidden text-sm" data-tecnico-celular>
            {execucao ? (
              <FormField label="Quem executa" name="executor" valor={execucao.tecnicoIds.join()}>
                <SeletorExecucao opcoes={opcoesExecucao} doContrato={doContrato} tipoOsId={daVisita.tipoOs?.id ?? daVisita.tipoOsId ?? ""} valor={execucao} onChange={setExecucao}
                  cartoes jaTrocando conhecidos={conhecidosDaAtividade(daVisita)} />
              </FormField>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Rotulo texto="Quem executa" />
                  <p className={quemExecuta.length ? "text-ink break-words" : "text-ink-muted"}>
                    {quemExecuta.length ? quemExecuta.join(", ") : "Sem técnico definido"}{daVisita.equipe?.nome ? ` · ${rotuloEquipe(daVisita.equipe.nome)}` : ""}
                  </p>
                </div>
                {podeTrocarTecnico && (
                  <Button type="button" variant="outline" className="shrink-0" disabled={travado} onClick={() => setExecucao(execInicial)} data-trocar-tecnico>
                    {quemExecuta.length ? "Trocar técnico" : "Escolher técnico"}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {/* 2. Equipamentos (o lote da visita; sem visita, os da OS). Trocado o cliente, somem: são do anterior e saem da OS */}
        {!(trocaCliente && form.clienteId !== aberta.form.clienteId) && (
        <div className="text-sm" data-equipamentos-os>
          <Rotulo texto="Equipamentos" />
          {equipamentos.length ? (
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {equipamentos.map((e) => (
                <li key={e.id}>
                  <Link href={`/equipamentos/${e.id}`} className="inline-flex items-center max-lg:min-h-11 max-lg:px-3 text-xs px-2 py-0.5 rounded-full bg-surface-alt border border-surface-border text-ink hover:border-acento" data-equipamento-os>{nomeEquipamento(e)}</Link>
                </li>
              ))}
            </ul>
          ) : <PrimeiraVez compacto frase="Nenhum equipamento vinculado." />}
        </div>
        )}

        {/* A25: quantos equipamentos a OS deve atender (o aviso de previsto x vinculado fica no Resumo da OS) */}
        <FormField label="Equipamentos previstos" name="quantidadePrevista" valor={form.quantidadePrevista} dica={DICA_PREVISTO} className="max-w-[12rem]">
          <Input type="text" inputMode="numeric" maxLength={4} placeholder="não informado" value={form.quantidadePrevista}
            onChange={(e) => upd("quantidadePrevista", e.target.value.replace(/\D/g, ""))} disabled={travado} data-previsto-os />
        </FormField>

        {/* 3. Responsável (edita) e quem executa a visita (só mostra: muda no painel de Atividades) */}
        <div className="space-y-1.5">
          <FormField label="Responsável" dica={DICA_RESPONSAVEL}>
            <Select value={form.responsavelId} onChange={(e) => upd("responsavelId", e.target.value)} placeholder="Sem responsável" disabled={travado} data-responsavel-os>
              {[...usuarios, ...(os.responsavel && !usuarios.some((u) => u.id === os.responsavelId) ? [{ id: os.responsavelId, nome: os.responsavel.nome }] : [])]
                .map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </Select>
          </FormField>
          {daVisita && (
            <p className="max-lg:hidden text-xs text-ink-muted" data-equipe-visita>
              Na visita: {quemExecuta.length ? quemExecuta.join(", ") : "sem técnico definido"}{daVisita.equipe?.nome ? ` · ${rotuloEquipe(daVisita.equipe.nome)}` : ""}
            </p>
          )}
        </div>

        {/* 4 e 5. Dia e hora: os da visita (com ela) ou a agenda da OS */}
        <CamposAgendamento
          legenda={visita ? "Agendamento desta visita" : "Agendamento da OS"}
          rotuloDia={visita ? "Dia da visita" : "Dia agendado"} rotuloHora={visita ? "Hora da visita" : "Hora agendada"}
          dia={dia} hora={hora} onDia={setDia} onHora={setHora} desabilitado={agendaTravada}
          nomeDia="visitaData" nomeHora="visitaHora" placeholderHora="sem horário"
          dicaDia={motivoAgendaFixa ?? (visita ? DICA_DIA_VISITA : DICA_DIA_OS)} dicaHora={DICA_HORA}
          atributos={{ "data-visita-gaveta": visita ? "" : undefined }}
          abaixoDoDia={!agendaTravada && (
            // No celular, trocar para amanhã sem abrir o calendário
            <div className="sm:hidden mt-2 flex gap-2" data-atalhos-dia>
              {([["Hoje", 0], ["Amanhã", 1]] as const).map(([rotulo, n]) => {
                const chave = chaveHojeBR(n);
                return (
                  <button key={rotulo} type="button" onClick={() => setDia(chave)} aria-pressed={dia === chave} data-atalho-dia={rotulo}
                    className={cn("flex-1 min-h-11 rounded-lg border text-sm font-medium", dia === chave ? "border-acento bg-acento-claro text-acento" : "border-surface-border bg-white text-ink")}>{rotulo}</button>
                );
              })}
            </div>
          )}
          abaixoDaHora={mostrarSugestaoHora && (
            <button type="button" onClick={() => setHora(sugestoes.hora!.hora)} title={sugestoes.hora!.motivo} data-sugestao-hora
              className={cn("mt-1 text-left text-xs font-medium text-acento hover:text-acento-hover", ALVO_TOQUE_LG)}>
              Usar {sugestoes.hora!.hora} <span className="font-normal text-ink-muted" data-motivo-sugestao>({sugestoes.hora!.motivo})</span>
            </button>
          )}
        />

        {/* O choque aparece ao escolher o dia, com a primeira hora livre em um toque: sem salvar para descobrir */}
        {visita && daVisita && agendaMudou && !!dia && !!hora && !agendaTravada && conflitoAvisado !== `${dia}|${hora}` && (
          <AvisoConflito quando={quandoNovo} tecnicoIds={tecnicosNovos} duracaoMin={String(daVisita.duracaoMin ?? "")}
            exceto={visita.atividadeId} horaLivre={sugestoes.hora?.hora !== hora ? sugestoes.hora?.hora : undefined} onUsarHoraLivre={setHora} onVisto={setConflitoVisto} />
        )}

        {/* No celular, remarcar já diz por quê: o cliente não estava, pediu outra data… (lib/os/motivo-reagendar) */}
        {agendaMudou && !!dia && !!ini.dia && !agendaTravada && (
          <FormField label="Motivo da mudança" className="lg:hidden">
            <Select value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo da mudança" data-motivo-reagendar>
              <option value="">Não informar</option>
              {MOTIVOS_REAGENDAR.map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </FormField>
        )}
        {visita && agendaMudou && !!dia && !agendaTravada && <CaixaAvisarCliente marcada={avisar} onMudar={setAvisar} desativada={travado} />}

        {/* 6. Prazo: o calendário abre no mês do dia agendado, com ele marcado */}
        <div data-prazo-os>
          <FormField label="Prazo para concluir" name="prazoExecucao" valor={form.prazoExecucao} dica={DICA_PRAZO}>
            <InputData
              aria-label="Prazo para concluir" value={form.prazoExecucao} onChange={(v) => upd("prazoExecucao", v)} disabled={travado}
              referencia={dia || undefined} destaque={dia || undefined} rotuloDestaque={visita ? "dia da visita" : "dia agendado"}
            />
          </FormField>
          {mostrarSugestaoPrazo && (
            <button type="button" onClick={() => upd("prazoExecucao", prazoSugerido!)} title={sugestoes.prazo!.motivo} data-sugestao-prazo
              className={cn("mt-1 text-left text-xs font-medium text-acento hover:text-acento-hover", ALVO_TOQUE_LG)}>
              Usar {diaMes(prazoSugerido!)} <span className="font-normal text-ink-muted" data-motivo-sugestao>({sugestoes.prazo!.motivo})</span>
            </button>
          )}
        </div>

        {/* 7. Tipo: na visita, o da atividade (só mostra); na OS, o Tipo de OS da própria OS (parte 7), como no Field */}
        {visita ? (
          <div className="text-sm" data-tipo-os>
            <Rotulo texto="Tipo de serviço" dica={DICA_TIPO} />
            <p className={tipos.length ? "text-ink" : "text-ink-muted"}>{tipos.length ? tipos.join(", ") : "Sem tipo definido"}</p>
          </div>
        ) : (
          <div className="text-sm" data-tipo-os>
            <FormField label="Tipo de OS" dica={DICA_TIPO_OS}>
              <Select value={form.tipoOsId} onChange={(e) => upd("tipoOsId", e.target.value)} disabled={travado} aria-label="Tipo de OS" data-tipo-os-campo>
                <option value="">Sem tipo</option>
                {[...tiposOs.filter((t) => t.ativo !== false || t.id === form.tipoOsId),
                  ...(os.tipoOs && !tiposOs.some((t) => t.id === os.tipoOs.id) ? [os.tipoOs] : [])]
                  .map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </Select>
            </FormField>
            {tipos.length > 0 && <p className="mt-1 text-xs text-ink-muted" data-tipos-atividades>Nas atividades: {tipos.join(", ")}</p>}
          </div>
        )}

        {/* 8. Observações */}
        <FormField label="Observações" dica="Aparece no relatório que o cliente recebe.">
          <Textarea value={form.observacoes} onChange={(e) => upd("observacoes", e.target.value)} rows={2} disabled={travado} data-observacoes-os />
        </FormField>

        {/* O resto, para nada se perder */}
        <fieldset className="space-y-3 pt-3 border-t border-surface-border" data-mais-detalhes-os>
          <legend className="text-xs font-semibold text-ink-muted uppercase tracking-wider">Mais detalhes</legend>
          <FormField label="Prioridade">
            <Select value={form.prioridade} onChange={(e) => upd("prioridade", e.target.value)} className="sm:max-w-xs" disabled={travado} data-prioridade-os>
              {Object.entries(LABELS_PRIORIDADE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </FormField>
          <FormField label="Descrição" required={!somenteLeitura} name="descricao">
            <Textarea value={form.descricao} onChange={(e) => upd("descricao", e.target.value)} rows={3} disabled={travado} data-descricao-os />
          </FormField>
        </fieldset>
      </div>
    </Drawer>
    </ErrosDoFormulario>
  );
}
