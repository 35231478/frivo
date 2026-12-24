"use client";

/**
 * Checklist de veículo OBRIGATÓRIO no app — o "porteiro". Nos dias de checklist, a única tela do colaborador com
 * veículo padrão é o checklist do veículo (tela cheia, sem a navegação); feito — ou "Hoje não vou usar o veículo" —,
 * o resto do app libera até o próximo dia de checklist.
 *
 * Offline: o formulário funciona sem sinal (o modelo e o veículo vêm na cópia da página guardada no aparelho). O
 * registro é guardado no aparelho e LIBERA na hora; o envio sobe sozinho quando o sinal volta (lib/checklist-diario/
 * aparelho). Nunca prende: qualquer erro do porteiro libera.
 */
import { agoraAcertado, agoraMs } from "@/lib/tecnico/relogio";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Dica } from "@/components/ui/dica";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO } from "@/components/tecnico/grade";
import { toast } from "@/components/ui/avisos";
import { ItensChecklist } from "@/components/veiculos/itens-checklist";
import { CampoHodometro, faltaHodometro, HODOMETRO_VAZIO, type ValorHodometro } from "@/components/veiculos/campo-hodometro";
import { lerKm } from "@/lib/veiculos/hodometro";
import { useTecnico } from "@/components/tecnico/contexto";
import { reduzirImagem } from "@/lib/imagem-cliente";
import { novoId } from "@/lib/tecnico/offline/motor";
import { itemGeraAlerta, itemObrigatorioFaltando, primeiroObrigatorioFaltando, type RespostaDoItem } from "@/lib/veiculos/checklist";
import { hojeBR, MAX_MOTIVO, NOMES_DIAS, diaDaSemana, porteiroAberto, type ResumoPorteiro, type SituacaoDiario } from "@/lib/checklist-diario/regras";
import { fimDoPeriodo, frequenciaValida, textoPrazoChecklist } from "@/lib/veiculos/frequencia-checklist";
import { FilaDiario, armazemDoBanco, armazemNaMemoria, feitoParaCorrigir, registrosDoVeiculo, situacaoLocal, type FeitoLocal, type Guardado } from "@/lib/checklist-diario/aparelho";
import type { EnvioDiario } from "@/lib/checklist-diario/envio";
import { BotaoDitar } from "@/components/tecnico/captura";
import { PassoFotosVeiculo, registrarFotosVeiculo, type FotosPorAngulo } from "@/components/tecnico/fotos-veiculo-app";

export interface EstadoPorteiro {
  /** O porteiro aparece agora (o resto do app fica atrás dele) */
  aberto: boolean;
  /** Ainda lendo o que o aparelho guardou (não trava nem libera às cegas por um instante) */
  carregando: boolean;
  hoje: string;
  /** Situação de hoje (servidor ou aparelho): "não vou usar" mostra o atalho para fazer o checklist */
  situacaoHoje: SituacaoDiario | null;
  /** Último envio recusado pelo servidor (Perfil) */
  erro: string | null;
  /** A8 — quantos envios do checklist ainda estão no aparelho (o indicador do topo e o "Sair" contam) */
  pendentes: number;
  /** A8 — "Entendi" no aviso da recusa (Sincronização) */
  dispensarErro: () => void;
  registrar: (envio: EnvioDiario) => Promise<void>;
  /** "Fazer checklist do veículo" depois do "não vou usar": reabre o formulário */
  reabrir: () => void;
  fechar: () => void;
  /** D13 — o checklist de hoje que dá para corrigir (até o fim do dia); null = nenhum */
  feitoHoje: FeitoLocal | null;
  /** D13 — o formulário está aberto para corrigir o de hoje */
  corrigindo: boolean;
  corrigir: () => void;
}

