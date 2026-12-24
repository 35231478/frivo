"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Circle, Loader2, Minus } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { FormSection } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { erroDaResposta } from "@/components/config/permissao-config";
import { quando } from "@/lib/financeiro/boleto-pedido";
import type { EtapaNaTela, VereditoTeste } from "@/lib/financeiro/inter-teste";
import type { EstadoDaEmissao, TesteNaTela } from "@/lib/financeiro/inter-teste-server";
import { formatarDataHora } from "@/lib/utils";

const ROTA = "/api/integracoes/inter/emissao";
const DICA = "O teste mede como o banco responde. Aprovado, ele libera as proteções, ligadas uma por vez. Desligadas, a emissão é a de sempre.";
const CUSTO = "Emite até três boletos de R$ 2,50 no CNPJ da empresa e cancela todos no fim. O banco pode cobrar a tarifa de cada um.";
const COMO = "Fora das contas a receber. Leva uns 15 minutos com a janela aberta. Fechada, o teste espera e continua de onde parou.";
const ABERTA = "O teste só anda com esta janela aberta.";
const SOBRA = "Boletos em aberto no banco. Cancele de novo ou pelo Internet Banking do Inter.";
const SEM_REDE = "Sem conexão. Nova tentativa em instantes.";
const TOM: Record<VereditoTeste, TomStatus> = { PODE: "ok", NAO_PODE: "atrasado", SEM_CONCLUSAO: "atencao" };
const SITUACAO_BOLETO = { ABERTO: "Em aberto", CANCELADO: "Cancelado", PAGO: "Pago", SEM_VALOR: "Sem valor" } as const;
/** Entre um passo e outro, no mínimo; sem conexão, a espera é maior */
const PAUSA_MS = 2_000, PAUSA_ERRO_MS = 15_000;

/**
 * Integrações bancárias › Banco Inter › Proteção da emissão: o teste da emissão e as três chaves. Só o administrador vê,
 * e só com o ambiente Produção ligado (ou com algo em andamento ou ligado, para poder terminar e desligar).
 */
export function EmissaoInter({ versao, alterado }: { versao: string; alterado: boolean }) {
  const { role } = usePermissoes();
  const admin = role === "ADMIN" || role === "SUPER_ADMIN";
  const [estado, setEstado] = useState<EstadoDaEmissao | null>(null);
  const [erro, setErro] = useState("");
  const [janela, setJanela] = useState(false);
  const [mudando, setMudando] = useState<string | null>(null);

  const pedir = useCallback(async (corpo?: Record<string, unknown>): Promise<boolean> => {
    const r = await fetch(ROTA, corpo ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : undefined);
    if (r.ok) { setEstado(await r.json()); setErro(""); return true; }
    const j = await r.clone().json().catch(() => null);
    if (j?.estado) setEstado(j.estado);
    setErro(await erroDaResposta(r, "Não foi possível carregar a proteção da emissão."));
    return false;
  }, []);

  // Relê quando a integração muda (salvar, ligar, desligar)
  useEffect(() => { if (admin) void pedir().catch(() => setErro(SEM_REDE)); }, [admin, versao, pedir]);

  if (!admin || (!estado && !erro)) return null;
  if (estado && !estado.producao && !estado.teste?.emAndamento && !estado.chaves.some((c) => c.ligada)) return null;
  const teste = estado?.teste ?? null;

  async function mudar(id: string, nome: string, ligar: boolean) {
    if (!(await confirmar(ligar
      ? { titulo: `Ligar "${nome}"?`, mensagem: "Vale para os próximos boletos do Banco Inter.", confirmarTexto: "Ligar" }
      : { titulo: `Desligar "${nome}"?`, mensagem: "Os próximos boletos saem sem esta proteção.", perigo: true, confirmarTexto: "Desligar" }))) return;
    setMudando(id);
    try { if (await pedir({ acao: "CHAVE", chave: id, ligar })) toast(ligar ? "Proteção ligada." : "Proteção desligada."); }
    catch { setErro("Sem conexão. Tente de novo."); }
    setMudando(null);
  }

  return (
    <div data-emissao-inter>
      <FormSection title="Proteção da emissão" dica={DICA}>
        {erro && !janela && <p role="alert" className="text-sm bg-atrasado-claro text-atrasado-texto rounded-lg px-3 py-2" data-erro-emissao>{erro}</p>}
        {estado && (
          <>
            <div className="flex items-center justify-between gap-3" data-linha-teste>
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">Teste da emissão</p>
                <p className="text-sm text-ink-muted">{!teste ? "Não feito" : teste.emAndamento ? "Em andamento" : `Feito em ${formatarDataHora(teste.concluidoEm)}`}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {teste?.veredito && !teste.emAndamento && <StatusPill tom={TOM[teste.veredito]} tamanho="sm" data-veredito={teste.veredito}>{teste.titulo}</StatusPill>}
                <Button type="button" variant="secondary" disabled={alterado} onClick={() => setJanela(true)} data-abrir-teste>
                  {!teste ? "Testar a emissão" : teste.emAndamento ? "Continuar o teste" : "Ver o teste"}
                </Button>
              </div>
            </div>
            <div className="divide-y divide-surface-linha" data-chaves-emissao>
              {estado.chaves.map((c) => (
                <div key={c.id} data-chave={c.id} data-ligada={c.ligada ? "sim" : "nao"}>
                  <ToggleSwitch checked={c.ligada} label={c.nome} dica={c.dica} description={c.impedimento ?? undefined}
                    disabled={alterado || !!c.impedimento || !!mudando} onChange={(v) => void mudar(c.id, c.nome, v)} />
                </div>
              ))}
            </div>
          </>
        )}
      </FormSection>
      {janela && estado && typeof document !== "undefined" && createPortal(
        <JanelaTeste estado={estado} erro={erro} pedir={pedir} aoErro={setErro} onFechar={() => { setJanela(false); setErro(""); }} />, document.body,
      )}
    </div>
  );
}

