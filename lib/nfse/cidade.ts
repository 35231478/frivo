/**
 * PASSO A PASSO DA CIDADE (22/12) — o que a prefeitura da empresa pede para emitir a NFS-e, lido do emissor (PlugNotas,
 * GET /nfse/cidades/{ibge}: padrão nacional, login, senha, token, certificado, integração por arquivo, interrupção), e
 * conferido com o que a empresa já informou em Dados fiscais. Puro: a tela e os testes usam o mesmo cálculo.
 */
import { plural } from "@/lib/texto/plural";

/** O que interessa da resposta do emissor (o resto é ignorado) */
export interface CidadeEmissor {
  id?: number | string;
  nome?: string;
  uf?: string;
  padrao?: string;
  padraoNacional?: { producao?: boolean; homologacao?: boolean; certificado?: boolean } | null;
  certificado?: boolean;
  login?: boolean;
  senha?: boolean;
  token?: boolean;
  webservice?: boolean;
  upload?: boolean;
  cancelamento?: boolean;
  processamentoInterrompido?: boolean;
  motivoInterrupcao?: string;
  detalhes?: string;
}

/** O que a empresa já tem (nunca os valores: só se existem) */
export interface SituacaoDaEmpresa {
  inscricaoMunicipal: boolean;
  certificado: boolean;
  /** Certificado vencido conta como falta */
  certificadoVencido?: boolean;
  prefeituraLogin: boolean;
  prefeituraSenha: boolean;
  ambiente: "HOMOLOGACAO" | "PRODUCAO";
}

export type EstadoPasso = "feito" | "falta" | "aviso" | "info";
export interface PassoCidade { id: string; estado: EstadoPasso; titulo: string; texto: string }

export interface PassoAPassoCidade {
  /** NACIONAL = emissor nacional (Sistema Nacional NFS-e); MUNICIPAL = sistema da prefeitura; null = cidade não atendida */
  via: "NACIONAL" | "MUNICIPAL" | null;
  rotuloVia: string;
  passos: PassoCidade[];
  /** Tudo o que a cidade pede está informado (os avisos não contam) */
  completo: boolean;
}

const limparTexto = (t: string | undefined | null) => (t ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 600);

/** O ambiente escolhido está disponível no emissor nacional desta cidade? */
const nacionalNoAmbiente = (c: CidadeEmissor, ambiente: SituacaoDaEmpresa["ambiente"]) =>
  ambiente === "PRODUCAO" ? c.padraoNacional?.producao === true : c.padraoNacional?.homologacao === true || c.padraoNacional?.producao === true;

/**
 * Monta o passo a passo. `cidade` nulo = o emissor não atende o município (404): não há como emitir por ele.
 */
