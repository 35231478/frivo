"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, ClipboardPlus, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { InputDataHora, MSG_HORA_INVALIDA } from "@/components/ui/input-data-hora";
import { Dica } from "@/components/ui/dica";
import { useHoraPadraoAgenda } from "@/hooks/use-hora-padrao-agenda";
import { toast } from "@/components/ui/avisos";
import { SeletorExecucao, VALOR_EXECUCAO_VAZIO, corpoExecucao, msgSemExecutor, temExecutor, useOpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { msgSemCompetencia, semCompetenciaNoTipo } from "@/components/os/seletor-tecnicos";
import { SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { TIPO_OS } from "@/components/cadastro-rapido/definicoes";
import { Sugestao, useSugestoesAbertura } from "@/components/os/sugestao-abertura";
import { rotuloDaOs } from "@/lib/os/rotulo";

export interface OsDoOrcamento { id: string; numero: string; gerada: boolean }

/**
 * Orçamento aprovado → OS (faturamento avulso, caminho inverso). Mostra a OS do orçamento quando
 * ela já existe (gerada ou vinculada) — nunca oferece gerar outra. Sem OS e com permissão de criar
 * OS, "Gerar OS" pede o tipo de OS (QA-11, opcional, como na Nova OS), quem executa (e a data, opcional) e leva à
 * OS criada.
 */
export function GerarOs({ orcamentoId, codigo, clienteId, itens, os, osCancelada, podeCriar, podeVer }: {
  orcamentoId: string;
  codigo: string;
  /** QA-11: a sugestão do tipo de OS vem do histórico do cliente, como na Nova OS */
  clienteId?: string;
  /** Quantos serviços/produtos vão para a OS */
  itens: number;
  os: OsDoOrcamento | null;
  /** A OS que o orçamento gerou e foi cancelada: "Gerar OS" cria outra no lugar */
  osCancelada?: { id: string; numero: string } | null;
  podeCriar: boolean;
  podeVer: boolean;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [execucao, setExecucao] = useState<ValorExecucao>(VALOR_EXECUCAO_VAZIO);
  const [agendarPara, setAgendarPara] = useState("");
  // Agenda (anotação do Edione, 07/12): agendar exige horário; o dia escolhido já traz a hora padrão da empresa
  const horaPadrao = useHoraPadraoAgenda(aberto);
  const [horaRuim, setHoraRuim] = useState<string | null>(null);
  const [faltaExecutor, setFaltaExecutor] = useState(false);
  const [erro, setErro] = useState("");
  const [gerando, setGerando] = useState(false);
  const opcoes = useOpcoesExecucao(aberto);
  // QA-11: o tipo de OS decide checklist, fotos e materiais no app; o mesmo campo e a mesma sugestão da Nova OS
  const [tiposOs, setTiposOs] = useState<{ id: string; nome: string; ativo?: boolean }[]>([]);
  const [tipoOsId, setTipoOsId] = useState("");
  const sugestoes = useSugestoesAbertura(aberto ? clienteId ?? "" : "");
  useEffect(() => {
    if (!aberto) return;
    fetch("/api/tipos-os").then((r) => (r.ok ? r.json() : [])).then((d) => setTiposOs(Array.isArray(d) ? d : [])).catch(() => {});
  }, [aberto]);

  if (os) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-os-do-orcamento={os.id}>
        <ClipboardList className="w-4 h-4 text-acento shrink-0" aria-hidden />
        <p className="text-sm text-ink">
          {os.gerada ? "OS gerada a partir deste orçamento:" : "Orçamento vinculado à"} <strong className="font-mono">{os.gerada ? os.numero : rotuloDaOs(os.numero)}</strong>
        </p>
        {podeVer && (
          <Link href={`/ordens/${os.id}`} className="btn-secondary inline-flex items-center gap-1.5 text-sm sm:ml-auto" data-abrir-os>
            Abrir OS <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </Link>
        )}
      </div>
    );
  }
  const situacao = osCancelada ? (
    <>A OS&nbsp;{podeVer
      ? <Link href={`/ordens/${osCancelada.id}`} className="font-mono font-semibold text-primary-600 hover:underline" data-os-cancelada>{osCancelada.numero}</Link>
      : <strong className="font-mono" data-os-cancelada>{osCancelada.numero}</strong>}&nbsp;foi cancelada.</>
  ) : "Orçamento aprovado, ainda sem OS.";
  if (!podeCriar) return (
    <div className="text-sm" data-os-sem-permissao>
      <p className="text-ink flex items-center">{situacao}</p>
      <p className="mt-1 text-ink-muted">Gerar a OS pede a permissão Ordens de serviço › Criar.</p>
    </div>
  );

  async function gerar() {
    if (!temExecutor(execucao)) { setFaltaExecutor(true); setErro(msgSemExecutor(execucao)); return; }
    // Como na Nova OS (QA-36): quem não tem a competência no tipo escolhido trava aqui, antes do servidor
    const bloqueiam = semCompetenciaNoTipo(execucao, opcoes.tecnicos, tipoOsId);
    if (bloqueiam.length) { setFaltaExecutor(true); setErro(msgSemCompetencia(bloqueiam.map((t) => t.nome))); return; }
    if (horaRuim) { setErro(horaRuim); return; }
    setErro(""); setGerando(true);
    try {
      const r = await fetch(`/api/orcamentos/${orcamentoId}/gerar-os`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ execucao: { tipoOsId: tipoOsId || null, dataAgendada: agendarPara || null, ...corpoExecucao(execucao) } }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.os) { setErro(d.erro ?? "Não foi possível gerar a OS. Tente de novo."); return; }
      toast(d.jaExistia ? `Este orçamento já tem a ${rotuloDaOs(d.os.numero)}.` : `${rotuloDaOs(d.os.numero)} gerada${d.os.obra ? `, ligada à obra ${d.os.obra}` : ""}.`, d.jaExistia ? "info" : "sucesso");
      setAberto(false);
      router.push(`/ordens/${d.os.id}`); router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setGerando(false); }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-sm text-ink flex items-center gap-1">
          {situacao}
          <Dica rotulo="Gerar OS" lado="direita"
            texto="Cria a ordem de serviço com o cliente, o endereço e os itens deste orçamento, vinculada a ele. Cada orçamento tem uma única OS aberta." />
        </p>
        <Button type="button" onClick={() => setAberto(true)} className="w-full sm:w-auto sm:ml-auto" data-gerar-os>
          <ClipboardPlus className="w-4 h-4" aria-hidden /> Gerar OS
        </Button>
      </div>
      <Modal aberto={aberto} onFechar={() => { if (!gerando) setAberto(false); }} titulo={`Gerar OS do orçamento ${codigo}`}>
        <div className="space-y-4" data-modal-gerar-os>
          <p className="text-sm text-ink-muted flex items-center gap-1">
            {itens === 1 ? "1 item será copiado para a OS." : `${itens} itens serão copiados para a OS.`}
            <Dica rotulo="Itens copiados" lado="direita"
              texto="Os itens entram na OS como não executados, com os preços do orçamento. Descontos e ISS continuam registrados no orçamento." />
          </p>
          <FormField label="Tipo de OS" dica="Opcional. Decide o checklist, as fotos e os materiais no app, e filtra quem executa pela competência no tipo de serviço.">
            <div data-tipo-os-gerar>
              <SelectCadastroRapido
                value={tipoOsId} onChange={setTipoOsId}
                opcoes={tiposOs.filter((t) => t.ativo !== false).map((t) => ({ value: t.id, label: t.nome }))}
                entidade={TIPO_OS.entidade} placeholder="Sem tipo definido"
                campos={TIPO_OS.campos} campoBusca="nome" permissao={TIPO_OS.permissao} linkCadastroCompleto={TIPO_OS.link}
                criar={async (v) => {
                  const t = await TIPO_OS.criar(v);
                  setTiposOs((l) => [...l, { id: t.id, nome: t.nome, ativo: true }]);
                  return { value: t.id, label: t.nome };
                }}
              />
            </div>
            {sugestoes.tipoOs && (
              <Sugestao oQue="tipo" atributo="tipo" nome={sugestoes.tipoOs.nome} vezes={sugestoes.tipoOs.vezes}
                escondida={!!tipoOsId} onUsar={() => setTipoOsId(sugestoes.tipoOs!.id)} />
            )}
          </FormField>
          <FormField label="Quem executa" required>
            <SeletorExecucao opcoes={opcoes} tipoOsId={tipoOsId} valor={execucao}
              onChange={(v) => { setExecucao(v); if (temExecutor(v)) { setFaltaExecutor(false); setErro(""); } }} erro={faltaExecutor} />
          </FormField>
          <FormField label="Agendar para" dica="Opcional: data e hora da primeira atividade, na agenda. A hora vem com o padrão da empresa.">
            <InputDataHora aria-label="Agendar para" value={agendarPara} horaPadrao={horaPadrao} onChange={setAgendarPara}
              onProblema={(p) => { setHoraRuim(p); if (!p) setErro((e) => (e === MSG_HORA_INVALIDA ? "" : e)); }} />
          </FormField>
          {erro && <p role="alert" className="text-sm text-atrasado-texto" data-erro-gerar-os>{erro}</p>}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)} disabled={gerando}>Cancelar</Button>
            <Button type="button" onClick={gerar} loading={gerando} data-confirmar-gerar-os>Gerar OS</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
