"use client";

import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Smartphone, Check, ShieldCheck, Camera, MapPinned, MonitorSmartphone, Timer, BellRing, Layers, PencilLine, Gauge, UserCheck } from "lucide-react";
import { DICA_MODO_CORRECAO, MODOS_CORRECAO, ROTULO_MODO_CORRECAO } from "@/lib/equipamento/alteracoes-campo";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { Button } from "@/components/ui/button";
import { ToggleSwitch, ToggleGroup } from "@/components/ui/toggle-switch";
import { CONFIG_APP_PADRAO, configAppParaPayload, TEXTO_CONTATOS_FORA_DO_APP, type ConfigApp } from "@/lib/tecnico/config-app";
import { FOTOS_GERAIS_MAX, FOTOS_GERAIS_MIN, limiteFotosGeraisValido } from "@/lib/tecnico/fotos-gerais";
import { cn } from "@/lib/utils";
import { DICA_SIMULTANEAS, MODOS_SIMULTANEAS, ROTULO_SIMULTANEAS } from "@/lib/tecnico/simultaneas";
import { REGRAS, ROTULO_NA_GESTAO, ROTULO_REGRA, TIPOS_DO_APP, type RegraAviso, type TipoApp } from "@/lib/push/regras-app";
import { ConversaConfigSecao, type ConversaConfig } from "@/components/equipes/conversa-config";
import { SetoresConfigSecao } from "@/components/equipes/setores-config";
import { paraEdicao, paraSalvar, type SetoresConfig } from "@/lib/chat/setores";
import { MODOS_LOCALIZACAO, ROTULO_MODO_LOCALIZACAO, TITULO_MODO_LOCALIZACAO, chavesDoModo, modoLocalizacao, type ModoLocalizacao } from "@/lib/tecnico/localizacao-modo";
import { RAIO_CHEGADA_MAX, RAIO_CHEGADA_MIN, RAIO_CHEGADA_PADRAO, raioChegadaSchema } from "@/lib/tecnico/chegada-gps";
import { ITENS_CONFIGURAVEIS, MODOS_ITEM, ROTULO_ITEM, ROTULO_MODO, type ItemConfiguravel, type ModoItem } from "@/lib/tecnico/primeiro-acesso";
import { MODOS_SITUACAO, type ModoSituacao } from "@/lib/tecnico/regras-situacao";
import { locaisExternaSchema } from "@/lib/tecnico/unidade-externa";
import { DIAS_LEITURA_MAX, DIAS_LEITURA_PADRAO } from "@/lib/os/continuidade";

const ROTULO_SITUACAO_EXIGIDA: Record<ModoSituacao, string> = { OBRIGATORIA: "Obrigatória", OPCIONAL: "Opcional", DESLIGADA: "Desligada" };
const separarLocais = (texto: string) => texto.split(",").map((l) => l.trim()).filter(Boolean);

/**
 * App do colaborador: 3 seções de toggles que governam o que o colaborador VÊ e PODE FAZER no app.
 * Por empresa (global). Salva na mesma Configuracao da empresa (/api/configuracoes).
 */
/**
 * `appLigado`/`mapaLigado` (Loja de Módulos): com o App do colaborador desligado, as opções do app dão lugar a um aviso
 * e só as Conversas (do escritório e do WhatsApp) continuam; com o Mapa da equipe desligado, o rastreio fica travado.
 * As opções salvas não mudam: religando, voltam como estavam.
 */