function JanelaTeste({ estado, erro, pedir, aoErro, onFechar }: {
  estado: EstadoDaEmissao; erro: string; pedir: (corpo?: Record<string, unknown>) => Promise<boolean>; aoErro: (e: string) => void; onFechar: () => void;
}) {
  const teste = estado.teste;
  const andando = !!teste?.emAndamento;
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [volta, setVolta] = useState(0);
  const falhou = useRef(false);
  const proximaEm = teste?.proximaEm ?? null, parado = !!estado.impedimento;

  // O teste anda daqui, um passo por vez, na hora do passo. Fechar a janela desmonta isto e para tudo
  useEffect(() => {
    if (!andando || parado || !proximaEm || ocupado) return;
    let vale = true;
    const espera = Math.max(falhou.current ? PAUSA_ERRO_MS : PAUSA_MS, new Date(proximaEm).getTime() - Date.now());
    const t = setTimeout(async () => {
      try { falhou.current = !(await pedir({ acao: "SEGUIR" })); } catch { falhou.current = true; if (vale) aoErro(SEM_REDE); }
      if (vale) setVolta((v) => v + 1);
    }, espera);
    return () => { vale = false; clearTimeout(t); };
  }, [andando, parado, proximaEm, ocupado, volta, pedir, aoErro]);

  async function agir(acao: string, corpo: Record<string, unknown>) {
    setOcupado(acao);
    try { await pedir(corpo); } catch { aoErro("Sem conexão. Tente de novo."); }
    setOcupado(null);
  }
  async function iniciar() {
    if (await confirmar({ titulo: "Emitir boletos de verdade no Banco Inter?", mensagem: CUSTO, confirmarTexto: "Emitir boletos de teste" })) await agir("INICIAR", { acao: "INICIAR", confirmo: true });
  }
  async function encerrar() {
    if (await confirmar({ titulo: "Encerrar o teste?", mensagem: "Os boletos já emitidos são cancelados. O teste fica sem conclusão.", perigo: true, confirmarTexto: "Encerrar o teste" })) await agir("ENCERRAR", { acao: "ENCERRAR" });
  }
  const sobra = !andando && !!teste?.boletos.some((b) => b.situacao === "ABERTO");

  return (
    <Modal aberto onFechar={onFechar} titulo="Testar a emissão" tamanho="pequena">
      <div className="space-y-4" data-janela-teste data-andando={andando ? "sim" : "nao"}>
        {estado.impedimento && <p role="alert" className="text-sm bg-atencao-claro text-atencao-texto rounded-lg px-3 py-2" data-impedimento>{estado.impedimento}</p>}
        {erro && erro !== estado.impedimento && <p role="alert" className="text-sm bg-atrasado-claro text-atrasado-texto rounded-lg px-3 py-2" data-erro-teste>{erro}</p>}

        {teste?.veredito && !andando && <Resultado teste={teste} />}
        {teste && <Etapas etapas={teste.etapas} ocupada={andando && !parado} />}
        {andando && !parado && (
          <p className="text-sm text-ink-muted" role="status" data-proximo-passo>
            {ABERTA} {proximaEm && new Date(proximaEm).getTime() - Date.now() > PAUSA_MS && `Próximo passo ${quando(new Date(proximaEm), new Date())}.`}
          </p>
        )}
        {!!teste?.boletos.length && <Boletos teste={teste} />}
        {sobra && <p className="text-sm text-atencao-texto" data-sobra>{SOBRA}</p>}
        {!andando && (
          <div className="text-sm text-ink-muted space-y-2" data-custo>
            <p>{CUSTO}</p>
            <p>{COMO}</p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2" data-rodape-janela="">
          <Button type="button" variant="secondary" onClick={onFechar} data-cancelar-janela>Fechar</Button>
          {andando && <Button type="button" variant="outline" className="text-atrasado" loading={ocupado === "ENCERRAR"} disabled={!!ocupado} onClick={() => void encerrar()} data-encerrar-teste>Encerrar o teste</Button>}
          {sobra && <Button type="button" variant="outline" loading={ocupado === "CANCELAR"} disabled={!!ocupado || parado} onClick={() => void agir("CANCELAR", { acao: "CANCELAR" })} data-cancelar-sobras>Cancelar de novo</Button>}
          {!andando && <Button type="button" loading={ocupado === "INICIAR"} disabled={!!ocupado || parado} onClick={() => void iniciar()} data-iniciar-teste>{teste ? "Testar de novo" : "Começar o teste"}</Button>}
        </div>
      </div>
    </Modal>
  );
}

function Resultado({ teste }: { teste: TesteNaTela }) {
  return (
    <div className="rounded-lg border border-surface-border p-3 space-y-2" data-resultado={teste.veredito ?? undefined}>
      <StatusPill tom={TOM[teste.veredito!]}>{teste.titulo}</StatusPill>
      <ul className="space-y-1 text-sm text-ink">{teste.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
    </div>
  );
}

function Etapas({ etapas, ocupada }: { etapas: EtapaNaTela[]; ocupada: boolean }) {
  return (
    <ol className="space-y-3" aria-label="Etapas do teste" data-etapas-teste>
      {etapas.map((e) => (
        <li key={e.id} className="flex items-start gap-2.5" data-etapa={e.id} data-estado={e.estado}>
          {e.estado === "feita" ? <Check className="w-4 h-4 mt-0.5 shrink-0 text-success-600" aria-hidden />
            : e.estado === "atual" && ocupada ? <Loader2 className="w-4 h-4 mt-0.5 shrink-0 text-acento animate-spin" aria-hidden />
              : e.estado === "pulada" ? <Minus className="w-4 h-4 mt-0.5 shrink-0 text-ink-subtle" aria-hidden /> : <Circle className="w-4 h-4 mt-0.5 shrink-0 text-ink-subtle" aria-hidden />}
          <div className="min-w-0">
            <p className={`text-sm ${e.estado === "futura" || e.estado === "pulada" ? "text-ink-muted" : "font-medium text-ink"}`}>{e.rotulo}</p>
            {e.texto && <p className="text-sm text-ink-muted break-words">{e.texto}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Boletos({ teste }: { teste: TesteNaTela }) {
  return (
    <ul className="rounded-lg border border-surface-border divide-y divide-surface-linha" data-boletos-teste>
      {teste.boletos.map((b) => (
        <li key={b.codigo} className="px-3 py-2 text-sm" data-boleto={b.codigo}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-ink">Boleto {b.seuNumero}</span>
            <StatusPill tom={b.situacao === "ABERTO" ? "atencao" : "previsto"} tamanho="sm">{SITUACAO_BOLETO[b.situacao]}</StatusPill>
          </div>
          <p className="text-xs text-ink-muted break-all">{b.codigo}</p>
          {b.erro && <p className="text-xs text-atrasado-texto">{b.erro}</p>}
        </li>
      ))}
    </ul>
  );
}
