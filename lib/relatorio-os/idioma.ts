/**
 * Relatório do cliente no idioma escolhido, como no Field (pergunta 12): o seletor PT, EN, ES no alto troca os
 * títulos e os rótulos do relatório e do PDF. O texto escrito pela equipe (descrição, conclusão, respostas, nomes)
 * sai como foi escrito. O idioma vem no endereço (`?idioma=en`); sem ele, ou com um valor que não existe, português.
 */
import { formatarData } from "@/lib/utils";

export const IDIOMAS_RELATORIO = ["pt", "en", "es"] as const;
export type IdiomaRelatorio = (typeof IDIOMAS_RELATORIO)[number];

export const SIGLA_IDIOMA: Record<IdiomaRelatorio, string> = { pt: "PT", en: "EN", es: "ES" };
export const NOME_IDIOMA: Record<IdiomaRelatorio, string> = { pt: "Português", en: "English", es: "Español" };

/** O valor do endereço vira um idioma válido (qualquer outra coisa: português) */
export function idiomaDoEndereco(v: string | string[] | null | undefined): IdiomaRelatorio {
  const s = (Array.isArray(v) ? v[0] : v)?.trim().toLowerCase().slice(0, 2);
  return (IDIOMAS_RELATORIO as readonly string[]).includes(s ?? "") ? (s as IdiomaRelatorio) : "pt";
}

/** O endereço do relatório no idioma pedido (português = sem o parâmetro, o link de sempre) */
export function linkNoIdioma(base: string, idioma: IdiomaRelatorio): string {
  return idioma === "pt" ? base : `${base}${base.includes("?") ? "&" : "?"}idioma=${idioma}`;
}

const PT = {
  ordemServico: "Ordem de serviço",
  relatorioAtendimento: "Relatório de atendimento",
  relatorio: "Relatório",
  tipo: "Tipo",
  situacao: "Situação",
  abertura: "Abertura",
  inicio: "Início",
  inicioAgendado: "Início (agendado)",
  fim: "Fim",
  conclusao: "Conclusão",
  previsao: "Previsão",
  resumo: "Resumo",
  equipamentos: "Equipamentos",
  foraDoNormal: "Fora do normal",
  paraDecidir: "Para decidir",
  maisNaLista: "e mais {n} na lista de equipamentos",
  naoAtendidoUm: "não atendido",
  naoAtendidoVarios: "não atendidos",
  semSetor: "Sem setor informado",
  dadosCliente: "Dados do cliente",
  telefone: "Telefone",
  email: "E-mail",
  localizacao: "Localização",
  responsavelLocal: "Contato responsável",
  enderecoCliente: "Endereço do cliente",
  complementares: "Informações complementares",
  contrato: "Contrato",
  descricaoServico: "Descrição do serviço",
  informacoesAtendimento: "Informações de atendimento",
  atividade: "Atividade",
  data: "Data",
  duracao: "Duração",
  duracaoPrevista: "Duração (prevista)",
  colaborador: "Colaborador",
  acompanhouLocal: "Acompanhou no local",
  produtoAplicado: "Produto aplicado",
  produto: "Produto",
  fabricante: "Fabricante",
  registro: "Registro na Anvisa",
  metodo: "Método",
  conclusaoServico: "Conclusão",
  proximoPasso: "Próximo passo",
  descricaoConclusao: "Descrição da conclusão",
  formularios: "Formulários",
  equipamentosAtendidos: "equipamentos atendidos",
  formularioAtividade: "Formulário da atividade",
  materiais: "Materiais usados",
  naoAtendidos: "Equipamentos não atendidos",
  anexos: "Anexos",
  observacoes: "Observações",
  aceite: "Aceite do cliente",
  aceiteRessalva: "Aceite do cliente, com ressalva",
  ressalva: "Ressalva do cliente",
  avaliacao: "Avaliação do cliente",
  assinaturas: "Assinaturas",
  cliente: "Cliente",
  documentoEletronico: "Documento eletrônico",
  totais: "Valores",
  servicos: "Serviços",
  produtos: "Produtos",
  total: "Total",
  verMais: "Ver mais",
  verMenos: "Ver menos",
  recolher: "Recolher",
  observacaoTecnico: "Observação do técnico",
  precisa: "Precisa",
  foraEsperado: "Fora do esperado",
  esperado: "Esperado",
  checklist: "Checklist",
  medicao: "medição",
  medicoes: "medições",
  idioma: "Idioma do relatório",
  emitidoEm: "Emitido em",
  as: "às",
  imprimirPdf: "Imprimir / PDF",
  enviarEmail: "Enviar por E-mail",
};
export type TextosRelatorio = typeof PT;