export function AppColaboradorClient({ inicial, conversaInicial, setoresIniciais, appLigado = true, mapaLigado = true, conversaOsInicial }: {
  inicial: ConfigApp; conversaInicial?: ConversaConfig; setoresIniciais?: SetoresConfig; appLigado?: boolean; mapaLigado?: boolean;
  /** A26: a conversa da OS entre as equipes (padrão de fábrica: ligada, 30 dias) */
  conversaOsInicial?: { ativa: boolean; diasLeitura: number };
}) {
  const router = useRouter();
  const [cfg, setCfg] = useState<ConfigApp>(inicial);
  const gravar = useGravarConfig<Record<string, unknown>>("/api/configuracoes", { ...configAppParaPayload(cfg), ...(conversaOsInicial && { conversaOsAtiva: conversaOsInicial.ativa, conversaOsDiasLeitura: conversaOsInicial.diasLeitura }) });
  const [conversaOs, setConversaOs] = useState(conversaOsInicial ?? { ativa: true, diasLeitura: DIAS_LEITURA_PADRAO });
  // a conversa da OS vai no salvar só quando mudou (o salvar sem mexer manda o mesmo de antes)
  const [conversaOsSalva, setConversaOsSalva] = useState(conversaOs);
  const mudouConversaOs = conversaOs.ativa !== conversaOsSalva.ativa || conversaOs.diasLeitura !== conversaOsSalva.diasLeitura;
  const diasValidos = Number.isInteger(conversaOs.diasLeitura) && conversaOs.diasLeitura >= 0 && conversaOs.diasLeitura <= DIAS_LEITURA_MAX;
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  // CHAT-1.3: o nome e a imagem da conversa (salvos junto, pelo mesmo botão)
  const [conversa, setConversa] = useState<ConversaConfig>(conversaInicial ?? { nome: "", imagem: null, padrao: null });
  const [conversaSalva, setConversaSalva] = useState<ConversaConfig>(conversa);
  // CHAT-2 (PR B): os setores (salvos pelo mesmo botão, só quando mudaram)
  const [setores, setSetores] = useState<SetoresConfig>(setoresIniciais ?? { setores: [], pessoas: [] });
  const [setoresSalvos, setSetoresSalvos] = useState(() => JSON.stringify(paraSalvar(setoresIniciais ?? { setores: [], pessoas: [] })));

  const set = (k: keyof ConfigApp) => (v: boolean) => setCfg((c) => ({ ...c, [k]: v }));
  /*
   * A localização é UMA escolha (lib/tecnico/localizacao-modo). Só mexe nas chaves quando a pessoa escolhe: com o Mapa
   * desligado em Módulos, abrir e salvar mantém o que estava gravado. O raio fica como texto para poder apagar e redigitar.
   */
  const [modoLocal, setModoLocal] = useState<ModoLocalizacao>(() => modoLocalizacao(inicial, mapaLigado));
  const [raio, setRaio] = useState(() => String(modoLocal === "NAO_USAR" ? RAIO_CHEGADA_PADRAO : inicial.raioChegadaM));
  const raioValido = modoLocal === "NAO_USAR"
    || (raio.trim() !== "" && raioChegadaSchema.safeParse(Number(raio)).success && (modoLocal === "ACOMPANHAR" || Number(raio) > 0));
  const escolherLocalizacao = (m: ModoLocalizacao) => {
    if (m === modoLocal) return;
    const chaves = chavesDoModo(m, Number(raio) || RAIO_CHEGADA_PADRAO);
    setModoLocal(m);
    if (m !== "NAO_USAR") setRaio(String(chaves.raioChegadaM));
    // "Exigir" é a chave de dentro do Acompanhar: escolher o modo não trava o app sozinho
    setCfg((c) => ({ ...c, ...chaves, exigirLocalizacao: m === "ACOMPANHAR" && c.exigirLocalizacao }));
  };
  // As opções do Local ficam como texto, separadas por vírgula; vazio = o campo do app sem opções rápidas
  const [locais, setLocais] = useState(() => inicial.locaisExterna.join(", "));
  const erroLocais = locaisExternaSchema.safeParse(cfg.locaisExterna).error?.issues[0]?.message;
  const setItemAcesso = (i: ItemConfiguravel, m: ModoItem) => setCfg((c) => ({ ...c, primeiroAcesso: { ...c.primeiroAcesso, itens: { ...c.primeiroAcesso.itens, [i]: m } } }));
  const setRegra = (t: TipoApp, r: RegraAviso) => setCfg((c) => ({ ...c, pushRegras: { ...c.pushRegras, [t]: r } }));

  async function salvar() {
    setErro(""); setSalvando(true);
    try {
      const res = await gravar({ ...configAppParaPayload(cfg), ...(mudouConversaOs && { conversaOsAtiva: conversaOs.ativa, conversaOsDiasLeitura: conversaOs.diasLeitura }) });
      // Recusado: as chaves ficam como a pessoa deixou e a tela diz por quê
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível salvar as preferências. Tente de novo."); return; }
      setConversaOsSalva(conversaOs);
      if (conversa.nome !== conversaSalva.nome || conversa.imagem !== conversaSalva.imagem) {
        const rc = await fetch("/api/configuracoes/conversa", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          // A imagem só vai quando mudou (null = voltar ao padrão)
          body: JSON.stringify({ nome: conversa.nome, ...(conversa.imagem !== conversaSalva.imagem && { imagem: conversa.imagem }) }),
        });
        const j = await rc.json().catch(() => ({}));
        if (!rc.ok) { setErro(j.erro ?? "Não foi possível salvar o nome e a imagem da conversa. Tente de novo."); return; }
        setConversa(j); setConversaSalva(j);
      }
      const corpoSetores = JSON.stringify(paraSalvar(setores));
      if (corpoSetores !== setoresSalvos) {
        const rs = await fetch("/api/configuracoes/conversa/setores", { method: "PUT", headers: { "Content-Type": "application/json" }, body: corpoSetores });
        const j = await rs.json().catch(() => ({}));
        if (!rs.ok) { setErro(j.erro ?? "Não foi possível salvar os setores. Tente de novo."); return; }
        const novo = paraEdicao(j);
        setSetores(novo); setSetoresSalvos(JSON.stringify(paraSalvar(novo)));
      }
      toast("Preferências do app salvas.");
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center gap-3">
        <span className="p-2 bg-surface-alt rounded-lg"><Smartphone className="w-5 h-5 text-ink-muted" aria-hidden /></span>
        <h1 className="page-title flex items-center gap-1.5">App do colaborador
          <Dica texto="O que o colaborador vê e pode fazer no app. Vale para a empresa toda; o técnico não vê esta tela." rotulo="App do colaborador" lado="direita" />
        </h1>
      </header>

      {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-app>{erro}</div>}

      {!appLigado && (
        <p className="bg-surface-alt border border-surface-border text-sm text-ink rounded-lg px-4 py-3" data-app-desligado-config>
          O App do colaborador está desligado em Configurações › Empresa › Módulos. As opções dele ficam guardadas.
        </p>
      )}

      {appLigado && (<>
      {/* ========== Privacidade e comercial ========== */}
      <section className="bg-white rounded-card border border-surface-border p-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink">Privacidade e comercial</h2>
        </div>
        <ToggleGroup title="O que o colaborador enxerga do cliente">
          <ToggleSwitch
            label="Exibir dados do cliente no app"
            dica="Desligado: o app não mostra o nome, o local nem a descrição do cliente — só a OS, o tipo e os equipamentos."
            checked={cfg.exibirDadosCliente} onChange={set("exibirDadosCliente")}
          />
          {/* App de campo, item 2 (19/12): os contatos do cliente nunca aparecem no app (antes, uma chave aqui) */}
          <p className="py-3 text-sm text-ink-muted" data-contatos-fora-do-app>{TEXTO_CONTATOS_FORA_DO_APP}</p>
          <ToggleSwitch
            label="Esconder valor de produtos e serviços"
            dica="Ligado: o colaborador não vê preço de produtos nem de serviços no app."
            checked={cfg.esconderValores} onChange={set("esconderValores")}
          />
        </ToggleGroup>
      </section>

      {/* ========== Execução e prova ========== */}
      <section className="bg-white rounded-card border border-surface-border p-6">
        <div className="flex items-center gap-2 mb-4">
          <Camera className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink">Execução e prova</h2>
        </div>
        <ToggleGroup title="Fotos e execução">
          <ToggleSwitch
            label="Marca d'água nas fotos"
            dica="Ligado: carimba cada foto tirada no app. A data e a hora entram sempre; escolha abaixo o que mais gravar."
            checked={cfg.marcaDagua} onChange={set("marcaDagua")}
          />
          {cfg.marcaDagua && (
            <div className="pl-4 py-2 border-l-2 border-surface-linha ml-1 space-y-0.5" data-marca-dagua-itens>
              <p className="text-xs text-ink-muted py-2">A marca d'água vai registrar:</p>
              <div className="flex items-center gap-2 py-1.5 text-sm text-ink-muted">
                <Check className="w-4 h-4 text-ok" /> Data e hora <span className="text-xs text-ink-subtle">(sempre)</span>
              </div>
              <ToggleSwitch label="Identificador da OS" dica="O número da OS escrito na foto." checked={cfg.marcaDaguaOs} onChange={set("marcaDaguaOs")} />
              <ToggleSwitch label="Local" dica="O endereço do atendimento escrito na foto." checked={cfg.marcaDaguaEndereco} onChange={set("marcaDaguaEndereco")} />
              <ToggleSwitch
                label="Coordenadas"
                dica="Grava a localização (GPS) do aparelho no momento da foto. O aparelho pede a permissão de localização."
                checked={cfg.marcaDaguaCoordenadas} onChange={set("marcaDaguaCoordenadas")}
              />
            </div>
          )}
          <ToggleSwitch
            label="Foto somente pela câmera"
            dica="Ligado: as fotos do equipamento, da ficha e da etiqueta só saem pela câmera. Fotos gerais da OS, cupom de despesa e chat continuam aceitando a galeria."
            checked={cfg.fotoSomenteCamera} onChange={set("fotoSomenteCamera")}
          />
          <div className="py-2" data-fotos-gerais-limite>
            <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink">
              <span className="font-medium inline-flex items-center gap-1.5">Fotos gerais por OS
                <Dica texto="Quantas fotos sem equipamento (Geral da OS) o app envia por OS. As fotos do equipamento não contam." rotulo="Fotos gerais por OS" />
              </span>
              <input type="number" min={FOTOS_GERAIS_MIN} max={FOTOS_GERAIS_MAX} step={1} inputMode="numeric" value={cfg.fotosGeraisLimite}
                onChange={(e) => setCfg((c) => ({ ...c, fotosGeraisLimite: Number(e.target.value) }))} aria-label="Limite de fotos gerais por OS"
                className="w-20 rounded-lg border border-surface-border px-3 py-2 text-sm tabular-nums" data-input-fotos-gerais />
            </label>
            {!limiteFotosGeraisValido(cfg.fotosGeraisLimite) && (
              <p className="text-xs text-atrasado-texto mt-1" data-fotos-gerais-invalido>Use de {FOTOS_GERAIS_MIN} a {FOTOS_GERAIS_MAX} fotos.</p>
            )}
          </div>
          <ToggleSwitch
            label="Campo de conclusão obrigatório"
            dica="Ligado: o colaborador precisa preencher o resumo da conclusão para concluir a atividade."
            checked={cfg.conclusaoObrigatoria} onChange={set("conclusaoObrigatoria")}
          />
          <ToggleSwitch
            label="Permitir cadastrar equipamento em campo"
            dica="Ligado: na OS, o colaborador cadastra o equipamento que falta no local. Desligado: só vincula os existentes."
            checked={cfg.cadastrarEquipamento} onChange={set("cadastrarEquipamento")}
          />
          <ToggleSwitch
            label="Permitir desvincular equipamento em campo"
            dica="Ligado: o colaborador tira da OS o equipamento que ele (ou a equipe) vinculou em campo. O previsto pelo escritório só sai daqui."
            checked={cfg.desvincularEquipamento} onChange={set("desvincularEquipamento")}
          />
          <ToggleSwitch
            label="Avisar o cliente (a caminho / cheguei)"
            dica="Ligado: na OS, o colaborador avisa o cliente por e-mail ao sair e ao chegar. Desligado: “A caminho” some, “Cheguei” continua e o cliente não recebe o aviso."
            checked={cfg.avisarCliente} onChange={set("avisarCliente")}
          />
          <ToggleSwitch
            label="Mostrar “O que levar” (materiais previstos)"
            dica="Ligado: o app soma os materiais lançados nas OS do dia, para carregar o veículo. É previsão: não baixa estoque."
            checked={cfg.oQueLevar} onChange={set("oQueLevar")}
          />
          <ToggleSwitch
            label="Lançar despesas pelo app"
            dica="Ligado: o colaborador lança a despesa de campo com a foto do cupom, e o escritório aprova em Financeiro › Despesas de campo. Desligado: o botão some e nada é aceito."
            checked={cfg.lancarDespesas} onChange={set("lancarDespesas")}
          />
          <ToggleSwitch
            label="Perguntar quem está junto na atividade"
            dica="Ligado: com duas pessoas ou mais, o app pergunta quem está junto, e horas, desempenho e comissão contam só os presentes. Desligado: contam todos da atividade."
            checked={cfg.perguntarPresentes} onChange={set("perguntarPresentes")}
          />
          <ToggleSwitch
            label="Mostrar o atendimento anterior de outra OS"
            dica="Ligado: sem atendimento anterior na mesma OS, o app mostra o último do local, feito em outra OS. Desligado: só o da mesma OS."
            checked={cfg.anteriorOutrasOs} onChange={set("anteriorOutrasOs")}
          />
          <div className="py-2" data-locais-externa>
            <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink">
              <span className="font-medium inline-flex items-center gap-1.5">Opções do local da unidade externa
                <Dica texto="Aparecem no app como toque rápido no campo Local da unidade externa. Separadas por vírgula. Sem nenhuma, o campo fica só para digitar." rotulo="Opções do local da unidade externa" />
              </span>
              <input type="text" value={locais} data-input-locais-externa aria-label="Opções do local da unidade externa, separadas por vírgula"
                onChange={(e) => { const v = e.target.value; setLocais(v); setCfg((c) => ({ ...c, locaisExterna: separarLocais(v) })); }}
                className="w-full rounded-lg border border-surface-border px-3 py-2 text-sm" />
            </label>
            {erroLocais && <p className="text-xs text-atrasado-texto mt-1" data-locais-externa-invalido>{erroLocais}</p>}
          </div>
          <ToggleSwitch
            label="Assumir visita de colega"
            dica="Ligado: o técnico assume a visita de hoje de um colega da mesma equipe, se ainda não começou e se faz aquele tipo de OS. O colega e o escritório são avisados."
            checked={cfg.assumirVisita} onChange={set("assumirVisita")}
          />
        </ToggleGroup>
      </section>

      {/* ========== Atividade esquecida em andamento ========== */}
      <section className="bg-white rounded-card border border-surface-border p-6" data-secao-andamento>
        <div className="flex items-center gap-2 mb-4">
          <Timer className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink flex items-center gap-1.5">Atividade esquecida em andamento
            <Dica texto="Passado este tempo, o app avisa o técnico e o sino avisa o gestor. Ao concluir depois disso, o app sugere o horário real de término." rotulo="Atividade esquecida em andamento" lado="direita" />
          </h2>
        </div>
        <label className="flex items-center gap-3 text-sm text-ink">
          <span className="font-medium">Avisar depois de</span>
          <input type="number" min={1} max={24} step={1} inputMode="numeric" value={cfg.alertaAndamentoHoras} data-alerta-horas
            onChange={(e) => setCfg((c) => ({ ...c, alertaAndamentoHoras: Number(e.target.value) }))}
            className="w-20 rounded-lg border border-surface-border px-3 py-2 text-sm tabular-nums" aria-label="Horas em andamento até o aviso" />
          <span>horas em andamento</span>
        </label>
        {!(Number.isInteger(cfg.alertaAndamentoHoras) && cfg.alertaAndamentoHoras >= 1 && cfg.alertaAndamentoHoras <= 24) && (
          <p className="text-xs text-atrasado-texto mt-2" data-alerta-horas-invalido>Use de 1 a 24 horas.</p>
        )}
      </section>

      {/* ========== OS simultâneas (leva campo, item 18) ========== */}
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6" data-secao-simultaneas>
        <div className="flex items-center gap-2 mb-4">
          <Layers className="w-5 h-5 text-frivo-600" aria-hidden />
          <h2 className="text-lg font-semibold text-ink flex items-center gap-1.5">OS simultâneas
            <Dica texto={DICA_SIMULTANEAS} rotulo="OS simultâneas" lado="direita" />
          </h2>
        </div>
        <span className="grid grid-cols-1 sm:grid-cols-3 gap-1 rounded-lg bg-surface-alt p-1" role="radiogroup" aria-label="OS simultâneas">
          {MODOS_SIMULTANEAS.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={cfg.osSimultaneas === m} data-modo-simultaneas={m}
              onClick={() => setCfg((c) => ({ ...c, osSimultaneas: m }))}
              className={cn("min-h-[44px] rounded-md px-2 text-sm font-semibold transition-colors",
                cfg.osSimultaneas === m ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
              {ROTULO_SIMULTANEAS[m]}
            </button>
          ))}
        </span>
      </section>

      {/* ========== Situação do equipamento (A22/A33) ========== */}
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6" data-secao-situacao-equipamento>
        <div className="flex items-center gap-2 mb-4">
          <Gauge className="w-5 h-5 text-frivo-600" aria-hidden />
          <h2 className="text-lg font-semibold text-ink flex items-center gap-1.5">Situação do equipamento
            <Dica texto="Normal, Atenção ou Parado, em cada equipamento. Obrigatória: o app só dá o equipamento como pronto com a situação escolhida. Desligada: a pergunta some do app." rotulo="Situação do equipamento" lado="direita" />
          </h2>
        </div>
        <span className="grid grid-cols-1 sm:grid-cols-3 gap-1 rounded-lg bg-surface-alt p-1" role="radiogroup" aria-label="Situação do equipamento">
          {MODOS_SITUACAO.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={cfg.situacaoEquipamento.situacao === m} data-modo-situacao={m}
              onClick={() => setCfg((c) => ({ ...c, situacaoEquipamento: { ...c.situacaoEquipamento, situacao: m } }))}
              className={cn("min-h-[44px] rounded-md px-2 text-sm font-semibold transition-colors",
                cfg.situacaoEquipamento.situacao === m ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
              {ROTULO_SITUACAO_EXIGIDA[m]}
            </button>
          ))}
        </span>
        {cfg.situacaoEquipamento.situacao !== "DESLIGADA" && (
          <ToggleSwitch
            label="Exigir a foto do problema"
            dica="Ligado: em Atenção ou Parado, o equipamento só fica pronto com a foto do problema. Desligado: o app lembra uma vez."
            checked={cfg.situacaoEquipamento.fotoProblema === "OBRIGATORIA"}
            onChange={(v) => setCfg((c) => ({ ...c, situacaoEquipamento: { ...c.situacaoEquipamento, fotoProblema: v ? "OBRIGATORIA" : "OPCIONAL" } }))}
          />
        )}
      </section>

      {/* ========== Correção dos dados do equipamento (A24/A30) ========== */}
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6" data-secao-corrigir-equipamento>
        <div className="flex items-center gap-2 mb-4">
          <PencilLine className="w-5 h-5 text-frivo-600" aria-hidden />
          <h2 className="text-lg font-semibold text-ink flex items-center gap-1.5">O técnico corrige dados do equipamento
            <Dica texto={DICA_MODO_CORRECAO} rotulo="O técnico corrige dados do equipamento" lado="direita" />
          </h2>
        </div>
        <span className="grid grid-cols-1 sm:grid-cols-3 gap-1 rounded-lg bg-surface-alt p-1" role="radiogroup" aria-label="O técnico corrige dados do equipamento">
          {MODOS_CORRECAO.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={cfg.corrigirEquipamento === m} data-modo-corrigir={m}
              onClick={() => setCfg((c) => ({ ...c, corrigirEquipamento: m }))}
              className={cn("min-h-[44px] rounded-md px-2 py-1.5 text-sm font-semibold transition-colors",
                cfg.corrigirEquipamento === m ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
              {ROTULO_MODO_CORRECAO[m]}
            </button>
          ))}
        </span>
      </section>

      {/* ========== Localização (dado sensível) ========== */}
      <section className="bg-white rounded-card border border-surface-border p-6" data-secao-localizacao>
        <div className="flex items-center gap-2 mb-4">
          <MapPinned className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink flex items-center gap-1.5">{TITULO_MODO_LOCALIZACAO}
            <Dica rotulo={TITULO_MODO_LOCALIZACAO} lado="direita" texto="Não usar: o app não lê a localização. Só na chegada: perto do local da OS, o app pergunta se o técnico chegou. Acompanhar no mapa: além da pergunta, a posição do aparelho, com o app aberto, aparece em Operações › Mapa." />
          </h2>
        </div>
        <span className="grid grid-cols-1 sm:grid-cols-3 gap-1 rounded-lg bg-surface-alt p-1" role="radiogroup" aria-label={TITULO_MODO_LOCALIZACAO}>
          {MODOS_LOCALIZACAO.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={modoLocal === m} data-modo-localizacao={m}
              disabled={m === "ACOMPANHAR" && !mapaLigado} onClick={() => escolherLocalizacao(m)}
              className={cn("min-h-[44px] rounded-md px-2 text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
                modoLocal === m ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
              {ROTULO_MODO_LOCALIZACAO[m]}
            </button>
          ))}
        </span>
        {modoLocal !== "NAO_USAR" && (
          <div className="mt-4">
            <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink">
              <span className="font-medium inline-flex items-center gap-1.5">Distância da chegada
                <Dica texto="A quantos metros do local da OS o app pergunta se o técnico chegou. No Acompanhar no mapa, 0 tira a pergunta." rotulo="Distância da chegada" />
              </span>
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <input type="number" min={modoLocal === "ACOMPANHAR" ? 0 : RAIO_CHEGADA_MIN} max={RAIO_CHEGADA_MAX} step={1} inputMode="numeric" value={raio} data-input-raio-chegada
                  onChange={(e) => { const v = e.target.value; setRaio(v); setCfg((c) => ({ ...c, raioChegadaM: Number(v) })); }}
                  aria-label="Distância da chegada em metros" className="w-24 rounded-lg border border-surface-border px-3 py-2 text-sm tabular-nums" />
                metros
              </span>
            </label>
            {!raioValido && (
              <p className="text-xs text-atrasado-texto mt-1" data-raio-invalido>Use de {RAIO_CHEGADA_MIN} a {RAIO_CHEGADA_MAX} metros.</p>
            )}
          </div>
        )}
        {modoLocal === "ACOMPANHAR" && (
          <ToggleSwitch
            label="Exigir localização ativa para usar o app"
            dica="Ligado: sem a localização (GPS) ligada e permitida, o app fica bloqueado."
            checked={cfg.exigirLocalizacao} onChange={set("exigirLocalizacao")}
          />
        )}
        {!mapaLigado && (
          <p className="text-xs text-ink-muted mt-2" data-mapa-desligado-config>
            O Mapa da equipe está desligado em Módulos: o app não envia a localização.
          </p>
        )}
        <p className="text-xs text-ink-muted mt-3" data-aviso-lgpd>
          Localização é dado pessoal (LGPD). Ligue só depois de informar os colaboradores e ter o consentimento deles.
          {modoLocal === "ACOMPANHAR" ? " Com o acompanhamento ligado, o app mostra ao técnico que a localização está sendo compartilhada." : ""}
        </p>
      </section>

      {/* ========== Notificações no celular (definidas pela gestão) ========== */}
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6" data-secao-notificacoes>
        <div className="flex items-center gap-2 mb-3">
          <BellRing className="w-5 h-5 text-frivo-600" aria-hidden />
          <h2 className="text-lg font-semibold text-ink flex items-center gap-1.5">Notificações no celular
            <Dica rotulo="Notificações no celular" texto="Obrigatório fica ligado e travado no app; Opcional, o colaborador escolhe; Desligado, o aviso não existe. Quem não recebe um obrigatório aparece em Pendências e na ficha, sem travar o trabalho." />
          </h2>
        </div>
        <ul className="divide-y divide-surface-border">
          {TIPOS_DO_APP.map((t) => (
            <li key={t} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2" data-regra-aviso={t}>
              <span className="text-sm font-medium text-ink">{ROTULO_NA_GESTAO[t]}</span>
              <span className="grid grid-cols-3 gap-1 rounded-lg bg-surface-alt p-1 sm:w-[21rem] shrink-0" role="radiogroup" aria-label={ROTULO_NA_GESTAO[t]}>
                {REGRAS.map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={cfg.pushRegras[t] === r} data-regra={r}
                    onClick={() => setRegra(t, r)}
                    className={cn("min-h-[44px] rounded-md px-2 text-sm font-semibold transition-colors",
                      cfg.pushRegras[t] === r ? (r === "DESLIGADO" ? "bg-white text-ink-muted shadow-sm" : "bg-white text-ink shadow-sm") : "text-ink-muted hover:text-ink")}>
                    {ROTULO_REGRA[r]}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* ========== Primeiro acesso guiado (A13) ========== */}
      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-6" data-secao-primeiro-acesso>
        <div className="flex items-center gap-2 mb-3">
          <UserCheck className="w-5 h-5 text-frivo-600" aria-hidden />
          <h2 className="text-lg font-semibold text-ink">Primeiro acesso</h2>
        </div>
        <ToggleSwitch
          label="Guiar o primeiro acesso"
          dica="Ligado: o app mostra, passo a passo, o que falta para o colaborador começar. Item que passa a Obrigatório aparece também para quem já usa o app."
          checked={cfg.primeiroAcesso.ativo} onChange={(v) => setCfg((c) => ({ ...c, primeiroAcesso: { ...c.primeiroAcesso, ativo: v } }))}
        />
        {cfg.primeiroAcesso.ativo && (
          <ul className="divide-y divide-surface-border">
            {ITENS_CONFIGURAVEIS.map((i) => (
              <li key={i} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2" data-item-acesso={i}>
                <span className="text-sm font-medium text-ink inline-flex items-center gap-1.5">{ROTULO_ITEM[i]}
                  {i === "localizacao" && <Dica rotulo={ROTULO_ITEM[i]} texto="Só é obrigatória com a localização em Acompanhar no mapa. Em Só na chegada, vale como recomendada; em Não usar, não aparece." />}
                </span>
                <span className="grid grid-cols-3 gap-1 rounded-lg bg-surface-alt p-1 sm:w-[21rem] shrink-0" role="radiogroup" aria-label={ROTULO_ITEM[i]}>
                  {MODOS_ITEM.map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={cfg.primeiroAcesso.itens[i] === m} data-modo-item={m} onClick={() => setItemAcesso(i, m)}
                      className={cn("min-h-[44px] rounded-md px-1 text-sm font-semibold transition-colors",
                        cfg.primeiroAcesso.itens[i] === m ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink")}>
                      {ROTULO_MODO[m]}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      </>)}

      {/* ========== Conversas (CHAT-1.3) ========== */}
      <ConversaConfigSecao valor={conversa} onValor={setConversa} onErro={setErro}>
        <SetoresConfigSecao valor={setores} onValor={setSetores} onErro={setErro} />
        {/* A26: a conversa da OS entre as equipes */}
        <div className="mt-6 pt-4 border-t border-surface-linha" data-conversa-os-config>
          <ToggleGroup title="Conversa da OS">
            <ToggleSwitch
              label="Conversa entre as equipes da OS"
              dica="Ligado: cada OS ganha uma conversa com o escritório e todos que tiveram atividade nela. Desligado: a conversa some do app e da OS."
              checked={conversaOs.ativa} onChange={(v) => setConversaOs((c) => ({ ...c, ativa: v }))}
            />
          </ToggleGroup>
          {conversaOs.ativa && (
            <div className="py-2">
              <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink">
                <span className="font-medium inline-flex items-center gap-1.5">Só leitura depois de
                  <Dica texto="Dias em que a conversa aceita mensagem depois da OS concluída; depois, fica só para leitura. Com 0, nunca fecha." rotulo="Conversa da OS só leitura" />
                </span>
                <input type="number" min={0} max={DIAS_LEITURA_MAX} step={1} inputMode="numeric" value={conversaOs.diasLeitura} data-input-dias-conversa-os
                  onChange={(e) => setConversaOs((c) => ({ ...c, diasLeitura: Number(e.target.value) }))} aria-label="Dias até a conversa da OS ficar só para leitura"
                  className="w-20 rounded-lg border border-surface-border px-3 py-2 text-sm tabular-nums" />
                <span>dias da OS concluída</span>
              </label>
              {!diasValidos && <p className="text-xs text-atrasado-texto mt-1" data-dias-conversa-os-invalido>Use de 0 a {DIAS_LEITURA_MAX} dias.</p>}
            </div>
          )}
        </div>
      </ConversaConfigSecao>

      {/* ========== Dispositivo ========== */}
      {appLigado && <section className="bg-white rounded-card border border-surface-border p-6">
        <div className="flex items-center gap-2 mb-4">
          <MonitorSmartphone className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink">Dispositivo</h2>
        </div>
        <ToggleGroup title="Acesso por aparelho">
          <ToggleSwitch
            label="Apenas um dispositivo ativo por colaborador"
            dica="Ligado: entrar num novo aparelho desconecta o anterior. O colaborador fica logado em um aparelho de cada vez."
            checked={cfg.umDispositivo} onChange={set("umDispositivo")}
          />
        </ToggleGroup>
      </section>}

      <div className="flex flex-wrap justify-end gap-2">
        {appLigado && <VoltarAoPadrao fica="A conversa e os setores ficam como estão." aplicar={() => {
          // O que não tem opção nesta tela continua com o valor da empresa
          setCfg((c) => ({
            ...CONFIG_APP_PADRAO, exibirContatosCliente: c.exibirContatosCliente, politicaDespesas: c.politicaDespesas, medirUso: c.medirUso,
            primeiroAcesso: { ...CONFIG_APP_PADRAO.primeiroAcesso, textoLgpd: c.primeiroAcesso.textoLgpd },
          }));
          setLocais(CONFIG_APP_PADRAO.locaisExterna.join(", "));
          setModoLocal(modoLocalizacao(CONFIG_APP_PADRAO, mapaLigado)); setRaio(String(CONFIG_APP_PADRAO.raioChegadaM)); setErro("");
        }} />}
        <Button onClick={salvar} loading={salvando} data-salvar
          disabled={!(Number.isInteger(cfg.alertaAndamentoHoras) && cfg.alertaAndamentoHoras >= 1 && cfg.alertaAndamentoHoras <= 24) || !limiteFotosGeraisValido(cfg.fotosGeraisLimite) || !raioValido || !diasValidos || !!erroLocais}>
          Salvar preferências
        </Button>
      </div>
    </div>
  );
}