export function passoAPassoDaCidade(cidade: CidadeEmissor | null, e: SituacaoDaEmpresa, nomeDaCidade?: string | null): PassoAPassoCidade {
  const nome = cidade?.nome ? `${cidade.nome}${cidade.uf ? `/${cidade.uf}` : ""}` : nomeDaCidade || "a cidade";
  if (!cidade) {
    return {
      via: null, rotuloVia: "Cidade não atendida", completo: false,
      passos: [{ id: "atendida", estado: "falta", titulo: "Cidade atendida pelo emissor", texto: `O emissor de NFS-e ainda não atende ${nome}. Confira o código IBGE; se estiver certo, fale com o suporte do Frivo.` }],
    };
  }
  const passos: PassoCidade[] = [];
  const nacional = nacionalNoAmbiente(cidade, e.ambiente);
  passos.push({ id: "atendida", estado: "feito", titulo: "Cidade atendida pelo emissor", texto: nacional
    ? `${nome} emite pelo Padrão Nacional (Sistema Nacional NFS-e).`
    : `${nome} emite pelo sistema da prefeitura${cidade.padrao ? ` (padrão ${cidade.padrao})` : ""}.` });

  passos.push(e.inscricaoMunicipal
    ? { id: "im", estado: "feito", titulo: "Inscrição municipal", texto: "Informada em Tributação." }
    : { id: "im", estado: "falta", titulo: "Inscrição municipal", texto: "Informe a inscrição municipal da empresa em Tributação (está no alvará ou no portal da prefeitura)." });

  // Certificado: o nacional pede por padrão; no municipal, quando a cidade autentica por certificado
  const pedeCertificado = nacional ? cidade.padraoNacional?.certificado !== false : cidade.certificado === true;
  const temCertificado = e.certificado && !e.certificadoVencido;
  if (pedeCertificado || e.certificado) {
    passos.push(temCertificado
      ? { id: "certificado", estado: "feito", titulo: "Certificado digital A1", texto: "Enviado ao emissor e dentro da validade." }
      : { id: "certificado", estado: pedeCertificado ? "falta" : "aviso", titulo: "Certificado digital A1",
          texto: e.certificadoVencido ? "O certificado venceu: envie o novo em Certificado digital A1." : "Envie o arquivo .pfx ou .p12 e a senha em Certificado digital A1." });
  }

  if (nacional) {
    passos.push({ id: "prefeitura", estado: "info", titulo: "Login da prefeitura", texto: "Não é preciso: no Padrão Nacional a autenticação é pelo certificado." });
  } else {
    if (cidade.login) {
      passos.push(e.prefeituraLogin
        ? { id: "login", estado: "feito", titulo: "Login do portal da prefeitura", texto: "Armazenado em Autenticação na prefeitura." }
        : { id: "login", estado: "falta", titulo: "Login do portal da prefeitura", texto: "A prefeitura pede o login do portal de NFS-e: informe em Autenticação na prefeitura." });
    }
    if (cidade.senha || cidade.token) {
      const oQue = cidade.token ? "o token gerado no portal da prefeitura (vai no campo Senha)" : "a senha do portal de NFS-e";
      passos.push(e.prefeituraSenha
        ? { id: "senha", estado: "feito", titulo: cidade.token ? "Token da prefeitura" : "Senha do portal da prefeitura", texto: "Armazenada em Autenticação na prefeitura." }
        : { id: "senha", estado: "falta", titulo: cidade.token ? "Token da prefeitura" : "Senha do portal da prefeitura", texto: `A prefeitura pede ${oQue}: informe em Autenticação na prefeitura.` });
    }
    if (!cidade.login && !cidade.senha && !cidade.token) {
      passos.push({ id: "prefeitura", estado: "info", titulo: "Login da prefeitura", texto: "Esta cidade não pede login nem senha do portal." });
    }
    if (cidade.upload === true || cidade.webservice === false) {
      passos.push({ id: "upload", estado: "aviso", titulo: "Integração por arquivo", texto: "A prefeitura não tem envio automático: a nota sai por troca de arquivos e pode levar mais tempo para ser autorizada." });
    }
    if (cidade.processamentoInterrompido) {
      passos.push({ id: "interrompida", estado: "aviso", titulo: "Emissão interrompida pela prefeitura", texto: `No momento a prefeitura não está recebendo notas${cidade.motivoInterrupcao ? `: ${limparTexto(cidade.motivoInterrupcao)}` : ""}. As notas voltam a sair quando ela normalizar.` });
    }
    if (cidade.cancelamento === false) {
      passos.push({ id: "cancelamento", estado: "info", titulo: "Cancelamento", texto: "Esta prefeitura não permite cancelar pelo emissor: o cancelamento é feito no portal dela." });
    }
  }
  if (e.ambiente === "PRODUCAO" && !nacional && cidade.padraoNacional?.homologacao && !cidade.padraoNacional?.producao) {
    passos.push({ id: "nacional-em-teste", estado: "info", titulo: "Padrão Nacional em testes", texto: "A cidade já testa o Padrão Nacional, mas produção ainda é pelo sistema da prefeitura." });
  }
  const detalhes = limparTexto(cidade.detalhes);
  if (detalhes) passos.push({ id: "detalhes", estado: "info", titulo: "Observação da prefeitura", texto: detalhes });

  return {
    via: nacional ? "NACIONAL" : "MUNICIPAL",
    rotuloVia: nacional ? "Padrão Nacional" : `Sistema da prefeitura${cidade.padrao ? ` (${cidade.padrao})` : ""}`,
    passos,
    completo: !passos.some((p) => p.estado === "falta"),
  };
}

// ── Blocos de notas (22/12, como em Configurações › Notas fiscais do Conta Azul): uma linha por função, com o
// status (Configurado, Desconfigurado, Recusado...) e o botão que leva a corrigir. Só leitura do que já está guardado.

export type EstadoLinha = "CONFIGURADO" | "DESCONFIGURADO" | "RECUSADO" | "VENCIDO" | "VENCENDO" | "EM_TESTE";
export const ROTULO_ESTADO_LINHA: Record<EstadoLinha, string> = {
  CONFIGURADO: "Configurado", DESCONFIGURADO: "Desconfigurado", RECUSADO: "Recusado", VENCIDO: "Vencido", VENCENDO: "Vence em breve", EM_TESTE: "Em teste",
};
export interface LinhaNota { id: string; titulo: string; estado: EstadoLinha; detalhe: string | null; acao: string | null; href: string }
export interface BlocoNota { tipo: "NFSE" | "NFE"; titulo: string; linhas: LinhaNota[] }
export interface AlertaNota { id: string; tom: "erro" | "atencao"; titulo: string; texto: string; acao: string; href: string }

