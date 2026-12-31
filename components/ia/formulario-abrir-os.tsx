"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Link2, Lock, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClienteCombobox, type ClienteOpcao } from "@/components/ui/cliente-combobox";
import { BuscaSelect } from "@/components/ui/busca-select";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useModulos } from "@/components/providers/modulos-provider";
import { AvisoConflito } from "@/components/os/nova/aviso-conflito";
import { GavetaEquipamentos } from "@/components/os/gaveta-equipamentos";
import { SeletorExecucao, aplicarExecutor, corpoExecucao, msgSemExecutor, temExecutor, useOpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { msgSemCompetencia, semCompetenciaNoTipo } from "@/components/os/seletor-tecnicos";
import { UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { ehRegraContrato, numeroENome, type RegraContratoTela } from "@/lib/contratos/contrato-do-chamado";
import { instanteBR } from "@/lib/fuso";
import type { CampoDoAviso, EdicaoOs, FormularioOs } from "@/lib/ia/abrir-os";
import { DESCRICAO_OS_MAX, MSG_SEM_TIPO_OS } from "@/lib/os/nova-os";
import { detalheEquipamento, rotuloEquipamento } from "@/lib/os/vincular-equipamentos";
import { LABELS_PRIORIDADE } from "@/lib/utils";

/**
 * Frivo IA, "Abrir OS falando": os campos do cartão da OS nova, com os MESMOS seletores e as mesmas regras da tela Nova OS
 * (cliente, local, contrato do local, equipamentos, tipo, equipe ou colaboradores com o veículo, data e hora). O chat
 * preencheu o que a pessoa disse; aqui ela confere e troca o que quiser. Nada é gravado: quem grava é o Confirmar do
 * cartão (components/ia/cartao-proposta-ia), que pede os campos por `montar`.
 *
 * A mensagem ao cliente começa desmarcada e volta a ficar desmarcada quando o cliente ou a data mudam.
 */

type Local = { id: string; nome: string; cidade?: string | null };
type Erros = Partial<Record<"cliente" | "tipo" | "descricao" | "executor" | "data" | "hora", string>>;

/** Dia e hora do cartão, em Brasília, como a rota da tela recebe ("" = sem data) */
export function instanteDoCartao(dia: string, hora: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia), h = /^(\d{2}):(\d{2})$/.exec(hora);
  return d && h ? instanteBR(+d[1], +d[2] - 1, +d[3], +h[1], +h[2]).toISOString() : "";
}

const buscar = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);

/** Enquanto a lista não chega, o que o chat já achou aparece pelo nome */
const comOEscolhido = (opcoes: { value: string; label: string }[], id: string, nomes: Record<string, string>) =>
  id && nomes[id] && !opcoes.some((o) => o.value === id) ? [...opcoes, { value: id, label: nomes[id] }] : opcoes;

