"use client";

import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { GARANTIA_SERVICO_DIAS_MAX, GARANTIA_SERVICO_DIAS_PADRAO } from "@/lib/garantia/regras";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_CADASTRO_CLIENTES, PADRAO_MATERIAIS_CAMPO, PADRAO_REGRAS_OS } from "@/lib/config/padroes";
import type { SemDecimal } from "@/lib/decimal";
import { CampoCep } from "@/components/ui/campo-cep";
import { CampoMunicipio } from "@/components/municipios/campo-municipio";
import { enderecoDoCep } from "@/lib/cep";
import { useAvisoSairSemSalvar } from "@/components/ui/proteger-saida";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { useState, useRef, useCallback, useEffect } from "react";
import Link from "next/link";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { useRouter } from "next/navigation";
import { useAutoGeocode } from "@/hooks/use-auto-geocode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { validarFormato, type ErrosDeCampo } from "@/lib/forms/erros";
import { digitos, formatarDocumento } from "@/lib/documento";
import { PhoneInput } from "@/components/ui/phone-input";
import { EnderecoAutocomplete, type EnderecoSelecionado } from "@/components/ui/endereco-autocomplete";
import { MapaEndereco } from "@/components/ui/mapa-endereco";
import { ToggleSwitch, ToggleGroup } from "@/components/ui/toggle-switch";
import { QUAIS_CONFERIR, ROTULO_QUAIS_CONFERIR } from "@/lib/os/conferencia";
import type { Empresa, Configuracao } from "@prisma/client";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { permissaoDeModuloDesligado } from "@/lib/modulos/catalogo";
import { CampoRegimeTributario } from "@/components/config/campo-regime-tributario";
import { formatarCnae } from "@/lib/nfse/servico";
import { LABEL_REGIME, type Regime } from "@/lib/nfse/regras";
import { enderecoDaConsulta } from "@/lib/clientes/endereco-principal";
import { InputData } from "@/components/ui/input-data";
import { CampoCnae } from "@/components/fiscal/campo-cnae";
import { CampoInscricaoEstadual } from "@/components/config/campo-inscricao-estadual";
import { Ancora, IndiceEmpresa } from "@/components/config/indice-empresa";
import { RecortarLogo } from "@/components/config/recortar-logo";
import { Upload, Trash2, ImageIcon, Building2, SlidersHorizontal } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { SomenteLeitura, erroDaResposta } from "@/components/config/permissao-config";
import { ResponsaveisTecnicos } from "@/components/config/responsaveis-tecnicos";
import type { ResponsavelTecnicoItem } from "@/lib/rt/registro";

/** A lista de responsáveis técnicos: o que o principal faz e o que cada documento escolhe (no ⓘ) */
const DICA_RTS = "O principal já vem escolhido em orçamento, contrato, PMOC e ART novos, e pode ser trocado em cada um. Nome, formação e registro saem impressos. Remover não muda o que já foi emitido.";

/** O mesmo motivo que o servidor devolve (lib/empresa/cnpj-travado) */
const AVISO_CNPJ_TRAVADO = "A edição do CNPJ está bloqueada: já há nota fiscal autorizada com ele. Para outro CNPJ, cadastre outra empresa.";

const ESTADOS_BR = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
];

/** A19: o que a chave do andamento ao vivo faz (no ⓘ) */
const DICA_ANDAMENTO_AO_VIVO = "Ligado: a OS em andamento mostra o ponto verde e o tempo desde o início, como \"há 1h12\". Desligado: só a situação, sem o tempo.";

type BoolKey = {
  [K in keyof Configuracao]: Configuracao[K] extends boolean ? K : never;
}[keyof Configuracao];

/** A configuração como a página entrega: todo Decimal já virou número (lib/decimal › semDecimal) */
type ConfigTela = SemDecimal<Configuracao>;

/* A25: a explicação do previsto vai para o ⓘ (o texto longo não fica solto na tela) */
const DICA_PREVISTO_ORCAMENTO = "Ligado: a OS do orçamento leva a quantidade de equipamentos da proposta e avisa quando os vinculados são diferentes. Desligado: o previsto é informado na OS.";

/** Os Dados da empresa e as três telas em que as antigas "Preferências" se dividiram (22/12), cada uma com o nome do que muda */
export type ParteConfig = "empresa" | "clientes" | "os" | "materiais";
const PREFERENCIAS = {
  clientes: { titulo: "Cadastro de clientes", padrao: PADRAO_CADASTRO_CLIENTES },
  os: { titulo: "Regras da OS", padrao: PADRAO_REGRAS_OS },
  materiais: { titulo: "Conferência e estoque", padrao: PADRAO_MATERIAIS_CAMPO },
} as const;
const DICA_OBRIGATORIO = "Ligado: o cliente só é salvo com este campo, no formulário e na planilha. Os já cadastrados não mudam até a próxima edição.";

interface Props {
  empresa: Empresa;
  config: ConfigTela;
  /** Qual bloco mostrar: cada um é um cartão de Configurações */
  parte: ParteConfig;
  /** A lista de responsáveis técnicos da empresa (o principal marcado) */
  tecnicosRt?: ResponsavelTecnicoItem[];
  /** O regime gravado em Dados fiscais: aqui se muda o mesmo dado */
  regimeTributario?: string | null;
  /** Já há nota autorizada: o CNPJ fica só para leitura */
  cnpjTravado?: boolean;
}

