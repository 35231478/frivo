"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, CalendarDays, Loader2, LockOpen } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Dica } from "@/components/ui/dica";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { MESES_PT } from "@/lib/utils";
import { competenciaAnterior, rotuloCompetencia } from "@/lib/folha/calculo";
import { motivoNaoFecharMes } from "@/lib/folha/fechamento";
import { avisoDoLancado, lerLancado, ReabrirFolha } from "@/components/folha/reabrir-folha";
import { usePermissoes } from "@/components/providers/permissoes-provider";

/** A pergunta antes de fechar: o mês já fechado é refeito (a foto anterior é substituída) */
const pergunta = (rotulo: string, jaFechado: boolean) => jaFechado
  ? `${rotulo} já foi fechado. Refazer a foto com os dados de agora? A anterior é substituída.`
  : `Fechar ${rotulo}? Grava a foto do custo (o histórico não muda) e trava os lançamentos do mês.`;

/**
 * Pergunta, grava a foto do mês no servidor e avisa por toast. Devolve o erro do servidor (fica na tela) e se fechou
 * (desistir na pergunta: nada acontece). `perguntar: false` quando a tela já é a confirmação (o modal "Fechar outro
 * mês" mostra o mês e o aviso de refazer; perguntar de novo era confirmar duas vezes).
 */