const EN: TextosRelatorio = {
  ordemServico: "Work order",
  relatorioAtendimento: "Service report",
  relatorio: "Report",
  tipo: "Type",
  situacao: "Status",
  abertura: "Opened",
  inicio: "Start",
  inicioAgendado: "Start (scheduled)",
  fim: "End",
  conclusao: "Completed",
  previsao: "Expected",
  resumo: "Summary",
  equipamentos: "Equipment",
  foraDoNormal: "Needs attention",
  paraDecidir: "To be decided",
  maisNaLista: "and {n} more in the equipment list",
  naoAtendidoUm: "not serviced",
  naoAtendidoVarios: "not serviced",
  semSetor: "No sector informed",
  dadosCliente: "Customer details",
  telefone: "Phone",
  email: "E-mail",
  localizacao: "Location",
  responsavelLocal: "Site contact",
  enderecoCliente: "Customer address",
  complementares: "Additional information",
  contrato: "Contract",
  descricaoServico: "Service description",
  informacoesAtendimento: "Service information",
  atividade: "Activity",
  data: "Date",
  duracao: "Duration",
  duracaoPrevista: "Duration (expected)",
  colaborador: "Technician",
  acompanhouLocal: "On-site contact",
  produtoAplicado: "Product applied",
  produto: "Product",
  fabricante: "Manufacturer",
  registro: "Anvisa registration",
  metodo: "Method",
  conclusaoServico: "Conclusion",
  proximoPasso: "Next step",
  descricaoConclusao: "Completion notes",
  formularios: "Forms",
  equipamentosAtendidos: "equipment serviced",
  formularioAtividade: "Activity form",
  materiais: "Materials used",
  naoAtendidos: "Equipment not serviced",
  anexos: "Attachments",
  observacoes: "Notes",
  aceite: "Customer acceptance",
  aceiteRessalva: "Customer acceptance, with remarks",
  ressalva: "Customer remarks",
  avaliacao: "Customer rating",
  assinaturas: "Signatures",
  cliente: "Customer",
  documentoEletronico: "Electronic document",
  totais: "Amounts",
  servicos: "Services",
  produtos: "Products",
  total: "Total",
  verMais: "See more",
  verMenos: "See less",
  recolher: "Collapse",
  observacaoTecnico: "Technician's note",
  precisa: "Needs",
  foraEsperado: "Out of range",
  esperado: "Expected",
  checklist: "Checklist",
  medicao: "reading",
  medicoes: "readings",
  idioma: "Report language",
  emitidoEm: "Issued on",
  as: "at",
  imprimirPdf: "Print / PDF",
  enviarEmail: "Send by e-mail",
};

const ES: TextosRelatorio = {
  ordemServico: "Orden de servicio",
  relatorioAtendimento: "Informe de atención",
  relatorio: "Informe",
  tipo: "Tipo",
  situacao: "Estado",
  abertura: "Apertura",
  inicio: "Inicio",
  inicioAgendado: "Inicio (programado)",
  fim: "Fin",
  conclusao: "Conclusión",
  previsao: "Previsión",
  resumo: "Resumen",
  equipamentos: "Equipos",
  foraDoNormal: "Fuera de lo normal",
  paraDecidir: "Por decidir",
  maisNaLista: "y {n} más en la lista de equipos",
  naoAtendidoUm: "no atendido",
  naoAtendidoVarios: "no atendidos",
  semSetor: "Sin sector informado",
  dadosCliente: "Datos del cliente",
  telefone: "Teléfono",
  email: "Correo",
  localizacao: "Ubicación",
  responsavelLocal: "Contacto responsable",
  enderecoCliente: "Dirección del cliente",
  complementares: "Información complementaria",
  contrato: "Contrato",
  descricaoServico: "Descripción del servicio",
  informacoesAtendimento: "Información de atención",
  atividade: "Actividad",
  data: "Fecha",
  duracao: "Duración",
  duracaoPrevista: "Duración (prevista)",
  colaborador: "Colaborador",
  acompanhouLocal: "Acompañó en el lugar",
  produtoAplicado: "Producto aplicado",
  produto: "Producto",
  fabricante: "Fabricante",
  registro: "Registro en Anvisa",
  metodo: "Método",
  conclusaoServico: "Conclusión",
  proximoPasso: "Próximo paso",
  descricaoConclusao: "Descripción de la conclusión",
  formularios: "Formularios",
  equipamentosAtendidos: "equipos atendidos",
  formularioAtividade: "Formulario de la actividad",
  materiais: "Materiales utilizados",
  naoAtendidos: "Equipos no atendidos",
  anexos: "Adjuntos",
  observacoes: "Observaciones",
  aceite: "Aceptación del cliente",
  aceiteRessalva: "Aceptación del cliente, con observaciones",
  ressalva: "Observación del cliente",
  avaliacao: "Evaluación del cliente",
  assinaturas: "Firmas",
  cliente: "Cliente",
  documentoEletronico: "Documento electrónico",
  totais: "Valores",
  servicos: "Servicios",
  produtos: "Productos",
  total: "Total",
  verMais: "Ver más",
  verMenos: "Ver menos",
  recolher: "Contraer",
  observacaoTecnico: "Observación del técnico",
  precisa: "Necesita",
  foraEsperado: "Fuera de lo esperado",
  esperado: "Esperado",
  checklist: "Checklist",
  medicao: "medición",
  medicoes: "mediciones",
  idioma: "Idioma del informe",
  emitidoEm: "Emitido el",
  as: "a las",
  imprimirPdf: "Imprimir / PDF",
  enviarEmail: "Enviar por e-mail",
};

