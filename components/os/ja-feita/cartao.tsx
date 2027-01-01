"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, Clock, Link2, Lock, Plus, UserCheck, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BuscaSelect } from "@/components/ui/busca-select";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { FormField, FormSection } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useModulos } from "@/components/providers/modulos-provider";
import { GavetaEquipamentos } from "@/components/os/gaveta-equipamentos";
import { SeletorExecucao, aplicarExecutor, useOpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { msgSemCompetencia, semCompetenciaNoTipo } from "@/components/os/seletor-tecnicos";
import { UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { ConferirEquipamento } from "@/components/tecnico/contar";
import { ClienteNoApp } from "@/components/os/ja-feita/cliente-no-app";
import { AdicionarFotos, FotosComLegenda } from "@/components/os/ja-feita/relato";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { ehRegraContrato, numeroENome, type RegraContratoTela } from "@/lib/contratos/contrato-do-chamado";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import type { EquipamentoContado } from "@/lib/ia/contar";
import { DESCRICAO_OS_MAX } from "@/lib/os/nova-os";
import { detalheEquipamento, rotuloEquipamento } from "@/lib/os/vincular-equipamentos";
import { textoContador, horariosForaDoPrevisto } from "@/lib/os/ficha/editar-atividade";
import { comDiaDaConclusao, horaDasFotos, momentos, type CartaoJaFeita, type ErrosDoCartao } from "@/lib/os/ja-feita/cartao";
import type { CampoLido } from "@/lib/os/ja-feita/leitura";
import type { Escolhivel, JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";
import { itensQueFaltam, textoItensQueFaltam } from "@/lib/os/ja-feita/faltam";
import { operacoesDaConferencia, textoGravados, type Conferencia } from "@/lib/tecnico/contar-gravar";

/**
 * OS do que já foi feito, o cartão: os campos da Nova OS com os mesmos seletores, na ordem e com os nomes da OS e de Editar
 * atividade: cliente, dados da OS, início e conclusão, equipe ao lado, checklist, materiais e fotos com legenda. O que não foi dito fica em branco e marcado; o que foi dito mostra o trecho da fala.
 */
type Local = { id: string; nome: string; cidade?: string | null };
type Mudar = (v: Partial<JaFeitaGuardada> | ((g: JaFeitaGuardada) => Partial<JaFeitaGuardada>)) => void;
const buscar = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const comOEscolhido = (opcoes: { value: string; label: string }[], id: string, nomes: Record<string, string>) =>
  id && nomes[id] && !opcoes.some((o) => o.value === id) ? [...opcoes, { value: id, label: nomes[id] }] : opcoes;

/** O que a fala propôs neste equipamento e ainda não foi conferido */
export const temParaConferir = (e: EquipamentoContado) => e.itens.length + e.campos.length + e.pecas.length + e.perguntas.length + (e.observacao ? 1 : 0) + (e.parado ? 1 : 0) + (e.tudoNormal ? 1 : 0) > 0;

export function CartaoDaOs({ g, mudar, erros, aoCorrigir, aoEscolher, online, lendoChecklist, travado }: {
  g: JaFeitaGuardada; mudar: Mudar; erros: ErrosDoCartao & { checklist?: string; fotos?: string }; aoCorrigir: (campos: (CampoLido | "checklist" | "fotos")[]) => void;
  aoEscolher: (campo: Escolhivel, opcao: string) => void; online: boolean; lendoChecklist: boolean; travado: boolean;
}) {
  const modulos = useModulos();
  const temContratos = modulos.tem("contratos") && !g.app, temEquipamentos = modulos.tem("equipamentos");
  const opcoes = useOpcoesExecucao(!g.app);
  const [tipos, setTipos] = useState<{ id: string; nome: string; ativo?: boolean }[]>([]);
  const [locais, setLocais] = useState<Local[]>([]);
  const [regra, setRegra] = useState<RegraContratoTela | null>(null);
  const [gaveta, setGaveta] = useState(false);
  const [conferindo, setConferindo] = useState<string | null>(null);
  const [material, setMaterial] = useState({ descricao: "", quantidade: "1" });
  const lido = g.lido!, c = lido.cartao;
  const clienteId = clienteDaEscolha(c.clienteId);
  const atual = useRef(c);
  atual.current = c;

  /** `campos`: o que a pessoa mudou à mão. O trecho, as opções e o aviso deles saem */
  const editar = (v: Partial<CartaoJaFeita>, campos: CampoLido[] = []) => {
    if (campos.length) aoCorrigir(campos);
    mudar((x) => {
      const l = x.lido!, editados = [...new Set([...(x.editados ?? []), ...campos])], sem = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([k]) => !campos.includes(k as CampoLido))) as T;
      return { lido: { ...l, cartao: comDiaDaConclusao({ ...l.cartao, ...v }, editados), trechos: sem(l.trechos), opcoes: sem(l.opcoes), avisos: sem(l.avisos) }, ...(campos.length && { editados }) };
    });
  };

  useEffect(() => { void buscar(g.app ? "/api/tecnico/ordens" : "/api/tipos-os").then((d) => setTipos(Array.isArray(d) ? d : d?.tipos ?? [])); }, [g.app]);
  useEffect(() => {
    setLocais([]);
    if (!clienteId) return;
    let vivo = true;
    // Pelo app, os locais vêm com o cliente na busca da Nova OS de lá
    const daqui = g.app ? buscar(`/api/tecnico/ordens?q=${encodeURIComponent(atual.current.nomes[clienteId] ?? "")}`).then((d) => d?.clientes?.find((x: { id: string }) => x.id === clienteId)?.locais)
      : buscar(`/api/unidades?clienteId=${encodeURIComponent(clienteId)}`);
    void daqui.then((d) => {
      if (!vivo || !Array.isArray(d)) return;
      setLocais(d);
      // Cliente com um local só: ele já vem escolhido, como na tela Nova OS
      if (d.length === 1 && !atual.current.unidadeId) editar({ unidadeId: d[0].id });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId]);
  // O contrato do atendimento: a regra única do cliente e do local, como na tela Nova OS
  useEffect(() => {
    setRegra(null);
    if (!clienteId || !temContratos) return;
    let vivo = true;
    void buscar(`/api/contratos/atendimento?${new URLSearchParams({ clienteId, ...(c.unidadeId && { unidadeId: c.unidadeId }) })}`).then((d) => {
      if (!vivo || !ehRegraContrato(d)) return;
      setRegra(d);
      const de = atual.current.contratoId;
      const para = d.modo === "sem-contrato" ? "" : d.modo === "escolher" && d.opcoes.some((o) => o.id === de) ? de : d.contratoId ?? "";
      if (para !== de) editar({ contratoId: para });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteId, c.unidadeId, temContratos]);

  const execucao: ValorExecucao = { tecnicoIds: c.tecnicos.map((t) => t.id), responsavelId: c.responsavelId, equipeId: c.equipeId, veiculoId: c.veiculoId, ...(c.equipeIds?.length && { equipeIds: c.equipeIds }) };
  const conhecidos = Object.fromEntries(c.tecnicos.map((t) => [t.id, { nome: t.nome }]));
  const nomeDe = (id: string) => opcoes.tecnicos.find((t) => t.id === id)?.nome ?? conhecidos[id]?.nome ?? "";
  const mudarExecucao = (v: ValorExecucao) => editar({ tecnicos: v.tecnicoIds.map((id) => ({ id, nome: nomeDe(id) })), responsavelId: v.responsavelId, equipeId: v.equipeId, equipeIds: v.equipeIds, veiculoId: v.veiculoId }, ["executor"]);
  const semCompetencia = opcoes.carregando ? [] : semCompetenciaNoTipo(execucao, opcoes.tecnicos, c.tipoOsId);
  const erroEquipe = erros.executor ?? (semCompetencia.length ? msgSemCompetencia(semCompetencia.map((t) => t.nome)) : undefined);
  // Trocou o tipo com a equipe escolhida: a equipe entra de novo, só com quem tem a competência
  function mudarTipo(id: string) {
    const refeita = c.equipeId && !(c.equipeIds && c.equipeIds.length > 1) ? aplicarExecutor({ tipo: "equipe", id: c.equipeId }, opcoes, id) : null;
    editar({ tipoOsId: id, ...(refeita && { tecnicos: refeita.tecnicoIds.map((x) => ({ id: x, nome: nomeDe(x) })), responsavelId: refeita.responsavelId }) }, ["tipo"]);
  }
  const trocarCliente = (id: string, nome?: string) => {
    if (id === c.clienteId) return;
    editar({ clienteId: id, unidadeId: "", contratoId: "", equipamentos: [], nomes: { ...c.nomes, ...(nome && { [id]: nome }) } }, ["cliente", "local", "equipamentos"]);
  };
  const dasFotos = horaDasFotos(g.fotos, { dia: chaveDiaBR, hora: horaBR });
  // "Ajuste se necessário", como em Editar atividade: a hora tirada das fotos é aproximada, e o serviço longo pede conferência
  const quando = momentos(c), longo = horariosForaDoPrevisto({ iniciadaEm: quando.inicio, concluidaEm: quando.fim }).conclusao;
  const daFoto = (k: "inicio" | "fim") => !!dasFotos && !lido.trechos[k] && c.dia === dasFotos.dia && c.inicio === dasFotos.inicio && c.fim === dasFotos.fim;
  const ajuste = <p className="mt-1 text-xs text-atencao-texto" data-ajuste-se-necessario>Ajuste se necessário</p>;
  const quantidade = Number(material.quantidade.replace(",", "."));
  const contado = conferindo ? g.checklist?.equipamentos.find((e) => e.equipamentoId === conferindo) : undefined;

  /** Embaixo do campo: as opções, o motivo do branco, "Não informado" ou o trecho da fala */
  const marca = (campo: CampoLido, vazio: boolean, escolher?: Escolhivel): ReactNode => {
    const o = lido.opcoes[campo], aviso = lido.avisos[campo], trecho = lido.trechos[campo];
    if (vazio && o?.length && escolher) return (
      <div className="mt-1.5 space-y-1.5" data-opcoes-do-campo={campo}>
        <p className="text-xs text-atencao-texto">Mais de um parecido. Escolha:</p>
        <div className="flex flex-wrap gap-2">
          {o.map((x) => <button key={x} type="button" disabled={travado || !online} onClick={() => aoEscolher(escolher, x)}
            className="min-h-11 rounded-lg border border-surface-border bg-white px-3 py-1.5 text-left text-sm text-ink hover:bg-surface-page disabled:opacity-60">{x}</button>)}
        </div>
      </div>
    );
    if (aviso) return <p className="mt-1 text-xs text-atencao-texto" data-aviso-do-campo={campo}>{aviso}</p>;
    if (vazio) return erros[campo] ? null : <p className="mt-1 text-xs font-medium text-atencao-texto" data-nao-informado={campo}>Não informado</p>;
    return trecho ? <p className="mt-1 break-words text-xs text-ink-muted" data-trecho-do-campo={campo}>“{trecho}”</p> : null;
  };

  return (
    <fieldset disabled={travado} className="min-w-0 space-y-6" data-cartao-ja-feito>
      {/* A equipe fica à direita na tela larga, como na OS; no celular, logo depois da conclusão */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-6">
          <FormSection title="Dados do cliente">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Cliente" required error={erros.cliente}>
                <div>
                  {g.app ? <ClienteNoApp nome={c.clienteId ? c.nomes[c.clienteId] ?? "Cliente" : ""} onEscolher={(id, nome) => trocarCliente(id, nome)} />
                    : <ClienteCombobox value={c.clienteId} onChange={(id, x) => trocarCliente(id, x && nomeExibido(x))} initialLabel={c.nomes[c.clienteId]} placeholder="Selecione o cliente" disabled={travado} />}
                  {marca("cliente", !c.clienteId, "cliente")}
                </div>
              </FormField>
              <FormField label="Localização do cliente" error={erros.local}>
                <div>
                  <BuscaSelect rotulo="Localização do cliente" value={c.unidadeId} onChange={(v) => editar({ unidadeId: v }, ["local"])} placeholder="Selecione" disabled={travado || !clienteId}
                    options={[...(c.unidadeId ? [{ value: "", label: "Sem local" }] : []), ...comOEscolhido(locais.map(UNIDADE.opcao), c.unidadeId, c.nomes)]} atributos={{ "data-campo-local": "" }} />
                  {marca("local", !c.unidadeId, "local")}
                </div>
              </FormField>
            </div>
          </FormSection>

          <FormSection title="Dados da OS">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Tipo de OS" required={!g.app} error={erros.tipo}>
                <div>
                  <BuscaSelect rotulo="Tipo de OS" value={c.tipoOsId} onChange={mudarTipo} placeholder="Selecione o tipo de OS" disabled={travado}
                    options={comOEscolhido(tipos.filter((t) => t.ativo !== false || t.id === c.tipoOsId).map((t) => ({ value: t.id, label: t.nome })), c.tipoOsId, c.nomes)} atributos={{ "data-campo-tipo-os": "" }} />
                  {marca("tipo", !c.tipoOsId, "tipo")}
                </div>
              </FormField>
              {temContratos && !!regra?.opcoes.length && (
                <FormField label="Contrato vinculado">
                  {regra.modo === "travado" ? (
                    <p className="flex items-center gap-2 rounded-lg border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink"><Lock className="h-3.5 w-3.5 text-ink-muted" aria-hidden />{regra.opcoes[0]?.numero}</p>
                  ) : (
                    <Select value={c.contratoId} onChange={(e) => editar({ contratoId: e.target.value })}>
                      <option value="">Sem contrato</option>
                      {regra.opcoes.map((x) => <option key={x.id} value={x.id}>{numeroENome(x)}{x.id === regra.contratoId ? " (sugerido)" : ""}</option>)}
                    </Select>
                  )}
                </FormField>
              )}
            </div>
          </FormSection>

          <FormSection title="Atividade">
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" data-inicio-e-conclusao>
                <FormField label="Data de início" formato="data" required error={erros.dia}>
                  <div><InputData aria-label="Data de início" value={c.dia} onChange={(dia) => editar({ dia }, ["dia"])} disabled={travado} />{marca("dia", !c.dia)}</div>
                </FormField>
                <FormField label="Hora de início" formato="hora" required error={erros.inicio}>
                  <div><InputHora aria-label="Hora de início" value={c.inicio} onChange={(inicio) => editar({ inicio }, ["inicio"])} disabled={travado} />{marca("inicio", !c.inicio)}{daFoto("inicio") && ajuste}</div>
                </FormField>
                <FormField label="Data de conclusão" formato="data" required error={erros.diaFim}>
                  <div><InputData aria-label="Data de conclusão" value={c.diaFim} onChange={(diaFim) => editar({ diaFim }, ["diaFim"])} disabled={travado} />{marca("diaFim", !c.diaFim)}{longo && !erros.diaFim && ajuste}</div>
                </FormField>
                <FormField label="Hora de conclusão" formato="hora" required error={erros.fim}>
                  <div><InputHora aria-label="Hora de conclusão" value={c.fim} onChange={(fim) => editar({ fim }, ["fim"])} disabled={travado} />{marca("fim", !c.fim)}{daFoto("fim") && ajuste}</div>
                </FormField>
              </div>
              {dasFotos && (!c.dia || !c.inicio || !c.fim) && (
                <Button type="button" variant="secondary" size="sm" onClick={() => editar(dasFotos, ["dia", "inicio", "fim"])} data-hora-das-fotos>
                  <Clock className="h-4 w-4" aria-hidden />Usar a hora das fotos: {dasFotos.dia.slice(8)}/{dasFotos.dia.slice(5, 7)}, {dasFotos.inicio} às {dasFotos.fim}
                </Button>
              )}
            </div>
            <FormField label="Descrição da conclusão" required error={erros.servico}>
              <div>
                <Textarea value={c.descricao} rows={3} aria-label="Descrição da conclusão" onChange={(e) => editar({ descricao: e.target.value.slice(0, DESCRICAO_OS_MAX) }, ["servico"])} data-servico-feito />
                <p className="mt-1 text-right text-xs text-ink-subtle" data-contador-conclusao>{textoContador(c.descricao, DESCRICAO_OS_MAX)}</p>
                {marca("servico", !c.descricao.trim())}
              </div>
            </FormField>
          </FormSection>
        </div>

        <div className="min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-2">
          <FormSection title="Atribuição de equipe">
            {g.app ? <p className="text-sm text-ink" data-quem-fez>Responsável: <span className="font-medium">{c.tecnicos[0]?.nome}</span></p> : <div className="space-y-2" data-equipe-ja-feita>
              {marca("executor", !c.tecnicos.length, "executor")}
              <SeletorExecucao opcoes={opcoes} tipoOsId={c.tipoOsId} valor={execucao} onChange={mudarExecucao} erro={!!erros.executor} conhecidos={conhecidos} cartoes />
              {!c.tecnicos.length && lido.eu && (
                <Button type="button" variant="secondary" size="sm" onClick={() => editar({ tecnicos: [lido.eu!], responsavelId: lido.eu!.id, equipeId: null, equipeIds: undefined }, ["executor"])} data-eu-fiz>
                  <UserCheck className="h-4 w-4" aria-hidden />Feito por {lido.eu.nome}
                </Button>
              )}
              {erroEquipe && <p className="text-xs font-medium text-atrasado-texto" role="alert" data-erro-equipe>{erroEquipe}</p>}
            </div>}
          </FormSection>
        </div>

        <div className="min-w-0 space-y-6">
          {temEquipamentos && (
            <FormSection title="Equipamentos atendidos">
              {c.equipamentos.length > 0 && (
                <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
                  {c.equipamentos.map((e) => {
                    const q = g.checklist?.equipamentos.find((x) => x.equipamentoId === e.id), conferida = g.conferidas?.[e.id], faltam = q ? itensQueFaltam(q, conferida) : 0;
                    return (
                      <li key={e.id} className="px-3 py-2" data-equipamento-escolhido={e.id}>
                        <div className="flex items-center gap-2">
                          <Wrench className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm text-ink">{e.nome}</span>
                            {e.detalhe && <span className="block break-words text-xs text-ink-muted">{e.detalhe}</span>}
                          </span>
                          <button type="button" onClick={() => editar({ equipamentos: c.equipamentos.filter((x) => x.id !== e.id) }, ["equipamentos"])} aria-label={`Tirar ${e.nome} da OS`}
                            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-ink-subtle hover:text-atrasado"><X className="h-4 w-4" aria-hidden /></button>
                        </div>
                        {q && (temParaConferir(q) || q.faltam.length > 0) && (
                          <button type="button" onClick={() => setConferindo(e.id)} data-conferir-checklist={e.id}
                            className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-lg border border-surface-border bg-surface-page px-3 py-2 text-left text-sm text-ink hover:bg-surface-alt">
                            <span className="min-w-0 flex-1">
                              {conferida ? <span className="flex items-center gap-1.5"><Check className="h-4 w-4 shrink-0 text-ok" aria-hidden />{conferida.texto}</span>
                                : <span className="block font-medium">Conferir checklist</span>}
                              {!conferida && resumoDoChecklist(q) && <span className="block text-xs text-ink-muted">{resumoDoChecklist(q)}</span>}
                              {faltam > 0 && <span className="block text-xs font-medium text-atencao-texto" data-itens-que-faltam={faltam}>{textoItensQueFaltam(faltam)}</span>}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <Button type="button" variant="secondary" disabled={travado || !clienteId} onClick={() => setGaveta(true)} data-vincular-equipamento>
                <Link2 className="h-4 w-4" aria-hidden />{c.equipamentos.length ? "Editar equipamentos" : "Vincular equipamento"}
              </Button>
              {marca("equipamentos", !c.equipamentos.length, "equipamentos")}
              {erros.checklist && <p className="text-xs text-atrasado-texto" role="alert" data-erro-checklist>{erros.checklist}</p>}
              {lendoChecklist && <p className="text-xs text-ink-muted" role="status">Lendo o checklist…</p>}
              {c.equipamentos.length > 0 && !g.checklist && !lendoChecklist && (
                <p className="text-xs text-atencao-texto" data-sem-checklist>{!c.tipoOsId ? "Escolha o tipo de OS para abrir o checklist." : online ? "O checklist não carregou. A OS pode ficar em andamento até ele ser preenchido." : "O checklist aparece quando o sinal voltar."}</p>
              )}
            </FormSection>
          )}

          <FormSection title={c.equipamentos.length ? "Outros materiais" : "Materiais"}>
            {c.materiais.length > 0 && (
              <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white" data-materiais-ja-feitos>
                {c.materiais.map((m, i) => (
                  <li key={i} className="flex items-center gap-2 pl-3">
                    <span className="min-w-0 flex-1 py-2 text-sm text-ink">{m.descricao} · {String(m.quantidade).replace(".", ",")} {m.unidade}{m.trecho && <span className="block text-xs text-ink-muted">“{m.trecho}”</span>}</span>
                    <button type="button" onClick={() => editar({ materiais: c.materiais.filter((_, k) => k !== i) })} aria-label={`Excluir ${m.descricao}`}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-ink-subtle hover:text-atrasado"><X className="h-4 w-4" aria-hidden /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-end gap-2 sm:max-w-xl">
              <FormField label="Material" className="min-w-0 flex-1"><Input value={material.descricao} maxLength={160} onChange={(e) => setMaterial((m) => ({ ...m, descricao: e.target.value }))} data-material-descricao /></FormField>
              <FormField label="Quantidade" className="w-24"><Input value={material.quantidade} inputMode="decimal" onChange={(e) => setMaterial((m) => ({ ...m, quantidade: e.target.value }))} /></FormField>
              <Button type="button" variant="secondary" disabled={material.descricao.trim().length < 2 || !(quantidade > 0)} aria-label="Adicionar material" title="Adicionar material" data-adicionar-material
                onClick={() => { editar({ materiais: [...c.materiais, { descricao: material.descricao.trim(), quantidade, unidade: "un" }] }); setMaterial({ descricao: "", quantidade: "1" }); }}><Plus className="h-4 w-4" aria-hidden /></Button>
            </div>
          </FormSection>

          <FormSection title={g.fotos.length ? `Fotos (${g.fotos.length})` : "Fotos"}>
            <FotosComLegenda fotos={g.fotos} equipamentos={c.equipamentos} erro={erros.fotos} mudar={mudar} aoCorrigir={() => aoCorrigir(["fotos"])} />
            <AdicionarFotos mudar={mudar} desligado={travado} />
          </FormSection>
        </div>
      </div>

      {clienteId && gaveta && (
        <GavetaEquipamentos aberto rota={g.app ? "/api/ordens/ja-feita/equipamentos" : undefined} onFechar={() => setGaveta(false)} clienteId={clienteId} unidadeId={c.unidadeId || null} unidades={locais.map(UNIDADE.opcao)}
          selecionados={c.equipamentos.map((e) => ({ id: e.id, nome: e.nome, marca: "", modelo: "" }))}
          onConfirmar={(l) => editar({ equipamentos: l.map((e) => c.equipamentos.find((x) => x.id === e.id) ?? { id: e.id, nome: rotuloEquipamento(e), detalhe: detalheEquipamento(e, locais.length > 1) }) }, ["equipamentos"])} />
      )}
      {contado && (
        <Modal aberto folha titulo="Conferir checklist" onFechar={() => setConferindo(null)}>
          <div className="px-4 pb-4" data-folha-checklist>
            <ConferirEquipamento key={contado.equipamentoId} s={contado} passo={0} total={1} inicial={g.conferidas?.[contado.equipamentoId]?.conferencia}
              onGravar={(x) => { guardarConferencia(contado, operacoesDaConferencia("", { equipamento: { id: contado.equipamentoId } as never, observacao: null }, x), textoGravados(x).replace(/^Gravado:/, "Conferido:"), x); }}
              onPular={() => (g.conferidas?.[contado.equipamentoId] ? setConferindo(null) : guardarConferencia(contado, [], "Conferido, sem respostas."))} />
          </div>
        </Modal>
      )}
    </fieldset>
  );

  function guardarConferencia(s: EquipamentoContado, operacoes: ReturnType<typeof operacoesDaConferencia>, texto: string, conferencia?: Conferencia) {
    aoCorrigir(["checklist"]);
    mudar((x) => ({ conferidas: { ...x.conferidas, [s.equipamentoId]: { operacoes, texto, ...(conferencia && { conferencia }) } } }));
    setConferindo(null);
  }
}

/** "2 respostas da fala, 1 pergunta" */
function resumoDoChecklist(e: EquipamentoContado): string {
  const n = e.itens.length + e.campos.length, p = e.perguntas.length, m = e.pecas.length;
  return [
    n && (n === 1 ? "1 resposta da fala" : `${n} respostas da fala`), p && (p === 1 ? "1 pergunta" : `${p} perguntas`), m && (m === 1 ? "1 material" : `${m} materiais`),
  ].filter(Boolean).join(", ");
}