export function ConfiguracoesClient({ empresa: initialEmpresa, config: initialConfig, parte, tecnicosRt = [], regimeTributario = null, cnpjTravado = false }: Props) {
  const router = useRouter();
  // CNAE principal é dado fiscal: sem Financeiro › Fiscal fica só para leitura (o servidor confere)
  const permissoes = usePermissoes();
  const podeFiscal = permissoes.pode("financeiro", "fiscal");
  // O regime é o dos Dados fiscais: com o módulo NFS-e desligado, a gravação é recusada como lá
  const { desligados } = useModulos();
  const podeRegime = podeFiscal && !permissaoDeModuloDesligado(new Set(desligados), "financeiro", "fiscal");
  // Gravar (dados, logo, preferências) exige Configurações › gerenciar, como as rotas; sem ela, só leitura
  const podeEditar = permissoes.pode("configuracoes", "gerenciar");
  const [salvandoEmpresa, setSalvandoEmpresa] = useState(false);
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  // ERRO NO CAMPO: cada parte (empresa, preferências) tem o seu formulário: o erro mora no campo, a faixa é o resumo
  const errosEmpresa = useErrosDoFormulario();
  const errosConfig = useErrosDoFormulario();
  const [logo, setLogo] = useState<string | null>(initialEmpresa.logo);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  // A imagem escolhida passa pelo recorte; só o Salvar da janela grava
  const [logoEscolhida, setLogoEscolhida] = useState<File | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  // Sair sem salvar (lib/ui/sair-sem-salvar): o aviso de toda tela de edição
  const raizRef = useRef<HTMLDivElement>(null);
  useAvisoSairSemSalvar(raizRef);

  // Vindo da cobrança sem forma de pagamento (#chave-pix): para no campo, que fica no fim da tela. A espera é a do foco
  // que o painel dá ao primeiro campo quando abre
  const campoPix = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.location.hash !== "#chave-pix") return;
    const t = setTimeout(() => { campoPix.current?.focus({ preventScroll: true }); campoPix.current?.scrollIntoView?.({ block: "center" }); }, 400);
    return () => clearTimeout(t);
  }, []);
  // Os dados gravados na forma do formulário: o começo da tela e o que o Cancelar devolve
  const gravados = () => ({
    nome: initialEmpresa.nome,
    nomeFantasia: initialEmpresa.nomeFantasia ?? "",
    cnpj: formatarDocumento(initialEmpresa.cnpj ?? ""),
    email: initialEmpresa.email,
    telefone: initialEmpresa.telefone ?? "",
    celular: initialEmpresa.celular ?? "",
    site: initialEmpresa.site ?? "",
    endereco: initialEmpresa.endereco ?? "",
    numero: initialEmpresa.numero ?? "",
    complemento: initialEmpresa.complemento ?? "",
    bairro: initialEmpresa.bairro ?? "",
    cidade: initialEmpresa.cidade ?? "",
    estado: initialEmpresa.estado ?? "",
    cep: initialEmpresa.cep ?? "",
    latitude: initialEmpresa.latitude,
    longitude: initialEmpresa.longitude,
    bancoNome: initialEmpresa.bancoNome ?? "",
    bancoAgencia: initialEmpresa.bancoAgencia ?? "",
    bancoConta: initialEmpresa.bancoConta ?? "",
    bancoTipoConta: initialEmpresa.bancoTipoConta ?? "",
    bancoTitular: initialEmpresa.bancoTitular ?? "",
    pixChave: initialEmpresa.pixChave ?? "",
    inscricaoEstadual: initialEmpresa.inscricaoEstadual ?? "",
    registroCrea: initialEmpresa.registroCrea ?? "",
    cnaePrincipal: formatarCnae(initialEmpresa.cnaePrincipal),
    dataFundacao: initialEmpresa.dataFundacao ? new Date(initialEmpresa.dataFundacao).toISOString().slice(0, 10) : "",
    vendeProduto: initialEmpresa.vendeProduto ?? true,
    vendeServico: initialEmpresa.vendeServico ?? true,
    regimeTributario: regimeTributario ?? "",
  });
  const [emp, setEmp] = useState(gravados);
  const [buscandoCnpj, setBuscandoCnpj] = useState(false);

  const [cfg, setCfg] = useState<ConfigTela>(initialConfig);
  const corpoDaEmpresa = (e: typeof emp) => ({ ...e, regimeTributario: e.regimeTributario && e.regimeTributario !== (regimeTributario ?? "") ? e.regimeTributario : undefined });
  const gravarEmpresa = useGravarConfig("/api/empresa", corpoDaEmpresa(emp));
  // Só o que esta tela mostra: as outras configurações não voltam com um valor velho desta aba
  const preferencias = () => (parte === "empresa" ? {} : Object.fromEntries(Object.keys(PREFERENCIAS[parte].padrao).map((k) => [k, cfg[k as keyof ConfigTela]])));
  const gravarConfig = useGravarConfig("/api/configuracoes", preferencias());

  function updateEmp(field: string, value: any) {
    setEmp((f) => ({ ...f, [field]: value }));
  }

  function toggleCfg(key: BoolKey) {
    setCfg((c) => ({ ...c, [key]: !c[key] }));
  }

  const handleAutoGeocode = useCallback((coords: { lat: number; lng: number } | null) => {
    setEmp((f) => ({ ...f, latitude: coords?.lat ?? null, longitude: coords?.lng ?? null }));
  }, []);

  const { problema: semPosicao, conhecer } = useAutoGeocode(
    { logradouro: emp.endereco, numero: emp.numero, cidade: emp.cidade, estado: emp.estado },
    handleAutoGeocode, { temPosicao: emp.latitude != null && emp.longitude != null },
  );

  function handleEnderecoSelect(e: EnderecoSelecionado) {
    conhecer(e);
    setEmp((f) => ({
      ...f, endereco: e.logradouro, numero: e.numero, bairro: e.bairro,
      cidade: e.cidade, estado: e.estado, cep: e.cep,
      latitude: e.latitude, longitude: e.longitude,
    }));
  }

  function escolherLogo(e: React.ChangeEvent<HTMLInputElement>) {
    setLogoEscolhida(e.target.files?.[0] ?? null);
    e.target.value = "";
  }

  async function gravarLogo(file: File) {
    setUploadingLogo(true);
    const fd = new FormData();
    fd.append("logo", file);
    try {
      const res = await fetch("/api/empresa/logo", { method: "PUT", body: fd });
      if (!res.ok) { toast(await erroDaResposta(res, "Não foi possível enviar a logo. Tente de novo."), "erro"); return; }
      const d = await res.json(); setLogo(d.logo); setLogoEscolhida(null);
      toast(d.aviso ?? "Logo atualizada.", d.aviso ? "info" : undefined);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setUploadingLogo(false); }
  }

  async function removerLogo() {
    if (!(await confirmar({ titulo: "Excluir a logo?", mensagem: "Os documentos passam a sair sem a logomarca até outra ser enviada.", perigo: true, confirmarTexto: "Excluir" }))) return;
    try {
      const res = await fetch("/api/empresa/logo", { method: "DELETE" });
      // Recusado: a logo continua na tela e a pessoa fica sabendo por quê
      if (!res.ok) { toast(await erroDaResposta(res, "Não foi possível excluir a logo. Tente de novo."), "erro"); return; }
      setLogo(null);
      toast("Logo excluída.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }

  /**
   * "Buscar dados" (como no Conta Azul): a Receita devolve razão social, fantasia, CNAE, fundação, contato e endereço.
   * Razão social, CNAE e fundação são os oficiais; o resto só entra onde está em branco. Nada grava antes do Salvar.
   */
  async function buscarDadosDoCnpj() {
    const m = validarFormato("cnpj", emp.cnpj);
    if (m || !digitos(emp.cnpj ?? "")) { errosEmpresa.validar({ cnpj: m || "Informe o CNPJ." }); return; }
    setBuscandoCnpj(true);
    try {
      const res = await fetch(`/api/cnpj/${digitos(emp.cnpj)}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { errosEmpresa.validar({ cnpj: d.erro ?? "Não foi possível consultar o CNPJ. Tente de novo." }); return; }
      setEmp((e) => ({
        ...e, ...enderecoDaConsulta(d, e),
        nome: d.nome || e.nome, nomeFantasia: e.nomeFantasia || d.nomeFantasia || "",
        ...(podeFiscal && d.cnae && { cnaePrincipal: formatarCnae(d.cnae) }),
        dataFundacao: d.dataAbertura || e.dataFundacao, email: e.email || d.email || "", telefone: e.telefone || d.telefone || "",
      }));
      toast("Dados do CNPJ preenchidos. Confira e salve.");
    } catch { errosEmpresa.validar({ cnpj: "Sem conexão. Tente de novo." }); } finally { setBuscandoCnpj(false); }
  }

  /** O que a tela já sabe antes de mandar: razão social, e-mail e o formato do que foi trocado */
  function errosDaEmpresa(): ErrosDeCampo {
    const e: ErrosDeCampo = {};
    if (emp.nome.trim().length < 2) e.nome = "Informe a razão social (mín. 2 letras).";
    if (!(emp.email ?? "").trim()) e.email = "Informe o e-mail da empresa.";
    else { const m = validarFormato("email", emp.email); if (m) e.email = m; }
    // CNPJ: só o trocado (o antigo, mesmo inválido, continua salvando os outros campos — a regra do servidor)
    if (digitos(emp.cnpj ?? "") !== digitos(initialEmpresa.cnpj ?? "")) { const m = validarFormato("cnpj", emp.cnpj); if (m) e.cnpj = m; }
    if (!emp.vendeProduto && !emp.vendeServico) e.vendeProduto = "Marque Produto, Serviço ou os dois.";
    for (const [k, f] of [["telefone", "telefone"], ["celular", "telefone"], ["cep", "cep"]] as const) {
      const m = validarFormato(f, emp[k]); if (m) e[k] = m;
    }
    return e;
  }

  async function salvarEmpresa() {
    if (!errosEmpresa.validar(errosDaEmpresa())) return;
    setSalvandoEmpresa(true);
    try {
      // O regime só vai quando mudou: o resto do cadastro salva mesmo sem Financeiro › Fiscal
      const res = await gravarEmpresa(corpoDaEmpresa(emp));
      // O erro do servidor cai no campo certo (CNPJ inválido ou de outra empresa, RT, CNAE…)
      if (!res.ok) { errosEmpresa.erroDaApi(await res.json().catch(() => ({})), "Não foi possível salvar. Tente de novo."); return; }
      const { avisoRegime } = await res.json().catch(() => ({})) as { avisoRegime?: string };
      if (avisoRegime) toast(avisoRegime, "info", undefined, 9000);
      // O que o relatório e os Primeiros passos usam e ficou em branco: dito aqui, na hora de salvar
      const falta = [!emp.endereco.trim() && "endereço", !emp.cidade.trim() && "cidade"].filter(Boolean);
      if (falta.length || !avisoRegime) toast(falta.length ? `Dados salvos. Falta: ${falta.join(" e ")}.` : "Dados da empresa salvos.", falta.length ? "info" : undefined);
      marcarFormularioSalvo();
      router.refresh();
    } catch { errosEmpresa.definirGeral("Sem conexão. Tente de novo."); errosEmpresa.focar(); } finally { setSalvandoEmpresa(false); }
  }

  async function salvarConfig() {
    if (parte === "empresa") return;
    const garantia = cfg.garantiaServicoDias ?? GARANTIA_SERVICO_DIAS_PADRAO;
    if (parte === "os" && !errosConfig.validar({
      ...((garantia as unknown) === "" ? { garantiaServicoDias: "Informe os dias da garantia." }
        : garantia > GARANTIA_SERVICO_DIAS_MAX && { garantiaServicoDias: `No máximo ${GARANTIA_SERVICO_DIAS_MAX} dias.` }),
    })) return;
    setSalvandoConfig(true);
    try {
      const res = await gravarConfig(preferencias());
      if (!res.ok) { errosConfig.erroDaApi(await res.json().catch(() => ({})), "Não foi possível salvar. Tente de novo."); return; }
      toast(`${PREFERENCIAS[parte].titulo}: salvo.`);
      marcarFormularioSalvo();
      router.refresh();
    } catch { errosConfig.definirGeral("Sem conexão. Tente de novo."); errosConfig.focar(); } finally { setSalvandoConfig(false); }
  }

  return (
    <div ref={raizRef} className="space-y-8">
      {/* ========== DADOS DA EMPRESA ========== */}
      {parte === "empresa" && <ErrosDoFormulario valor={errosEmpresa}><div ref={errosEmpresa.ref} className="bg-white rounded-card border border-surface-border p-6 space-y-6" data-form-empresa>
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink">Dados da empresa</h2>
        </div>

        {/* No computador, o índice fica preso ao lado do formulário, como no Conta Azul; no celular, em cima */}
        <div className="lg:grid lg:grid-cols-[180px_minmax(0,1fr)] lg:gap-8 space-y-6 lg:space-y-0">
        <IndiceEmpresa />
        <div className="space-y-6 min-w-0">
        <ResumoDeErros />
        {!podeEditar && <SomenteLeitura />}
        <fieldset disabled={!podeEditar} className="space-y-6 min-w-0">

        {/* Logo */}
        <FormSection title="Logomarca">
          {/* A logo grava no Salvar do recorte: não arma o "Sair sem salvar?" */}
          <input ref={logoInputRef} type="file" accept="image/*" onChange={escolherLogo} className="hidden" data-sem-aviso />
          {/* Fora do espaçamento entre os blocos: a margem empurraria o fundo da janela */}
          <div className="contents"><RecortarLogo arquivo={logoEscolhida} salvando={uploadingLogo} onCancelar={() => setLogoEscolhida(null)} onSalvar={(f) => void gravarLogo(f)} /></div>
          {logo ? (
            <div className="flex items-center gap-4">
              <img src={logo} alt="Logo" className="w-20 h-20 object-contain rounded-lg border border-surface-border bg-white p-1" />
              {podeEditar && <div className="flex flex-col gap-1.5" data-acoes-logo>
                <Button type="button" variant="secondary" onClick={() => logoInputRef.current?.click()} loading={uploadingLogo} className="text-xs py-1 px-2.5 h-auto">
                  <Upload className="w-3 h-3" /> Trocar
                </Button>
                <Button type="button" variant="ghost" onClick={removerLogo} className="text-xs text-atrasado py-1 px-2.5 h-auto">
                  <Trash2 className="w-3 h-3" /> Excluir
                </Button>
              </div>}
            </div>
          ) : (
            <button type="button" onClick={() => logoInputRef.current?.click()}
              className="flex flex-col items-center justify-center w-24 h-24 border-2 border-dashed border-surface-border rounded-lg hover:border-frivo-400 transition-colors cursor-pointer">
              <ImageIcon className="w-6 h-6 text-ink-subtle" />
              <span className="text-xs text-ink-muted mt-1">Enviar logo</span>
            </button>
          )}
        </FormSection>

        <Ancora id="empresa-dados" />
        <FormSection title="Informações">
          {/* A ordem do Conta Azul: o CNPJ primeiro (com Buscar dados), depois os nomes, o CNAE, a fundação e o regime */}
          <FormGrid>
            <FormField label="CNPJ" name="cnpj" formato="cnpj">
              <div className="flex gap-2">
                <Input value={emp.cnpj} onChange={(e) => updateEmp("cnpj", e.target.value)} disabled={cnpjTravado} className="flex-1 min-w-0" />
                <Button type="button" variant="secondary" onClick={() => void buscarDadosDoCnpj()} loading={buscandoCnpj} className="shrink-0" data-buscar-cnpj>Consultar</Button>
              </div>
            </FormField>
          </FormGrid>
          {cnpjTravado && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2" data-cnpj-travado>{AVISO_CNPJ_TRAVADO}</p>}
          <FormGrid>
            <FormField label="Razão social" name="nome" required>
              <Input caixa="nome" value={emp.nome} onChange={(e) => updateEmp("nome", e.target.value)} />
            </FormField>
            <FormField label="Nome fantasia" name="nomeFantasia">
              <Input caixa="nome" value={emp.nomeFantasia} onChange={(e) => updateEmp("nomeFantasia", e.target.value)} />
            </FormField>
          </FormGrid>
          <FormGrid>
            <FormField
              label="CNAE principal" name="cnaePrincipal"
              dica="Usado na NFS-e dos serviços que não têm CNAE próprio. Formato: 0000-0/00."
              hint={podeFiscal ? undefined : "Somente leitura: requer a permissão Financeiro › Fiscal."}
            >
              <CampoCnae value={emp.cnaePrincipal} onChange={(v) => updateEmp("cnaePrincipal", v)} disabled={!podeFiscal || !podeEditar} />
            </FormField>
            <FormField label="Data de fundação" name="dataFundacao" valor={emp.dataFundacao}>
              <InputData value={emp.dataFundacao} onChange={(iso) => updateEmp("dataFundacao", iso)} disabled={!podeEditar} />
            </FormField>
          </FormGrid>
          <FormGrid>
            {/* O mesmo dado dos Dados fiscais, gravado pela mesma rotina: vale para as notas */}
            <FormField label="Regime de tributação" name="regimeTributario" dica="O mesmo dos Dados fiscais: vale para as notas emitidas."
              hint={podeFiscal ? undefined : "Somente leitura: requer a permissão Financeiro › Fiscal."}>
              {podeRegime && podeEditar
                ? <CampoRegimeTributario value={emp.regimeTributario} onChange={(v) => updateEmp("regimeTributario", v)} />
                : <p className={`min-h-[42px] flex items-center text-sm ${regimeTributario ? "text-ink" : "text-ink-subtle"}`} data-regime-tributario>{regimeTributario ? LABEL_REGIME[regimeTributario as Regime] ?? regimeTributario : "Não informado"}</p>}
            </FormField>
            <FormField label="E-mail" name="email" formato="email" required>
              <Input value={emp.email} onChange={(e) => updateEmp("email", e.target.value)} type="email" />
            </FormField>
          </FormGrid>
          {/* Como no Conta Azul: Produto mostra a inscrição estadual, e Serviço, a municipal */}
          <FormField label="Minha empresa vende" dica="Produto mostra a inscrição estadual, e Serviço, a municipal, aqui e no cabeçalho dos documentos. Não muda as notas fiscais nem o menu." name="vendeProduto" valor={`${emp.vendeProduto}|${emp.vendeServico}`}>
            <div className="flex flex-wrap gap-x-6 min-h-[42px] items-center" data-empresa-vende>
              {([["vendeProduto", "Produto"], ["vendeServico", "Serviço"]] as const).map(([k, rotulo]) => (
                <label key={k} className="inline-flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" className="w-4 h-4 accent-acento" checked={emp[k]} onChange={(e) => updateEmp(k, e.target.checked)} data-vende={k} />{rotulo}
                </label>
              ))}
            </div>
          </FormField>
          {(emp.vendeProduto || emp.vendeServico) && <div data-campos-timbre>
            <FormGrid>
              {emp.vendeProduto && <FormField label="Inscrição estadual" name="inscricaoEstadual" dica="Impressa no cabeçalho do orçamento. Em branco, não é exibida.">
                <CampoInscricaoEstadual value={emp.inscricaoEstadual} onChange={(v) => updateEmp("inscricaoEstadual", v)} />
              </FormField>}
              {/* CF-08 (Edione, 17/12): a inscrição municipal se edita só em Dados fiscais; aqui ela só aparece */}
              {emp.vendeServico && <FormField label="Inscrição municipal" dica="Impressa no cabeçalho do orçamento. Em branco, não é exibida.">
                <p className="min-h-[42px] flex items-center gap-3 flex-wrap text-sm" data-inscricao-municipal>
                  <span className={initialEmpresa.inscricaoMunicipal ? "text-ink" : "text-ink-subtle"}>{initialEmpresa.inscricaoMunicipal || "Não informada"}</span>
                  {podeFiscal && <Link href={hrefSecaoConfig("dados-fiscais")} className="font-medium text-primary-600 hover:text-primary-700" data-editar-inscricao-municipal>Editar em Dados fiscais</Link>}
                </p>
              </FormField>}
            </FormGrid>
          </div>}
          <FormGrid>
            <FormField label="Registro no CREA" name="registroCrea" dica="O registro da empresa, impresso no cabeçalho do orçamento. Em branco, não é exibido.">
              <Input value={emp.registroCrea} onChange={(e) => updateEmp("registroCrea", e.target.value)} maxLength={40} placeholder="CREA 12345/D-GO" />
            </FormField>
          </FormGrid>
          <FormGrid cols={3}>
            <FormField label="Telefone" name="telefone" formato="telefone">
              <PhoneInput value={emp.telefone} onChange={(e: any) => updateEmp("telefone", e.target.value)} placeholder="(00) 0000-0000" />
            </FormField>
            <FormField label="Celular" name="celular" formato="telefone">
              <Input value={emp.celular} onChange={(e) => updateEmp("celular", e.target.value)} />
            </FormField>
            <FormField label="Site" name="site">
              <Input value={emp.site} onChange={(e) => updateEmp("site", e.target.value)} placeholder="https://…" />
            </FormField>
          </FormGrid>
        </FormSection>

        <Ancora id="empresa-endereco" />
        <FormSection title="Endereço" dica="Usado no cálculo da distância até os clientes e na busca do município da NFS-e.">
          <CampoCep nome="cep" valor={emp.cep} onValor={(v) => updateEmp("cep", v)}
            onEndereco={(d) => setEmp((e) => ({ ...e, ...enderecoDoCep(e, d, { logradouro: "endereco", bairro: "bairro", cidade: "cidade", estado: "estado" }) }))} />
          <FormField label="Logradouro" name="endereco" valor={emp.endereco}>
            <EnderecoAutocomplete value={emp.endereco} onChange={(v) => updateEmp("endereco", v)} onSelect={handleEnderecoSelect} placeholder="Digite para buscar o endereço" />
          </FormField>
          <FormGrid cols={3}>
            <FormField label="Número"><Input value={emp.numero} onChange={(e) => updateEmp("numero", e.target.value)} /></FormField>
            <FormField label="Complemento" className="sm:col-span-2"><Input caixa="endereco" value={emp.complemento} onChange={(e) => updateEmp("complemento", e.target.value)} /></FormField>
          </FormGrid>
          <FormGrid cols={3}>
            <FormField label="Bairro"><Input caixa="endereco" value={emp.bairro} onChange={(e) => updateEmp("bairro", e.target.value)} /></FormField>
            {/* A cidade sai da lista nacional de municípios (IBGE), já com a grafia oficial; escolher sem UF preenche a UF também */}
            <FormField label="Cidade">
              <CampoMunicipio cidade={emp.cidade} uf={emp.estado} onChange={({ cidade, uf }) => setEmp((e) => ({ ...e, cidade, estado: uf }))} />
            </FormField>
            <FormField label="Estado" name="estado">
              <Select value={emp.estado} onChange={(e) => updateEmp("estado", e.target.value)} placeholder="UF">
                {ESTADOS_BR.map((uf) => (<option key={uf} value={uf}>{uf}</option>))}
              </Select>
            </FormField>
          </FormGrid>

          {emp.endereco && emp.cidade && emp.estado && (
            <MapaEndereco logradouro={emp.endereco} numero={emp.numero} cidade={emp.cidade} estado={emp.estado} posicao={{ lat: emp.latitude, lng: emp.longitude }} problema={semPosicao} />
          )}
          {emp.latitude && emp.longitude && (
            <p className="text-xs text-ink-muted">Coordenadas: {emp.latitude.toFixed(6)}, {emp.longitude.toFixed(6)}</p>
          )}
        </FormSection>

        <Ancora id="empresa-banco" />
        <FormSection title="Dados bancários" dica="Exibidos no orçamento enviado ao cliente (link e impressão). Campos em branco não são exibidos.">
          <FormGrid cols={3}>
            <FormField label="Banco"><Input value={emp.bancoNome} onChange={(e) => updateEmp("bancoNome", e.target.value)} placeholder="Ex.: Banco Inter (077)" maxLength={80} /></FormField>
            <FormField label="Agência"><Input value={emp.bancoAgencia} onChange={(e) => updateEmp("bancoAgencia", e.target.value)} placeholder="0001" maxLength={20} /></FormField>
            <FormField label="Conta"><Input value={emp.bancoConta} onChange={(e) => updateEmp("bancoConta", e.target.value)} placeholder="12345-6" maxLength={30} /></FormField>
          </FormGrid>
          <FormGrid cols={3}>
            <FormField label="Tipo de conta">
              <Select value={emp.bancoTipoConta} onChange={(e) => updateEmp("bancoTipoConta", e.target.value)} placeholder="—">
                {["Corrente", "Poupança", "Pagamento"].map((t) => (<option key={t} value={t}>{t}</option>))}
              </Select>
            </FormField>
            <FormField label="Titular" dica="Em branco, é exibida a razão social." className="sm:col-span-2"><Input caixa="nome" value={emp.bancoTitular} onChange={(e) => updateEmp("bancoTitular", e.target.value)} maxLength={120} /></FormField>
          </FormGrid>
          <FormField label="Chave PIX"><Input ref={campoPix} value={emp.pixChave} onChange={(e) => updateEmp("pixChave", e.target.value)} placeholder="CNPJ, e-mail, telefone ou chave aleatória" maxLength={120} className="max-w-md" /></FormField>
        </FormSection>

        </fieldset>

        {podeEditar && (
          <div className="flex justify-end py-3 -mx-6 px-6 border-t border-surface-linha sticky -bottom-5 z-20 bg-white" data-rodape-empresa>
            <Button type="button" variant="secondary" className="mr-auto" disabled={salvandoEmpresa} data-cancelar-empresa
              onClick={() => { setEmp(gravados()); errosEmpresa.limparTudo(); marcarFormularioSalvo(); }}>Cancelar</Button>
            <Button onClick={salvarEmpresa} loading={salvandoEmpresa} data-salvar-empresa>Salvar dados da empresa</Button>
          </div>
        )}

        {/* A lista grava cada ação na hora (fora do "Salvar dados da empresa") */}
        <Ancora id="empresa-rt" />
        <FormSection title="Responsáveis técnicos" dica={DICA_RTS}>
          <ResponsaveisTecnicos inicial={tecnicosRt} podeEditar={permissoes.pode("equipes", "gerenciar")} podePrincipal={podeEditar} />
        </FormSection>
        </div>
        </div>
      </div></ErrosDoFormulario>}

      {/* ========== PREFERÊNCIAS, POR ASSUNTO ========== */}
      {parte !== "empresa" && <ErrosDoFormulario valor={errosConfig}><div id="preferencias" data-parte={parte} ref={errosConfig.ref} className="bg-white rounded-card border border-surface-border p-6 space-y-8 scroll-mt-20">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink">{PREFERENCIAS[parte].titulo}</h2>
        </div>

        <ResumoDeErros />
        {!podeEditar && <SomenteLeitura />}
        <fieldset disabled={!podeEditar} className="space-y-8 min-w-0">

        {parte === "clientes" && <>
        <ToggleGroup title="Campos obrigatórios">
          <ToggleSwitch label="E-mail obrigatório" dica={DICA_OBRIGATORIO} checked={cfg.clienteEmailObrigatorio} onChange={() => toggleCfg("clienteEmailObrigatorio")} />
          <ToggleSwitch label="Celular (WhatsApp) obrigatório" dica={DICA_OBRIGATORIO} checked={cfg.clienteWhatsappObrigatorio} onChange={() => toggleCfg("clienteWhatsappObrigatorio")} />
          <ToggleSwitch label="Telefone obrigatório" dica={DICA_OBRIGATORIO} checked={cfg.clienteTelefoneObrigatorio} onChange={() => toggleCfg("clienteTelefoneObrigatorio")} />
          <ToggleSwitch label="CEP obrigatório" dica={DICA_OBRIGATORIO} checked={cfg.clienteCepObrigatorio} onChange={() => toggleCfg("clienteCepObrigatorio")} />
          <ToggleSwitch label="Exigir pelo menos um endereço no cadastro de cliente" dica="O cadastro não é salvo sem ao menos um endereço." checked={cfg.clienteExigirUnidade} onChange={() => toggleCfg("clienteExigirUnidade")} />
        </ToggleGroup>
        </>}

        {parte === "os" && <>
        <ToggleGroup>
          {/* A19: o mesmo estado do app nas telas do escritório */}
          <div data-cfg-andamento-ao-vivo>
            <ToggleSwitch label="Mostrar o andamento ao vivo" dica={DICA_ANDAMENTO_AO_VIVO} checked={cfg.osAndamentoAoVivo} onChange={() => toggleCfg("osAndamentoAoVivo")} />
          </div>
          <ToggleSwitch label="Pedir avaliação do cliente" dica="No aceite da OS, o cliente dá de 1 a 5 estrelas e um comentário, se quiser. Nunca trava a confirmação."
            checked={cfg.aceitePedirAvaliacao} onChange={() => toggleCfg("aceitePedirAvaliacao")} />
          <ToggleSwitch label="Exigir prestação de contas de material para concluir a OS" dica="Ligado: a OS só conclui depois que o consumo de todo material separado foi informado (aba Movimentações). O Faturar também espera a devolução da sobra. Desligado: a OS mostra o que falta, mas não trava." checked={cfg.osExigirPrestacaoMaterial} onChange={() => toggleCfg("osExigirPrestacaoMaterial")} />
          <div data-cfg-previsto-orcamento>
            <ToggleSwitch label="Preencher os equipamentos previstos pelo orçamento" dica={DICA_PREVISTO_ORCAMENTO}
              checked={cfg.osPrevistoDoOrcamento} onChange={() => toggleCfg("osPrevistoDoOrcamento")} />
          </div>
          {/* Lote 8: o prazo da garantia do serviço (a OS de garantia não cobra; fora do prazo, cobra) */}
          <div className="max-w-xs pt-2" data-cfg-garantia-servico>
            <FormField label="Garantia do serviço (dias)" name="garantiaServicoDias"
              dica="Conta do dia em que a OS foi concluída. Se o defeito voltar dentro do prazo, a nova OS pode ser aberta como garantia, sem cobrar. Fora do prazo, a OS é cobrada. A preventiva e o retorno em garantia não renovam o prazo. 0 = garantia só no dia da conclusão."
              hint="Ao mudar, a garantia das OS já concluídas é recalculada.">
              <Input inputMode="numeric" maxLength={5} value={String(cfg.garantiaServicoDias ?? GARANTIA_SERVICO_DIAS_PADRAO)}
                onChange={(e) => { const n = e.target.value.replace(/\D/g, ""); setCfg((c) => ({ ...c, garantiaServicoDias: (n === "" ? "" : Number(n)) as unknown as number })); }} />
            </FormField>
          </div>
        </ToggleGroup>
        </>}

        {/* A17: a conferência do material do campo e o estoque do veículo */}
        {parte === "materiais" && <>
        <ToggleGroup>
          <div data-cfg-conferir-materiais>
            <ToggleSwitch label="Conferir materiais das OS concluídas" dica="Ligado: a OS concluída passa pela conferência de quem tem a permissão Conferir materiais antes de ser faturada (a etapa Conferida na trilha da OS, com os destaques no painel Conferir de cada OS, e o filtro rápido OS a conferir na lista de OS). Desligado: a OS concluída vai direto para faturar."
              checked={cfg.conferirMateriais} onChange={() => toggleCfg("conferirMateriais")} />
          </div>
          {/* Ficha da OS, parte 5 (lib/os/conferencia): quais OS passam pela conferência e se o Faturar espera */}
          {cfg.conferirMateriais && (
            <FormField label="Quais OS passam pela conferência" name="conferenciaQuais" className="max-w-md"
              dica="Todas: toda OS concluída com algo a cobrar (itens, material do campo ou adicional a cobrar) entra na fila, a partir de quando esta opção foi escolhida, mais as com destaque. Só com destaque: só as com material fora do previsto, sem material num tipo que usa ou estoque negativo.">
              <Select value={cfg.conferenciaQuais ?? "TODAS"} data-campo="conferenciaQuais"
                onChange={(e) => setCfg((c) => ({ ...c, conferenciaQuais: e.target.value }))}>
                {QUAIS_CONFERIR.map((q) => <option key={q} value={q}>{ROTULO_QUAIS_CONFERIR[q]}</option>)}
              </Select>
            </FormField>
          )}
          {cfg.conferirMateriais && (
            <div data-cfg-faturar-espera-conferencia>
              <ToggleSwitch label="Faturar espera a conferência" dica="Ligado: o Faturar espera a conferência da OS. Desligado: a conferência pode vir depois."
                checked={cfg.faturarEsperaConferencia ?? true} onChange={() => toggleCfg("faturarEsperaConferencia")} />
            </div>
          )}
          {cfg.conferirMateriais && (
            <FormField label="Destacar quando o lançado passar do previsto em (%)" name="materiaisToleranciaPct" className="max-w-xs"
              dica="O previsto vem do material do serviço (por OS ou por equipamento). Ex.: 50 = destaca o lançado 50% acima ou abaixo do previsto.">
              <Input inputMode="numeric" value={String(cfg.materiaisToleranciaPct ?? "")} className="max-w-[140px]" data-campo="materiaisToleranciaPct"
                onChange={(e) => { const s = e.target.value.replace(/\D/g, ""); setCfg((c) => ({ ...c, materiaisToleranciaPct: (s === "" ? "" : Number(s)) as unknown as number })); }} />
            </FormField>
          )}
          <div data-cfg-estoque-veiculo>
            <ToggleSwitch label="Controlar estoque do veículo" dica="Ligue antes do primeiro inventário dos veículos: só com ele ligado o veículo aparece em Novo inventário. Ligado: o app mostra o saldo do veículo e avisa quando vai faltar. O “Carregado” do O que levar passa do estoque da empresa para o veículo. Cada contagem compara com o saldo do próprio local (almoxarifado: empresa menos veículos). Desligado: o uso no app baixa do estoque principal, sem saldo nem aviso no app."
              checked={cfg.controlarEstoqueVeiculo} onChange={() => toggleCfg("controlarEstoqueVeiculo")} />
          </div>
          <div data-cfg-bloquear-negativo>
            <ToggleSwitch label="Bloquear saída sem estoque" dica="Ligado: a separação de material para a OS e a saída manual são recusadas quando deixariam o saldo negativo. Também vale para a devolução ao fornecedor e a exclusão da compra. O técnico em campo não trava. Desligado: o saldo pode ficar negativo, com aviso."
              checked={cfg.bloquearEstoqueNegativo ?? false} onChange={() => toggleCfg("bloquearEstoqueNegativo")} />
          </div>
          <div data-cfg-aprovar-inventario>
            <ToggleSwitch label="Inventário com aprovação de outra pessoa" dica="Ligado: concluir o inventário deixa o ajuste à espera de quem tem Estoque › Aprovar contagem. Desligado: concluir já ajusta o saldo."
              checked={cfg.aprovarInventario ?? false} onChange={() => toggleCfg("aprovarInventario")} />
          </div>
        </ToggleGroup>
        </>}

        </fieldset>

        {podeEditar && (
          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-linha">
            <VoltarAoPadrao aplicar={() => setCfg((c) => ({ ...c, ...PREFERENCIAS[parte].padrao }))} />
            <Button onClick={salvarConfig} loading={salvandoConfig} data-salvar-preferencias>Salvar</Button>
          </div>
        )}
      </div></ErrosDoFormulario>}
    </div>
  );
}
