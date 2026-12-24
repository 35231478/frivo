import type { ReactNode } from "react";
import { TelaTiposOs } from "./tipos-os";
import { TelaFormularios } from "./formularios";
import { TelaAppColaborador } from "./app-colaborador";
import { TelaPrazos } from "./prazos";
import { TelaImpressaoOs } from "./impressao-os";
import { TelaFeriados } from "./feriados";
import { TelaHorarioComercial } from "./horario-comercial";
import { TelaComissoes } from "./comissoes";
import { TelaOrcamento } from "./orcamento";
import { TelaTiposEquipamento } from "./tipos-equipamento";
import { TelaServicos } from "./servicos";
import { TelaProdutos } from "./produtos";
import { TelaTabelasPreco } from "./tabelas-preco";
import { TelaCategoriasFinanceiras } from "./categorias-financeiras";
import { TelaCentrosCusto } from "./centros-custo";
import { TelaDespesasReembolso } from "./despesas-reembolso";
import { TelaCategoriasProduto } from "./categorias-produto";
import { TelaLocaisEstoque } from "./locais-estoque";
import { TelaUnidadesMedida } from "./unidades-medida";
import { TelaMarcas } from "./marcas";
import { TelaBancoInter } from "./banco-inter";
import { TelaCobrancas } from "./cobrancas";
import { TelaFaturarMes } from "./faturar-mes";
import { TelaAprovarPagamento } from "./aprovar-pagamento";
import { TelaDadosFiscais } from "./dados-fiscais";
import { TelaNfeProduto } from "./nfe-produto";
import { TelaReguaCobranca } from "./regua-cobranca";
import { TelaEmpresa } from "./empresa";
import { TelaUsuarios } from "./usuarios";
import { TelaPerfis } from "./perfis";
import { TelaContador } from "./contador";
import { TelaCargos } from "./cargos";
import { TelaMotivosPausa } from "./motivos-pausa";
import { TelaClassificacoes, TelaMarcadores } from "./marcadores";
import { TelaAdmissao } from "./admissao";
import { TelaModelosDocumento } from "./modelos-documento";
import { TelaEmail } from "./email";
import { TelaEmailTemplates } from "./email-templates";
import { TelaPortal } from "./portal";
import { TelaQrCode } from "./qr-code";
import { TelaNumeracao } from "./numeracao";
import { TelaModulos } from "./modulos";
import { TelaImplantacao } from "./implantacao";
import { TelaExportarDados } from "./exportar-dados";
import { TelaEncerrarConta } from "./encerrar-conta";
import { TelaImportarDados } from "./importar-dados";
import { TelaConferenciaMudanca } from "./conferencia-mudanca";
import { TelaTelaInicial } from "./tela-inicial";
import { TelaWhatsapp } from "./whatsapp";
import { TelaFrivoIa } from "./frivo-ia";
import { TelaEnvioRelatorio } from "./envio-relatorio";
import { TelaOcorrencias } from "./ocorrencias";
import { TelaRetornos } from "./retornos";

/**
 * A tela COMPLETA de cada item de Configurações (as mesmas de antes, sem nada capado), pelo id
 * da URL (?secao=…). Abre dentro da gaveta da página de Configurações.
 */
const TELAS: Record<string, () => ReactNode> = {
  "tipos-os": () => <TelaTiposOs />,
  formularios: () => <TelaFormularios />,
  prazos: () => <TelaPrazos />,
  "impressao-os": () => <TelaImpressaoOs />,
  "envio-relatorio": () => <TelaEnvioRelatorio />,
  ocorrencias: () => <TelaOcorrencias />,
  retornos: () => <TelaRetornos />,
  "horario-comercial": () => <TelaHorarioComercial />,
  comissoes: () => <TelaComissoes />,
  orcamento: () => <TelaOrcamento />,
  "tipos-equipamento": () => <TelaTiposEquipamento />,
  servicos: () => <TelaServicos />,
  produtos: () => <TelaProdutos />,
  "categorias-produto": () => <TelaCategoriasProduto />,
  "locais-estoque": () => <TelaLocaisEstoque />,
  "unidades-medida": () => <TelaUnidadesMedida />,
  marcas: () => <TelaMarcas />,
  "kits-material": () => <TelaProdutos soKits />,
  "tabelas-preco": () => <TelaTabelasPreco />,
  "categorias-financeiras": () => <TelaCategoriasFinanceiras />,
  "centros-custo": () => <TelaCentrosCusto />,
  "despesas-reembolso": () => <TelaDespesasReembolso />,
  "banco-inter": () => <TelaBancoInter />,
  cobrancas: () => <TelaCobrancas />,
  "faturar-mes": () => <TelaFaturarMes />,
  "aprovar-pagamento": () => <TelaAprovarPagamento />,
  "dados-fiscais": () => <TelaDadosFiscais />,
  "nfe-produto": () => <TelaNfeProduto />,
  "regua-cobranca": () => <TelaReguaCobranca />,
  empresa: () => <TelaEmpresa parte="empresa" />,
  preferencias: () => <TelaEmpresa parte="os" />,
  "materiais-campo": () => <TelaEmpresa parte="materiais" />,
  "cadastro-clientes": () => <TelaEmpresa parte="clientes" />,
  "tela-inicial": () => <TelaTelaInicial />,
  whatsapp: () => <TelaWhatsapp />,
  "frivo-ia": () => <TelaFrivoIa />,
  usuarios: () => <TelaUsuarios />,
  perfis: () => <TelaPerfis />,
  contador: () => <TelaContador />,
  cargos: () => <TelaCargos />,
  "app-colaborador": () => <TelaAppColaborador />,
  feriados: () => <TelaFeriados />,
  "motivos-pausa": () => <TelaMotivosPausa />,
  marcadores: () => <TelaMarcadores />,
  classificacoes: () => <TelaClassificacoes />,
  admissao: () => <TelaAdmissao />,
  "modelos-documento": () => <TelaModelosDocumento />,
  email: () => <TelaEmail />,
  "email-templates": () => <TelaEmailTemplates />,
  portal: () => <TelaPortal />,
  "qr-code": () => <TelaQrCode />,
  numeracao: () => <TelaNumeracao />,
  modulos: () => <TelaModulos />,
  implantacao: () => <TelaImplantacao />,
  "importar-dados": () => <TelaImportarDados />,
  "conferencia-mudanca": () => <TelaConferenciaMudanca />,
  "exportar-dados": () => <TelaExportarDados />,
  "encerrar-conta": () => <TelaEncerrarConta />,
};

export const temTelaConfig = (id: string) => id in TELAS;

export function TelaConfig({ id }: { id: string }) {
  return TELAS[id]?.() ?? null;
}