const TEXTOS: Record<IdiomaRelatorio, TextosRelatorio> = { pt: PT, en: EN, es: ES };

export function textosRelatorio(idioma: IdiomaRelatorio = "pt"): TextosRelatorio {
  return TEXTOS[idioma] ?? PT;
}

/**
 * As palavras do sistema que chegam prontas nos dados (situação da OS e da atividade, a situação do item do checklist e
 * do equipamento). Só estas se traduzem: qualquer outro texto volta como veio.
 */
const PALAVRAS: Record<string, { en: string; es: string }> = {
  "Aberta": { en: "Open", es: "Abierta" },
  "Aguardando Atendimento": { en: "Awaiting service", es: "Esperando atención" },
  "Agendada": { en: "Scheduled", es: "Programada" },
  "Em Andamento": { en: "In progress", es: "En curso" },
  "Em andamento": { en: "In progress", es: "En curso" },
  "Em deslocamento": { en: "On the way", es: "En desplazamiento" },
  "Pausada": { en: "Paused", es: "Pausada" },
  "Aguardando Peça": { en: "Awaiting parts", es: "Esperando repuesto" },
  "Concluída": { en: "Completed", es: "Concluida" },
  "Cancelada": { en: "Cancelled", es: "Cancelada" },
  "Impedida": { en: "Blocked", es: "Impedida" },
  "OK": { en: "OK", es: "OK" },
  "Atenção": { en: "Attention", es: "Atención" },
  "Não se aplica": { en: "Not applicable", es: "No aplica" },
  "Normal": { en: "Normal", es: "Normal" },
  "Parado": { en: "Stopped", es: "Detenido" },
  "Sim": { en: "Yes", es: "Sí" },
  "Não": { en: "No", es: "No" },
};

export function palavraNoIdioma(texto: string, idioma: IdiomaRelatorio): string {
  if (idioma === "pt") return texto;
  return PALAVRAS[texto]?.[idioma] ?? texto;
}

/**
 * A linha do Resumo ("8 de 8 equipamentos atendidos · 1 de 1 atividade concluída") no idioma. Em português volta o
 * texto montado nos dados; nos outros, os números são remontados e o relato do técnico vem depois, como foi escrito.
 */
export function resultadoNoIdioma(r: { texto: string; relato?: string; atendidos: number; totalEquipamentos: number; atividades: number; concluidas: number }, idioma: IdiomaRelatorio): string {
  if (idioma === "pt" || r.relato === undefined) return r.texto;
  const en = idioma === "en";
  const partes = [
    r.totalEquipamentos ? (en ? `${r.atendidos} of ${r.totalEquipamentos} equipment serviced` : `${r.atendidos} de ${r.totalEquipamentos} equipo${r.totalEquipamentos === 1 ? "" : "s"} atendido${r.totalEquipamentos === 1 || r.atendidos === 1 ? "" : "s"}`) : null,
    r.atividades ? (en ? `${r.concluidas} of ${r.atividades} activit${r.atividades === 1 ? "y" : "ies"} completed` : `${r.concluidas} de ${r.atividades} actividad${r.atividades === 1 ? "" : "es"} concluida${r.atividades === 1 || r.concluidas === 1 ? "" : "s"}`) : null,
  ].filter(Boolean);
  return [partes.join(" · "), r.relato].filter(Boolean).join(". ");
}

/** "Emitido em 11/12/2026 às 07:09" no idioma (a data fica dd/mm/aaaa, como no resto do relatório) */
export function emitidoNoIdioma(quando: Date | string, idioma: IdiomaRelatorio): string {
  const t = textosRelatorio(idioma);
  return `${t.emitidoEm} ${formatarData(quando, "dd/MM/yyyy")} ${t.as} ${formatarData(quando, "HH:mm")}`;
}

/** Valor em reais escrito do jeito do idioma (o valor e a moeda não mudam: R$) */
export function moedaNoIdioma(valor: number, idioma: IdiomaRelatorio): string {
  const local = idioma === "en" ? "en-US" : idioma === "es" ? "es-ES" : "pt-BR";
  return new Intl.NumberFormat(local, { style: "currency", currency: "BRL", currencyDisplay: "symbol" }).format(valor);
}