async function fecharNoServidor(competencia: string, rotulo: string, jaFechado: boolean, perguntar = true): Promise<{ erro: string | null; feito: boolean }> {
  // Refazer com a folha já lançada: a pergunta diz quantas contas existem e que elas não mudam
  if (perguntar && !(await confirmar({ titulo: "Fechar o mês", mensagem: pergunta(rotulo, jaFechado) + (jaFechado ? avisoDoLancado(await lerLancado(competencia)) : ""), confirmarTexto: "Fechar o mês" }))) return { erro: null, feito: false };
  try {
    const r = await fetch("/api/folha/fechar-mes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencia }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { erro: d.erro ?? "Não foi possível fechar o mês. Tente de novo.", feito: false };
    const n = Number(d.colaboradores ?? 0);
    const comDados = Number(d.comDados ?? n);
    const quantos = n === 1 ? "1 colaborador" : `${n} colaboradores`;
    // quem está sem salário entra na foto com custo zero: os dois números juntos para não parecer erro
    const detalhe = comDados === n ? "" : ` (${comDados} com dados)`;
    toast(`${rotulo} fechado: ${quantos}${detalhe} na foto do mês.`);
    return { erro: null, feito: true };
  } catch {
    return { erro: "Sem conexão. Tente de novo.", feito: false };
  }
}

/** FIN-104: sem nenhum colaborador com salário, fechar congelaria o mês em zero */
export const MOTIVO_SEM_DADOS = "Nenhum colaborador tem salário ou dados de folha. Preencha antes de fechar: a foto do mês sairia zerada.";

/**
 * Grava (ou refaz) a foto do custo de pessoal do mês: o histórico não muda com reajustes futuros.
 * O botão principal fecha o mês atual; "Fechar outro mês" (D13, auditoria 05/12; FIN-103: no menu ⋮, para não parecer
 * trocar o mês da tela) fecha qualquer mês passado. Mês futuro não. Sem dados (FIN-104), os dois ficam desligados.
 */
export function FecharMes({ competencia, rotulo, jaFechado, semDados = false }: { competencia: string; rotulo: string; jaFechado: boolean; semDados?: boolean }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null); // só erro: o sucesso é toast
  const [outro, setOutro] = useState(false);
  const [reabrindo, setReabrindo] = useState(false);
  const { pode } = usePermissoes();

  async function fechar() {
    setEnviando(true); setMsg(null);
    try {
      // Sucesso é toast (padrão da casa); o erro fica na tela, ao lado do botão
      const r = await fecharNoServidor(competencia, rotulo, jaFechado);
      if (r.erro) { setMsg({ ok: false, texto: r.erro }); return; }
      if (r.feito) router.refresh();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-atrasado" role="alert" data-erro-fechar>{msg.texto}</span>}
      <button type="button" onClick={fechar} disabled={enviando || semDados} data-acao="fechar-mes"
        className="btn-primary inline-flex items-center gap-1.5 text-sm disabled:opacity-60 disabled:cursor-not-allowed">
        {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
        {jaFechado ? "Refazer fechamento" : "Fechar mês"}
      </button>
      {semDados && <Dica rotulo="Fechar mês" texto={MOTIVO_SEM_DADOS} lado="esquerda" />}
      <MenuAcoes rotulo="Mais opções do fechamento" dadosGatilho={{ "data-menu-fechamento": "" }}>
        {(fecharMenu) => (
          <>
          {jaFechado && <ItemMenu id="reabrir-mes" icone={LockOpen} onClick={() => { fecharMenu(); setReabrindo(true); }}>Reabrir mês</ItemMenu>}
          <ItemMenu id="fechar-outro-mes" icone={CalendarDays} desabilitado={semDados} motivo={semDados ? MOTIVO_SEM_DADOS : null}
            onClick={() => { fecharMenu(); setOutro(true); }}>
            Fechar outro mês
          </ItemMenu>
          </>
        )}
      </MenuAcoes>
      {reabrindo && <ReabrirFolha competencia={competencia} rotulo={rotulo} podeCancelar={pode("financeiro", "fluxoCaixa")} aoFechar={() => setReabrindo(false)} aoFeito={() => { setReabrindo(false); router.refresh(); }} />}
      {outro && <FecharOutroMes atual={competencia} aoFechar={() => setOutro(false)} aoFeito={() => { setOutro(false); router.refresh(); }} />}
    </div>
  );
}

const ERRO_MESES = "Não foi possível conferir os meses já fechados. Tente de novo.";

/** Escolher o mês a fechar: o atual ou qualquer mês passado. Mês futuro fica recusado aqui e na rota. */
function FecharOutroMes({ atual, aoFechar, aoFeito }: { atual: string; aoFechar: () => void; aoFeito: () => void }) {
  const inicial = competenciaAnterior(atual);
  const [mes, setMes] = useState(Number(inicial.slice(5, 7)));
  const [ano, setAno] = useState(inicial.slice(0, 4));
  const [fechados, setFechados] = useState<string[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [semLista, setSemLista] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  // Os meses já fechados (para avisar o refazer), carregados ao abrir
  useEffect(() => {
    let vivo = true;
    // Sem a lista, fechar poderia trocar uma foto antiga sem avisar: o botão espera a resposta
    const falhou = () => { if (vivo) setSemLista(true); };
    fetch("/api/folha/meses-fechados")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!Array.isArray(d?.fechados)) { falhou(); return; } if (vivo) setFechados(d.fechados); })
      .catch(falhou);
    return () => { vivo = false; };
  }, [tentativa]);

  const competencia = `${ano.trim()}-${String(mes).padStart(2, "0")}`;
  const motivo = motivoNaoFecharMes(competencia, atual);
  const jaFechado = !motivo && !!fechados?.includes(competencia);
  const rotulo = motivo ? "" : rotuloCompetencia(competencia, true);
  // O mês que já virou conta no financeiro: refazer a foto não muda as contas
  useEffect(() => {
    let vivo = true;
    setAviso("");
    if (jaFechado) lerLancado(competencia).then((l) => { if (vivo) setAviso(avisoDoLancado(l)); });
    return () => { vivo = false; };
  }, [competencia, jaFechado]);

  async function fechar() {
    if (motivo) return;
    setEnviando(true); setErro(null);
    try {
      const r = await fecharNoServidor(competencia, rotulo, jaFechado, false);
      if (r.erro) { setErro(r.erro); return; }
      if (r.feito) aoFeito();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal aberto onFechar={aoFechar} titulo="Fechar outro mês" tamanho="sm">
      <div className="space-y-4" data-modal-outro-mes>
        <p className="text-sm text-ink">Vale o mês atual ou qualquer mês passado. A foto usa os dados de agora.</p>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Mês" name="mes">
            <Select value={mes} onChange={(e) => { setMes(Number(e.target.value)); setErro(null); }} data-campo-mes>
              {MESES_PT.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </Select>
          </FormField>
          <FormField label="Ano" name="ano">
            <Input type="number" inputMode="numeric" value={ano} onChange={(e) => { setAno(e.target.value); setErro(null); }} data-campo-ano />
          </FormField>
        </div>
        {motivo ? (
          <p className="text-sm text-atrasado" role="alert" data-motivo-outro-mes>{motivo}</p>
        ) : jaFechado ? (
          <p className="text-sm text-atencao-texto" data-ja-fechado>Este mês já foi fechado. Fechar de novo substitui a foto anterior.{aviso}</p>
        ) : (
          <p className="text-sm text-ink-muted">Grava a foto do custo e trava os lançamentos do mês.</p>
        )}
        {(erro || semLista) && (
          <p className="text-sm text-atrasado" role="alert" data-erro-outro-mes>
            {erro ?? ERRO_MESES}
            {semLista && <button type="button" className="ml-1 font-medium underline" onClick={() => { setSemLista(false); setTentativa((t) => t + 1); }} data-tentar-meses>Tentar de novo</button>}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
          <Button type="button" variant="secondary" onClick={aoFechar}>Cancelar</Button>
          <Button type="button" loading={enviando} disabled={!!motivo || fechados === null} onClick={fechar} data-confirmar-outro-mes>
            {jaFechado ? "Refazer fechamento" : "Fechar mês"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