export function FormularioAbrirOs({ valor, onChange, montar, aoFicarPronto, travado }: {
  valor: FormularioOs;
  onChange: (f: FormularioOs) => void;
  /** O Confirmar chama: devolve os campos conferidos, ou null (e o erro aparece no campo) */
  montar: MutableRefObject<(() => EdicaoOs | null) | null>;
  aoFicarPronto: () => void;
  travado: boolean;
}) {
  const modulos = useModulos();
  const temContratos = modulos.tem("contratos"), temEquipamentos = modulos.tem("equipamentos");
  const opcoes = useOpcoesExecucao();
  const [tipos, setTipos] = useState<{ id: string; nome: string; ativo?: boolean }[]>([]);
  const [locais, setLocais] = useState<Local[]>([]);
  const [regra, setRegra] = useState<RegraContratoTela | null>(null);
  const [gaveta, setGaveta] = useState(false);
  const [avisarCliente, setAvisarCliente] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const clienteId = clienteDaEscolha(valor.clienteId);
  // As listas chegam depois: o que muda o cartão parte sempre do valor de agora
  const atual = useRef(valor);
  atual.current = valor;
  const mudar = (v: Partial<FormularioOs>, campo?: CampoDoAviso) =>
    onChange({ ...atual.current, ...v, ...(campo && { avisos: atual.current.avisos.filter((a) => a.campo !== campo) }) });
  const limpar = (campo: keyof Erros) => setErros((e) => (e[campo] ? { ...e, [campo]: undefined } : e));

  useEffect(() => { void buscar("/api/tipos-os").then((d) => setTipos(Array.isArray(d) ? d : [])); }, []);

  useEffect(() => {
    setLocais([]);
    if (!clienteId) return;
    let vivo = true;
    void buscar(`/api/unidades?clienteId=${encodeURIComponent(clienteId)}`).then((d) => {
      if (!vivo || !Array.isArray(d)) return;
      setLocais(d);
      // Cliente com um local só: ele já vem escolhido, como na tela
      if (d.length === 1 && !atual.current.unidadeId) mudar({ unidadeId: d[0].id });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId]);

  // O contrato do atendimento: a regra única do cliente e do local, como na tela
  useEffect(() => {
    setRegra(null);
    if (!clienteId || !temContratos) return;
    let vivo = true;
    void buscar(`/api/contratos/atendimento?${new URLSearchParams({ clienteId, ...(valor.unidadeId && { unidadeId: valor.unidadeId }) })}`).then((d) => {
      if (!vivo || !ehRegraContrato(d)) return;
      setRegra(d);
      const de = atual.current.contratoId;
      const para = d.modo === "sem-contrato" ? "" : d.modo === "escolher" && d.opcoes.some((o) => o.id === de) ? de : d.contratoId ?? "";
      if (para !== de) mudar({ contratoId: para });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, valor.unidadeId, temContratos]);

  const execucao: ValorExecucao = {
    tecnicoIds: valor.tecnicos.map((t) => t.id), responsavelId: valor.responsavelId, equipeId: valor.equipeId, veiculoId: valor.veiculoId,
    ...(valor.equipeIds?.length && { equipeIds: valor.equipeIds }),
  };
  const conhecidos = Object.fromEntries(valor.tecnicos.map((t) => [t.id, { nome: t.nome }]));
  const nomeDe = (id: string) => opcoes.tecnicos.find((t) => t.id === id)?.nome ?? conhecidos[id]?.nome ?? "";
  function mudarExecucao(v: ValorExecucao) {
    limpar("executor");
    mudar({ tecnicos: v.tecnicoIds.map((id) => ({ id, nome: nomeDe(id) })), responsavelId: v.responsavelId, equipeId: v.equipeId, equipeIds: v.equipeIds, veiculoId: v.veiculoId }, "agenda");
  }
  // Trocou o tipo com a equipe escolhida: a equipe entra de novo, só com quem tem a competência
  function mudarTipo(id: string) {
    limpar("tipo"); limpar("executor");
    const refeita = valor.equipeId && !(valor.equipeIds && valor.equipeIds.length > 1) ? aplicarExecutor({ tipo: "equipe", id: valor.equipeId }, opcoes, id) : null;
    mudar({ tipoOsId: id, ...(refeita && { tecnicos: refeita.tecnicoIds.map((x) => ({ id: x, nome: nomeDe(x) })), responsavelId: refeita.responsavelId }) });
  }
  function trocarCliente(id: string, escolhido?: ClienteOpcao) {
    if (id === valor.clienteId) return;
    limpar("cliente"); setAvisarCliente(false);
    // O nome do novo fica no cartão: a conversa reaberta mostra o campo preenchido, como o que o chat achou
    onChange({ ...valor, clienteId: id, unidadeId: "", contratoId: "", equipamentos: [], nomes: { ...(escolhido && { [id]: nomeExibido(escolhido) }), ...valor.nomes }, avisos: valor.avisos.filter((a) => a.campo === "agenda") });
  }
  const agendar = (v: { dia?: string; hora?: string }) => { limpar("data"); limpar("hora"); setAvisarCliente(false); mudar(v, "agenda"); };

  const quando = instanteDoCartao(valor.dia, valor.hora);
  montar.current = () => {
    const sem = semCompetenciaNoTipo(execucao, opcoes.tecnicos, valor.tipoOsId);
    const faltando: Erros = {
      ...(!valor.clienteId && { cliente: "Selecione o cliente." }),
      ...(!valor.tipoOsId && { tipo: MSG_SEM_TIPO_OS }),
      ...(valor.descricao.trim().length < 5 && { descricao: "Descreva o serviço ou problema." }),
      ...(!temExecutor(execucao) ? { executor: msgSemExecutor(execucao) } : sem.length > 0 && { executor: msgSemCompetencia(sem.map((t) => t.nome)) }),
      ...(valor.dia && !valor.hora && { hora: "Informe a hora." }),
      ...(valor.hora && !valor.dia && { data: "Informe a data." }),
    };
    setErros(faltando);
    if (Object.keys(faltando).length) return null;
    return {
      clienteId: valor.clienteId, unidadeId: valor.unidadeId || null, contratoId: temContratos && valor.contratoId ? valor.contratoId : null,
      equipamentoIds: temEquipamentos ? valor.equipamentos.map((e) => e.id) : [], descricao: valor.descricao.trim(), prioridade: valor.prioridade,
      execucao: { tipoOsId: valor.tipoOsId, ...corpoExecucao(execucao), dataAgendada: quando || null },
      avisarTecnico: valor.avisarTecnico, avisarCliente: avisarCliente && podeAvisar,
    };
  };
  // O Confirmar espera equipes, colaboradores e veículos: sem eles, a competência não seria conferida
  useEffect(() => { if (!opcoes.carregando) aoFicarPronto(); }, [opcoes.carregando]); // eslint-disable-line react-hooks/exhaustive-deps

  const podeAvisar = valor.podeAvisarCliente && !!quando;
  const motivoSemAviso = !valor.podeAvisarCliente ? "O seu perfil não envia aviso ao cliente." : !quando ? "Informe a data e a hora para avisar o cliente." : null;
  const tiposAtivos = tipos.filter((t) => t.ativo !== false || t.id === valor.tipoOsId);

  return (
    <fieldset disabled={travado} className="mt-2 min-w-0 space-y-3" data-formulario-os>
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
        <FormField label="Cliente" required error={erros.cliente}>
          {/* O achado entra como valor (initialLabel), não como texto de exemplo: preenchido antes de a lista chegar */}
          <ClienteCombobox value={valor.clienteId} onChange={trocarCliente} initialLabel={valor.nomes[valor.clienteId]} placeholder="Selecione o cliente" disabled={travado} />
        </FormField>
        <FormField label="Local">
          <BuscaSelect rotulo="Local" value={valor.unidadeId} onChange={(v) => mudar({ unidadeId: v }, "local")} placeholder="Selecione" disabled={travado || !clienteId}
            options={[...(valor.unidadeId ? [{ value: "", label: "Sem local" }] : []), ...comOEscolhido(locais.map(UNIDADE.opcao), valor.unidadeId, valor.nomes)]} atributos={{ "data-campo-local": "" }} />
        </FormField>
        {temContratos && !!regra?.opcoes.length && (
          <FormField label="Contrato vinculado">
            {regra.modo === "travado" ? (
              <p className="flex items-center gap-2 rounded-lg border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink" data-contrato-travado>
                <Lock className="h-3.5 w-3.5 text-ink-muted" aria-hidden />{regra.opcoes[0]?.numero}
              </p>
            ) : (
              <Select value={valor.contratoId} onChange={(e) => mudar({ contratoId: e.target.value })} data-contrato-da-os>
                <option value="">Sem contrato</option>
                {regra.opcoes.map((c) => <option key={c.id} value={c.id}>{numeroENome(c)}{c.id === regra.contratoId ? " (sugerido)" : ""}</option>)}
              </Select>
            )}
          </FormField>
        )}
        <FormField label="Tipo de OS" required error={erros.tipo}>
          <BuscaSelect rotulo="Tipo de OS" value={valor.tipoOsId} onChange={mudarTipo} placeholder="Selecione o tipo de OS" disabled={travado}
            options={comOEscolhido(tiposAtivos.map((t) => ({ value: t.id, label: t.nome })), valor.tipoOsId, valor.nomes)} atributos={{ "data-campo-tipo-os": "" }} />
        </FormField>
      </div>

      {temEquipamentos && (
        <FormField label="Equipamentos atendidos">
          <div className="space-y-2" data-equipamentos-do-cartao>
            {valor.equipamentos.length > 0 && (
              <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
                {valor.equipamentos.map((e) => (
                  <li key={e.id} className="flex items-center gap-2 px-3 py-2" data-equipamento-escolhido={e.id}>
                    <Wrench className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm text-ink">{e.nome}</span>
                      {e.detalhe && <span className="block break-words text-xs text-ink-muted">{e.detalhe}</span>}
                    </span>
                    <button type="button" onClick={() => mudar({ equipamentos: valor.equipamentos.filter((x) => x.id !== e.id) })} aria-label={`Tirar ${e.nome} da OS`}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded text-ink-subtle hover:bg-atrasado-claro hover:text-atrasado"><X className="h-4 w-4" aria-hidden /></button>
                  </li>
                ))}
              </ul>
            )}
            <Button type="button" variant="secondary" disabled={travado || !clienteId} onClick={() => setGaveta(true)} data-vincular-equipamento>
              <Link2 className="h-4 w-4" aria-hidden />{valor.equipamentos.length ? "Editar equipamentos" : "Vincular equipamento"}
            </Button>
          </div>
        </FormField>
      )}

      <FormField label="Descreva o serviço ou problema" required error={erros.descricao}>
        <Textarea value={valor.descricao} rows={2} onChange={(e) => { limpar("descricao"); mudar({ descricao: e.target.value.slice(0, DESCRICAO_OS_MAX) }); }} />
      </FormField>

      <FormField label="Equipe ou colaboradores" required error={erros.executor}>
        <SeletorExecucao opcoes={opcoes} tipoOsId={valor.tipoOsId} valor={execucao} onChange={mudarExecucao} erro={!!erros.executor} conhecidos={conhecidos} enxuto />
      </FormField>

      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))]">
        <FormField label="Data da visita" formato="data" error={erros.data} hint={valor.dia ? undefined : "Sem data, a OS não aparece no app do colaborador."}>
          <InputData aria-label="Data da visita" value={valor.dia} onChange={(dia) => agendar({ dia })} disabled={travado} />
        </FormField>
        <FormField label="Hora" formato="hora" error={erros.hora}>
          <InputHora aria-label="Hora" value={valor.hora} onChange={(hora) => agendar({ hora })} disabled={travado} />
        </FormField>
        <FormField label="Prioridade">
          <Select value={valor.prioridade} onChange={(e) => mudar({ prioridade: e.target.value })} data-campo-prioridade>
            {Object.entries(LABELS_PRIORIDADE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </FormField>
      </div>
      <AvisoConflito quando={quando} tecnicoIds={execucao.tecnicoIds} duracaoMin="" />

      <div className="space-y-1" role="group" aria-label="Avisos">
        <label className="flex min-h-10 items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="h-4 w-4 shrink-0 accent-frivo-600" checked={valor.avisarTecnico} onChange={(e) => mudar({ avisarTecnico: e.target.checked })} data-avisar-tecnico />
          Avisar o técnico no app
        </label>
        <label className={`flex min-h-10 items-center gap-2 text-sm ${podeAvisar ? "text-ink" : "text-ink-muted"}`}>
          <input type="checkbox" className="h-4 w-4 shrink-0 accent-frivo-600" checked={avisarCliente && podeAvisar} disabled={!podeAvisar}
            onChange={(e) => { setAvisarCliente(e.target.checked); mudar({}, "avisarCliente"); }} data-avisar-cliente />
          Avisar o cliente por e-mail
        </label>
        {motivoSemAviso && <p className="text-xs text-ink-muted" data-sem-aviso-cliente>{motivoSemAviso}</p>}
      </div>

      {clienteId && gaveta && (
        <GavetaEquipamentos aberto onFechar={() => setGaveta(false)} clienteId={clienteId} unidadeId={valor.unidadeId || null} unidades={locais.map(UNIDADE.opcao)}
          selecionados={valor.equipamentos.map((e) => ({ id: e.id, nome: e.nome, marca: "", modelo: "" }))}
          onConfirmar={(l) => mudar({
            equipamentos: l.map((e) => valor.equipamentos.find((x) => x.id === e.id) ?? { id: e.id, nome: rotuloEquipamento(e), detalhe: detalheEquipamento(e, locais.length > 1) }),
          }, "equipamentos")} />
      )}
    </fieldset>
  );
}