/** Liga o porteiro ao aparelho: lê o que foi guardado, decide se abre, envia a fila quando há sinal. */
export function usePorteiro(resumo: ResumoPorteiro | null | undefined, opcoes: { fila?: FilaDiario; agora?: () => number } = {}): EstadoPorteiro {
  const { motor, semBanco } = useTecnico();
  const agora = opcoes.agora ?? agoraMs;
  const fila = useMemo(() => opcoes.fila ?? (motor ? new FilaDiario(armazemDoBanco(motor.banco)) : semBanco ? new FilaDiario(armazemNaMemoria()) : null),
    [opcoes.fila, motor, semBanco]);
  const [guardado, setGuardado] = useState<Guardado | null>(null);
  const [hoje, setHoje] = useState(() => hojeBR(agora()));
  const [reaberto, setReaberto] = useState(false);
  const [corrigindo, setCorrigindo] = useState(false);

  // A virada do dia com o app aberto: o porteiro do próximo dia aparece sem recarregar
  useEffect(() => {
    const t = setInterval(() => setHoje(hojeBR(agora())), 60_000);
    return () => clearInterval(t);
  }, [agora]);

  useEffect(() => {
    if (!fila || !resumo) return;
    let vivo = true;
    fila.ler().then((g) => { if (vivo) setGuardado(g); }).catch(() => { if (vivo) setGuardado({ pendentes: [], registros: [], erro: null }); });
    const subir = () => { void fila.enviar().then(() => fila.ler()).then((g) => { if (vivo) setGuardado(g); }).catch(() => {}); };
    subir();
    window.addEventListener("online", subir);
    const t = setInterval(subir, 60_000);
    return () => { vivo = false; window.removeEventListener("online", subir); clearInterval(t); };
  }, [fila, resumo]);

  const registrar = useCallback(async (envio: EnvioDiario) => {
    if (!fila) return;
    try {
      setGuardado(await fila.registrar(envio));
      // Depois do envio (subiu, ficou para depois ou foi recusado), a tela mostra o que ficou guardado
      void fila.enviar().then(() => fila.ler()).then(setGuardado).catch(() => {});
    } catch { /* nunca prende: segue liberado */ setGuardado((g) => ({ ...(g ?? { pendentes: [], erro: null }), registros: [...(g?.registros ?? []), { dia: envio.dia, situacao: envio.situacao, veiculos: [envio.veiculoId] }] })); }
    setReaberto(false); setCorrigindo(false);
  }, [fila]);
  const dispensarErro = useCallback(() => {
    if (!fila) return;
    void fila.dispensarErro().then(setGuardado).catch(() => setGuardado((g) => (g ? { ...g, erro: null } : g)));
  }, [fila]);

  const veiculoId = resumo?.veiculo.id;
  const registros = useMemo(() => (veiculoId ? registrosDoVeiculo(guardado?.registros ?? [], veiculoId) : []), [guardado, veiculoId]);
  const local = guardado ? situacaoLocal({ ...guardado, registros }, hoje) : null;
  const servidor = resumo?.registro?.dia === hoje ? resumo.registro.situacao : null;
  const situacaoHoje: SituacaoDiario | null = local === "FEITO" || servidor === "FEITO" ? "FEITO" : local ?? servidor;
  // Enquanto o banco do aparelho abre (ou a fila é lida), nem trava nem libera às cegas; sem banco, segue sem esperar
  const carregando = !!resumo && !guardado && (fila ? true : !semBanco);
  const abertoPelaRegra = !!resumo && porteiroAberto(resumo, hoje, registros);
  const servidorFeito = resumo?.feitoHoje && resumo.diaServidor === hoje ? { dia: hoje, ...resumo.feitoHoje } : null;
  const feitoHoje = situacaoHoje === "FEITO" ? feitoParaCorrigir(guardado, servidorFeito, hoje, veiculoId) : null;
  return {
    aberto: !carregando && (abertoPelaRegra || (reaberto && situacaoHoje === "NAO_VAI_USAR") || (corrigindo && !!feitoHoje)),
    carregando, hoje, situacaoHoje, erro: guardado?.erro ?? null, pendentes: guardado?.pendentes.length ?? 0, dispensarErro,
    registrar, reabrir: () => setReaberto(true), fechar: () => { setReaberto(false); setCorrigindo(false); },
    feitoHoje, corrigindo: corrigindo && !!feitoHoje, corrigir: () => setCorrigindo(true),
  };
}

/** Varredura g1-39: o checklist enviado diz uma coisa só — registrado (com sinal) ou guardado (sem sinal) */
export const textoChecklistEnviado = (semSinal: boolean) => (semSinal ? "Checklist guardado. Sobe quando o sinal voltar." : "Checklist registrado.");
/** A correção (fora da varredura) continua com o aviso de sem sinal à parte */
const MSG_CHECKLIST_SEM_SINAL_LONGA = "Sem sinal agora: o checklist ficou no celular e sobe sozinho quando o sinal voltar.";
/** Varredura g1-40 */
export const MSG_SEM_VEICULO_HOJE = "Registrado: sem o veículo hoje.";
export const ROTULO_NAO_VOU_USAR = "Não vou usar";