export interface EntradaBlocos {
  emitente: { status: "NAO_CONFIGURADO" | "PENDENTE" | "ATIVO" | "ERRO"; pendencias: string[]; ultimoErro?: string | null };
  certificado: { validoAte: string | null; dias: number | null; vencido: boolean; vencendo: boolean } | null;
  aviso: { ativo: boolean; registradoEm: string | null; erro: string | null; desatualizado: boolean };
  nfe: { inscricaoEstadual: boolean; naturezas: number; regras: number; produtosSemNcm: number };
  hrefNfe: string;
  /** A busca automática das NFS-e recebidas (Financeiro › Notas recebidas). Ausente = a linha não aparece */
  busca?: { ativa: boolean; ultimaEm: string | null; erro: string | null; nfeLigada: boolean };
  hrefBusca?: string;
  /** A central das NF-e emitidas */
  hrefNotasNfe?: string;
}

const dataBr = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "");

export function blocosDasNotas(e: EntradaBlocos): { alertas: AlertaNota[]; blocos: BlocoNota[] } {
  const em = e.emitente;
  const emissao: LinhaNota = em.status === "ATIVO"
    ? { id: "emissao-nfse", titulo: "Emissão de NFS-e", estado: "CONFIGURADO", detalhe: null, acao: "Editar", href: "#emitente-nfse" }
    : em.status === "ERRO"
      ? { id: "emissao-nfse", titulo: "Emissão de NFS-e", estado: "RECUSADO", detalhe: em.ultimoErro?.trim() || "O emissor recusou o cadastro.", acao: "Corrigir", href: "#emitente-nfse" }
      : { id: "emissao-nfse", titulo: "Emissão de NFS-e", estado: "DESCONFIGURADO", detalhe: em.pendencias.length ? `Falta: ${em.pendencias.join("; ")}.` : null, acao: em.status === "PENDENTE" ? "Reconfigurar" : "Configurar", href: "#emitente-nfse" };

  const c = e.certificado;
  const cert: LinhaNota = !c
    ? { id: "certificado", titulo: "Certificado digital A1", estado: "DESCONFIGURADO", detalhe: "Nenhum certificado enviado.", acao: "Enviar certificado", href: "#certificado-a1" }
    : c.vencido
      ? { id: "certificado", titulo: "Certificado digital A1", estado: "VENCIDO", detalhe: `Venceu em ${dataBr(c.validoAte)}.`, acao: "Atualizar certificado", href: "#certificado-a1" }
      : c.vencendo
        ? { id: "certificado", titulo: "Certificado digital A1", estado: "VENCENDO", detalhe: `Vence em ${dataBr(c.validoAte)}${c.dias != null ? ` (${plural(c.dias, "dia", "dias")})` : ""}.`, acao: "Atualizar certificado", href: "#certificado-a1" }
        : { id: "certificado", titulo: "Certificado digital A1", estado: "CONFIGURADO", detalhe: c.validoAte ? `Válido até ${dataBr(c.validoAte)}.` : null, acao: null, href: "#certificado-a1" };

  const a = e.aviso;
  const aviso: LinhaNota = a.ativo && a.erro
    ? { id: "aviso", titulo: "Aviso automático do emissor", estado: "RECUSADO", detalhe: a.erro, acao: "Corrigir", href: "#aviso-emissor" }
    : a.ativo && a.desatualizado
      ? { id: "aviso", titulo: "Aviso automático do emissor", estado: "DESCONFIGURADO", detalhe: "O ambiente mudou: gere o endereço de novo.", acao: "Reconfigurar", href: "#aviso-emissor" }
      : a.ativo
        ? { id: "aviso", titulo: "Aviso automático do emissor", estado: "CONFIGURADO", detalhe: a.registradoEm ? `Ligado desde ${dataBr(a.registradoEm)}.` : null, acao: null, href: "#aviso-emissor" }
        : { id: "aviso", titulo: "Aviso automático do emissor", estado: "DESCONFIGURADO", detalhe: "A situação das notas só atualiza ao abrir cada uma.", acao: "Configurar", href: "#aviso-emissor" };

  // Busca automática (22/12, como no CA): a mesma situação da tela Notas recebidas; problema de certificado leva ao certificado
  const b = e.busca;
  const hrefBusca = e.hrefBusca ?? "/financeiro/notas-recebidas";
  const certTravaBusca = !!b?.ativa && (!c || c.vencido || /certificad/i.test(b.erro ?? ""));
  const busca: LinhaNota | null = !b ? null
    : !b.ativa
      ? { id: "busca-nfse", titulo: "Busca automática de NFS-e", estado: "DESCONFIGURADO", detalhe: "As NFS-e emitidas para a empresa não entram sozinhas em Notas de compras.", acao: "Configurar", href: hrefBusca }
      : certTravaBusca
        ? { id: "busca-nfse", titulo: "Busca automática de NFS-e", estado: "RECUSADO", detalhe: b.erro?.trim() || (c?.vencido ? `Certificado A1 vencido em ${dataBr(c.validoAte)}.` : "Nenhum certificado A1 enviado."), acao: "Corrigir", href: "#certificado-a1" }
        : b.erro
          ? { id: "busca-nfse", titulo: "Busca automática de NFS-e", estado: "RECUSADO", detalhe: b.erro.trim(), acao: "Corrigir", href: hrefBusca }
          : { id: "busca-nfse", titulo: "Busca automática de NFS-e", estado: "CONFIGURADO", detalhe: b.ultimaEm ? `Última busca em ${dataBr(b.ultimaEm)}.` : "Ligada; a primeira busca sai na próxima atualização.", acao: "Ver notas", href: hrefBusca };
  // A mesma busca traz as NF-e de produto; o emissor pode recusar só a NF-e, e a busca seguinte tenta de novo
  const buscaNfe: LinhaNota | null = !b || !busca ? null
    : !b.ativa
      ? { ...busca, id: "busca-nfe", titulo: "Busca automática de NF-e", detalhe: "As NF-e emitidas para a empresa não entram sozinhas em Notas de compras." }
      : busca.estado === "CONFIGURADO" && !b.nfeLigada
        ? { id: "busca-nfe", titulo: "Busca automática de NF-e", estado: "DESCONFIGURADO", detalhe: "O emissor ainda não ligou a busca de NF-e; a próxima atualização tenta de novo.", acao: "Ver notas", href: hrefBusca }
        : { ...busca, id: "busca-nfe", titulo: "Busca automática de NF-e" };

  const n = e.nfe;
  const faltasRegras = [
    !n.inscricaoEstadual && "inscrição estadual (em Dados da empresa)", !n.naturezas && "natureza de operação", !n.regras && "regra fiscal",
    n.produtosSemNcm > 0 && `NCM em ${n.produtosSemNcm} ${n.produtosSemNcm === 1 ? "produto" : "produtos"}`,
  ].filter(Boolean) as string[];
  const regras: LinhaNota = faltasRegras.length
    ? { id: "regras-nfe", titulo: "Regras de impostos da NF-e", estado: "DESCONFIGURADO", detalhe: `Falta: ${faltasRegras.join("; ")}.`, acao: "Configurar", href: e.hrefNfe }
    : { id: "regras-nfe", titulo: "Regras de impostos da NF-e", estado: "CONFIGURADO", detalhe: `${n.naturezas} ${n.naturezas === 1 ? "natureza" : "naturezas"} e ${n.regras} ${n.regras === 1 ? "regra" : "regras"}.`, acao: "Editar", href: e.hrefNfe };
  const emissaoNfe: LinhaNota = { id: "emissao-nfe", titulo: "Emissão de NF-e", estado: "EM_TESTE", detalhe: "Só em homologação: a nota sai sem valor fiscal.", acao: "Ver notas", href: e.hrefNotasNfe ?? "/financeiro/notas-fiscais?tipo=nfe" };

  const alertas: AlertaNota[] = [];
  if (c?.vencido) alertas.push({ id: "certificado-vencido", tom: "erro", titulo: "Seu certificado A1 está vencido", texto: "Envie um certificado novo para continuar emitindo NFS-e.", acao: "Atualizar certificado", href: "#certificado-a1" });
  else if (c?.vencendo) alertas.push({ id: "certificado-vencendo", tom: "atencao", titulo: "Seu certificado A1 vence em breve", texto: `Vence em ${dataBr(c.validoAte)}. Envie o novo antes para não parar a emissão.`, acao: "Atualizar certificado", href: "#certificado-a1" });
  if (certTravaBusca) alertas.push({ id: "busca-parou", tom: "erro", titulo: "A busca automática de NFS-e parou: há um problema no certificado digital", texto: "As notas recebidas deixam de entrar até um certificado A1 válido ser enviado.", acao: "Atualizar certificado", href: "#certificado-a1" });
  if (em.status === "ERRO") alertas.push({ id: "emissor-recusou", tom: "erro", titulo: "O emissor recusou o cadastro da empresa", texto: em.ultimoErro?.trim() || "Confira os dados e salve de novo.", acao: "Corrigir", href: "#emitente-nfse" });

  return {
    alertas,
    blocos: [
      { tipo: "NFSE", titulo: "Nota fiscal de serviço (NFS-e)", linhas: [emissao, ...(busca ? [busca] : []), cert, aviso] },
      { tipo: "NFE", titulo: "Nota fiscal de produto (NF-e)", linhas: [emissaoNfe, regras, ...(buscaNfe ? [buscaNfe] : [])] },
    ],
  };
}