const dataPorExtenso = (dia: string) => `${NOMES_DIAS[diaDaSemana(dia)]}, ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const reduzir = async (arquivo: File) => (await reduzirImagem(arquivo, 1280, 0.8)).imagem.dataUrl;

/** A tela cheia do porteiro: o checklist do veículo padrão e a saída honesta "Hoje não vou usar o veículo". */
export function PorteiroChecklist({ resumo, porteiro, trocando = false }: { resumo: ResumoPorteiro; porteiro: EstadoPorteiro; trocando?: boolean }) {
  // D13: corrigindo o de hoje, o formulário vem com as respostas dele (as fotos já enviadas continuam)
  const corrigir = porteiro.corrigindo ? porteiro.feitoHoje : null;
  const [respostas, setRespostas] = useState<Record<string, RespostaDoItem>>(() =>
    Object.fromEntries((corrigir?.itens ?? []).map((i) => [i.itemTemplateId, { valor: i.valor, foto: null }])));
  const comFoto = useMemo(() => new Set((corrigir?.itens ?? []).filter((i) => i.temFoto).map((i) => i.itemTemplateId)), [corrigir]);
  const [observacao, setObservacao] = useState(corrigir?.observacaoGeral ?? "");
  // A quilometragem do painel, com foto opcional (só quando o servidor diz que o checklist a pede)
  const [hodometro, setHodometro] = useState<ValorHodometro>(() => (corrigir
    ? { ...HODOMETRO_VAZIO, texto: corrigir.hodometro ? corrigir.hodometro.km.toLocaleString("pt-BR") : "", semLeitura: !corrigir.hodometro } : HODOMETRO_VAZIO));
  const [erro, setErro] = useState("");
  // Varredura do app (22/12): o aviso do "Enviar checklist" (item obrigatório sem resposta) fica junto do botão; no
  // topo, o técnico, lá embaixo, tocava e nada parecia acontecer. O de um item (a foto que não deu) continua no topo.
  const [erroEnvio, setErroEnvio] = useState("");
  // 23/12: o item que falta aparece marcado e a tela vai até ele (procurar o item na lista era com o técnico)
  const [faltando, setFaltando] = useState<string | null>(null);
  useEffect(() => { if (faltando) document.querySelector(`[data-item-checklist="${faltando}"]`)?.scrollIntoView?.({ block: "center", behavior: "smooth" }); }, [faltando]);
  const [salvando, setSalvando] = useState(false);
  const [naoVou, setNaoVou] = useState(false);
  const [motivo, setMotivo] = useState("");
  // Fotos do veículo pelo app: o último passo, quando o escritório pediu fotos deste veículo (não trava o envio)
  const [fotosVeiculo, setFotosVeiculo] = useState<FotosPorAngulo>({});
  const { motor } = useTecnico();
  const { modelo, veiculo } = resumo;
  const frequencia = frequenciaValida(resumo.frequencia);

  const base = () => ({ clientId: novoId(), dia: porteiro.hoje, feitoEm: agoraAcertado().toISOString(), veiculoId: veiculo.id });

  async function enviar() {
    setErro(""); setErroEnvio("");
    // Na correção, a foto já enviada vale para o item obrigatório de foto
    const conferir = corrigir ? Object.fromEntries(modelo.itens.map((it) => [it.id, { valor: respostas[it.id]?.valor ?? null, foto: respostas[it.id]?.foto ?? (comFoto.has(it.id) ? "mantida" : null) }])) : respostas;
    const semKm = resumo.hodometro ? faltaHodometro(hodometro) : null;
    if (semKm) { setErroEnvio(semKm); setFaltando(null); return; }
    const falta = primeiroObrigatorioFaltando(modelo.itens, conferir);
    if (falta) { setErroEnvio(falta); setFaltando(null); const id = itemObrigatorioFaltando(modelo.itens, conferir)!.id; setTimeout(() => setFaltando(id)); return; }
    const km = resumo.hodometro && !hodometro.semLeitura ? lerKm(hodometro.texto) : null;
    setSalvando(true);
    try {
      const itens = modelo.itens.filter((it) => respostas[it.id]?.valor || respostas[it.id]?.foto || comFoto.has(it.id))
        .map((it) => ({ itemTemplateId: it.id, valor: respostas[it.id]?.valor ?? null, foto: respostas[it.id]?.foto ?? null }));
      const comAlerta = modelo.itens.some((it) => itemGeraAlerta(it, respostas[it.id]?.valor ?? null));
      await porteiro.registrar({ ...base(), situacao: "FEITO", templateId: modelo.id, itens, observacaoGeral: observacao.trim() || null, ...(km !== null && { hodometro: { km, foto: hodometro.foto } }), ...(corrigir && { correcao: true as const }) });
      // As fotos pedidas pelo escritório vão pela fila do app (sobem sozinhas); falhar aqui não desfaz o checklist
      if (resumo.fotosPedidas && motor) await registrarFotosVeiculo(motor, resumo.fotosPedidas.pedidoId, fotosVeiculo).catch(() => false);
      const semSinal = typeof navigator !== "undefined" && navigator.onLine === false;
      if (corrigir) {
        toast(comAlerta ? "Checklist corrigido, com alertas. O gestor vê o que mudou." : "Checklist corrigido. O gestor vê o que mudou.");
        if (semSinal) toast(MSG_CHECKLIST_SEM_SINAL_LONGA, "info");
      } else toast(textoChecklistEnviado(semSinal), semSinal ? "info" : undefined); // Varredura g1-39: um toast só
    } finally { setSalvando(false); }
  }

  async function naoVouUsar() {
    setSalvando(true);
    try {
      await porteiro.registrar({ ...base(), situacao: "NAO_VAI_USAR", motivo: motivo.trim() || null });
      // Fotos do veículo já tiradas no passo delas não se perdem com o "não vou usar"
      if (resumo.fotosPedidas && motor) await registrarFotosVeiculo(motor, resumo.fotosPedidas.pedidoId, fotosVeiculo).catch(() => false);
      toast(MSG_SEM_VEICULO_HOJE);
    } finally { setSalvando(false); }
  }

  return (
    <section className="space-y-4" aria-label="Checklist do veículo" data-porteiro>
      {/* O topo sem cartão nem frase (docs/padrao-visual-app-tecnico.md, "Trava do checklist (PR D)"): a placa, o modelo
          e a data como rótulos. Só a correção (D13) e a troca do "não vou usar" mantêm a frase delas, como estão. */}
      <header className="space-y-0.5" data-porteiro-topo>
        <p className="text-sm font-semibold text-ink-muted">Checklist do veículo</p>
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-xl font-bold text-ink" data-porteiro-veiculo>
          <span className="font-mono">{veiculo.placa}</span>{" "}
          <span className="text-base font-semibold text-ink-muted">{veiculo.modelo}</span>
        </h1>
        <p className="text-sm text-ink-muted" data-porteiro-dia>{dataPorExtenso(porteiro.hoje)}</p>
        {resumo.trocouDe && resumo.diaServidor === porteiro.hoje && !corrigir && (
          <p className="text-sm text-ink-muted" data-porteiro-troca>Veículo trocado hoje. O checklist do {resumo.trocouDe} continua registrado.</p>
        )}
        {/* FR 4: semanal, quinzenal ou mensal, o prazo do checklist (um por período; feito, o app libera até o fim dele) */}
        {frequencia !== "DIARIO" && !corrigir && (
          <p className="text-sm text-ink-muted" data-porteiro-prazo>
            {textoPrazoChecklist(frequencia, dataPorExtenso(fimDoPeriodo(frequencia, porteiro.hoje)))}
          </p>
        )}
        {(corrigir || trocando) && (
          <p className="pt-2 text-sm text-ink-muted" data-porteiro-texto>
            {corrigir ? <span className="inline-flex items-center gap-1">Correção do checklist de hoje <Dica rotulo="Correção do checklist" texto="Vale até o fim do dia e o gestor vê o que mudou. As fotos já enviadas continuam; tire outra só para trocar." /></span>
              : "O checklist substitui o “não vou usar” de hoje."}
          </p>
        )}
      </header>

      {erro && (
        <div role="alert" className="flex items-center gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-porteiro>
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erro}
        </div>
      )}

      {resumo.hodometro && (
        <CampoHodometro valor={hodometro} anterior={resumo.hodometro.anterior} anteriorDia={resumo.hodometro.anteriorDia} dia={porteiro.hoje} fotoEnviada={!!corrigir?.hodometro?.temFoto} reduzirFoto={reduzir} onErro={setErro}
          onChange={(v) => { setErro(""); setErroEnvio(""); setHodometro(v); }} />
      )}

      <ItensChecklist grupoApp faltando={faltando} itens={modelo.itens} respostas={respostas} onErro={setErro} reduzirFoto={reduzir}
        onResposta={(itemId, r) => { setErro(""); setErroEnvio(""); setFaltando(null); setRespostas((p) => ({ ...p, [itemId]: r })); }} />

      {resumo.fotosPedidas && <PassoFotosVeiculo pedido={resumo.fotosPedidas} placa={veiculo.placa} fotos={fotosVeiculo} onFotos={setFotosVeiculo} />}

      <div className="bg-white rounded-card border border-surface-border p-4 space-y-3">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-ink">Observação (opcional)</span>
          <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} maxLength={2000} placeholder="Algo mais sobre o veículo" data-porteiro-observacao />
        </label>
        <BotaoDitar valor={observacao} onChange={(t) => setObservacao(t.slice(0, 2000))} rotulo="observação do veículo" />
        {erroEnvio && (
          <div role="alert" className="flex items-center gap-2 bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-porteiro>
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden /> {erroEnvio}
          </div>
        )}
        {/* Varredura g1-41: os botões do app (não o ui/Button do escritório) */}
        <button type="button" disabled={salvando} onClick={() => void enviar()} className={BOTAO_PRINCIPAL} data-porteiro-enviar>
          {salvando && !naoVou && <Loader2 className="w-5 h-5 animate-spin" aria-hidden />}
          {corrigir ? "Salvar correção" : "Enviar checklist"}
        </button>
      </div>

      {corrigir ? (
        <div className="text-center">
          <button type="button" onClick={porteiro.fechar} className="text-sm text-ink-muted underline underline-offset-2 py-2 min-h-[44px] px-2" data-porteiro-voltar>Voltar sem corrigir</button>
        </div>
      ) : trocando ? (
        <div className="text-center">
          <button type="button" onClick={porteiro.fechar} className="text-sm text-ink-muted underline underline-offset-2 py-2 min-h-[44px] px-2" data-porteiro-voltar>Voltar sem fazer o checklist</button>
        </div>
      ) : !naoVou ? (
        <div className="text-center">
          <button type="button" onClick={() => setNaoVou(true)} className="text-sm text-ink-muted underline underline-offset-2 py-2 min-h-[44px] px-2" data-porteiro-nao-vou>Hoje não vou usar o veículo</button>
        </div>
      ) : (
        <div className="bg-white rounded-card border border-surface-border p-4 space-y-3" data-porteiro-nao-vou-caixa>
          <p className="text-sm text-ink">O app libera o dia e avisa o gestor.</p>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={MAX_MOTIVO} placeholder="Motivo (opcional): carona, serviço a pé, veículo na oficina…" data-porteiro-motivo />
          <BotaoDitar valor={motivo} onChange={(t) => setMotivo(t.slice(0, MAX_MOTIVO))} rotulo="motivo" />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={salvando} onClick={() => setNaoVou(false)} className={BOTAO_SECUNDARIO}>Voltar</button>
            <button type="button" disabled={salvando} onClick={() => void naoVouUsar()} className={BOTAO_PRINCIPAL} data-porteiro-confirmar-nao-vou>
              {salvando && naoVou && <Loader2 className="w-5 h-5 animate-spin" aria-hidden />}
              {ROTULO_NAO_VOU_USAR}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** No Meu dia, depois do "não vou usar": o atalho discreto para fazer o checklist mesmo assim */
export function AtalhoChecklist({ porteiro }: { porteiro: EstadoPorteiro }) {
  if (porteiro.situacaoHoje !== "NAO_VAI_USAR") return null;
  // Varredura g1-41: sem o ícone de enfeite; "Fazer checklist do veículo" é botão secundário (não link sublinhado)
  return (
    <div className="mb-3 rounded-card border border-surface-border bg-white p-3 space-y-2" data-atalho-checklist>
      <p className="text-sm font-semibold text-ink">Hoje: sem o veículo.</p>
      <button type="button" onClick={porteiro.reabrir} className={BOTAO_SECUNDARIO} data-fazer-checklist>Fazer checklist do veículo</button>
    </div>
  );
}
