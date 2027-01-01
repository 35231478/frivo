/**
 * CATÁLOGO DE MÓDULOS — o registro único do que o Frivo tem a oferecer.
 *
 * É a terceira camada de acesso do sistema, ACIMA do RBAC de usuário:
 *
 *   a EMPRESA tem o módulo (entitlement)  ×  o USUÁRIO pode a ação (RBAC)
 *
 * São coisas diferentes e somam: o gestor com todas as permissões do mundo não vê a Frota se a
 * empresa dela não contratou/ligou a Frota; e ter o módulo ligado não dá permissão nenhuma a
 * quem o perfil não dá. Módulo off → o item some do menu, a rota redireciona e a API nega — o
 * mesmo padrão de "permissão blindada" que o RBAC já usa (lib/permissoes.ts).
 *
 * O arquivo é PURO (sem banco, sem React): pode ser importado no servidor, no cliente e nos
 * testes. Quem lê o estado de uma empresa é lib/modulos/servidor.ts.
 *
 * AS REGRAS QUE NÃO MUDAM:
 *   • NÚCLEO NUNCA DESLIGA. Sem Clientes, OS, Calendário, Equipe, Relatório da OS, Configurações
 *     e Dashboard não existe Frivo — `empresaTemModulo` responde true para eles sempre, aconteça
 *     o que acontecer com a tabela.
 *   • AUSÊNCIA = LIGADO. A tabela nasce vazia e só guarda o que alguém desligou de propósito.
 *     Nada de backfill, nada de seed: o sistema de hoje continua idêntico para quem não mexer.
 *   • DESLIGAR NUNCA APAGA. O dado fica; religar restaura. O que o módulo off impede é criar
 *     coisa nova — nunca ler o que já existe.
 *   • DEPENDÊNCIA É RESPEITADA. Compras sem Estoque não faz sentido (o pedido vira entrada de
 *     material), então Compras não fica ligado com Estoque desligado.
 */

/** A área do cartão na Loja de Módulos (Configurações › Conta › Módulos) — não tem efeito nenhum sobre acesso. */
export type CategoriaModulo = "operacao" | "comercial" | "financeiro" | "equipe" | "campo";

export interface ModuloCatalogo {
  /** Identificador estável, gravado no banco. NUNCA muda (o rótulo pode mudar à vontade). */
  id: string;
  nome: string;
  /** Uma linha, em português de gente, dizendo o que a empresa perde ao desligar. */
  descricao: string;
  /**
   * O que CONTINUA ao desligar (a tela da Loja mostra na confirmação): a pergunta de quem vai clicar é
   * "o que eu perco?" — e a resposta honesta inclui o que não se perde. Uma frase, sem jargão.
   */
  aoDesligar?: string;
  /** Nome do ícone lucide-react (este arquivo não importa a biblioteca). */
  icone: string;
  categoria: CategoriaModulo;
  /** Núcleo não desliga nunca — nem por SQL direto na tabela. */
  nucleo?: boolean;
  /** Prefixos de rota que pertencem ao módulo (páginas e APIs). */
  rotas?: string[];
  /** Pares [módulo RBAC, ação] que este módulo cobre: é por aqui que a API e o menu são gateados. */
  permissoes?: [modulo: string, acao?: string][];
  /** Ids de módulos que precisam estar ligados para este fazer sentido. */
  dependeDe?: string[];
  /**
   * O gate das 3 camadas (menu, rota, API) já está aplicado a este módulo?
   * A migração é módulo a módulo: enquanto `false`, o módulo existe no catálogo e pode ser
   * desligado na tabela, mas as telas e as rotas dele seguem como sempre foram. Sem isso, um
   * catálogo completo ligaria o gate no sistema inteiro de uma vez — exatamente o risco que o
   * faseamento existe para evitar.
   */
  gateAtivo?: boolean;
  /**
   * PADRÃO DESLIGADO: a exceção à regra "ausência = ligado". Módulo novo, VENDIDO à parte, que não pode aparecer
   * sozinho para quem não contratou (o Atendimento WhatsApp). Sem linha na tabela ele está DESLIGADO; só liga com
   * uma linha `ativo = true`. Se a leitura do banco falhar, continua desligado (nunca liga por engano). Para os
   * outros módulos nada muda.
   */
  padraoDesligado?: boolean;
  /**
   * Prefixos DENTRO de `rotas` que não são do módulo: o cadastro compartilhado que só mora ali por
   * endereço (ex.: Fornecedores fica em /financeiro, mas Compras e Estoque também compram dele).
   * Não somem do menu nem redirecionam com o módulo desligado.
   */
  foraDoGate?: string[];
}

/* ───────── o núcleo: o Frivo sem isto não é o Frivo ───────── */

const NUCLEO: ModuloCatalogo[] = [
  {
    id: "dashboard", nome: "Início", icone: "LayoutDashboard", categoria: "operacao", nucleo: true,
    descricao: "A visão do dia da empresa.",
    rotas: ["/dashboard"], permissoes: [["dashboard"]],
  },
  {
    id: "clientes", nome: "Clientes", icone: "Users", categoria: "operacao", nucleo: true,
    descricao: "A carteira de clientes, locais e contatos, base dos outros módulos.",
    rotas: ["/clientes", "/localizacoes", "/arts"], permissoes: [["clientes"]],
  },
  {
    id: "ordens", nome: "Ordens de serviço", icone: "ClipboardList", categoria: "operacao", nucleo: true,
    descricao: "O coração da operação: abrir, executar e concluir o serviço.",
    rotas: ["/ordens", "/prazos", "/conversas"], permissoes: [["ordens"]],
  },
  {
    id: "calendario", nome: "Agenda", icone: "CalendarDays", categoria: "operacao", nucleo: true,
    descricao: "A agenda das atividades da OS — não é um módulo à parte, é a OS no tempo.",
    rotas: ["/calendario", "/linha-do-tempo", "/api/linha-do-tempo"], permissoes: [["calendario"]],
  },
  {
    id: "equipes", nome: "Equipe", icone: "UsersRound", categoria: "equipe", nucleo: true,
    descricao: "Colaboradores e equipes: sem técnico não há OS.",
    rotas: ["/equipes", "/colaboradores"], permissoes: [["equipes"]],
  },
  {
    id: "relatorio-os", nome: "Relatório da OS", icone: "FileText", categoria: "operacao", nucleo: true,
    descricao: "O documento que prova o serviço feito e vai ao cliente.",
    // O relatório da OS é conferido pelas permissões da OS (`ordens`), nunca por "relatorios": esta
    // permissão é dos Relatórios gerenciais (opcional). Declará-la aqui fazia dois módulos disputarem o
    // mesmo par do RBAC.
    rotas: ["/relatorio"], permissoes: [],
  },
  {
    id: "configuracoes", nome: "Configurações", icone: "Settings", categoria: "operacao", nucleo: true,
    descricao: "Os ajustes da empresa e os módulos ligados.",
    rotas: ["/configuracoes"], permissoes: [["configuracoes"]],
  },
];

/* ───────── os desligáveis ───────── */

const OPCIONAIS: ModuloCatalogo[] = [
  // ── os desligáveis, todos com gate nas 3 camadas (`gateAtivo`)
  {
    id: "veiculos", nome: "Frota", icone: "Truck", categoria: "campo", gateAtivo: true,
    descricao: "Veículos da empresa, com checklist de saída e retorno.",
    aoDesligar: "Os veículos e os checklists ficam guardados; a OS, a equipe e o colaborador param de mostrar o veículo.",
    rotas: ["/veiculos", "/configuracoes/checklists-veiculo", "/api/veiculos", "/api/checklists", "/api/checklist-templates", "/api/checklist-diario"],
    permissoes: [["veiculos"]],
  },
  {
    id: "compras", nome: "Compras", icone: "ShoppingCart", categoria: "operacao", gateAtivo: true,
    descricao: "Pedidos de compra ao fornecedor e a entrada do material comprado.",
    aoDesligar: "Os pedidos antigos continuam na OS; criar, enviar e cancelar pedido de compra param.",
    rotas: ["/compras", "/api/compras", "/api/pedidos-compra"],
    permissoes: [["compras"]], dependeDe: ["estoque"],
  },

  {
    id: "equipamentos", nome: "Equipamentos", icone: "Thermometer", categoria: "operacao", gateAtivo: true,
    descricao: "O parque de equipamentos do cliente, com histórico e garantia.",
    aoDesligar: "A OS continua abrindo e concluindo sem equipamento; o cadastro fica guardado.",
    rotas: ["/equipamentos", "/configuracoes/tipos-equipamento", "/api/equipamentos", "/api/tipos-equipamento"],
    permissoes: [["equipamentos"]],
  },
  {
    id: "qrcodes", nome: "QR Codes", icone: "QrCode", categoria: "operacao", gateAtivo: true,
    descricao: "Etiqueta com QR no equipamento: o cliente aponta a câmera e abre um chamado.",
    aoDesligar: "As etiquetas já coladas continuam abrindo a página pública; gerar e ler QR param.",
    // "/qr" e "/api/qr" (o link público da etiqueta) ficam catalogados, mas NÃO são gateados:
    // a etiqueta já colada no equipamento continua abrindo para o cliente — desligar não apaga.
    rotas: ["/qrcodes", "/configuracoes/qr-code", "/api/qrcodes", "/qr", "/api/qr"],
    permissoes: [["qrcodes"]], dependeDe: ["equipamentos"],
  },

  // ── o resto do mapa: catalogado agora, gateado nas fases seguintes
  {
    id: "pmoc", nome: "PMOC", icone: "FileBadge", categoria: "operacao", gateAtivo: true,
    descricao: "Plano de manutenção exigido por lei, com cronograma e documento assinado.",
    aoDesligar: "As OS que o plano já gerou continuam na agenda e o documento público do plano continua abrindo; o cronograma para de gerar OS.",
    // O documento público ("/relatorio/pmoc/<token>") e o plano na página do QR NÃO são barrados: o link que já
    // foi ao cliente continua abrindo (decisão de produto 2). As OS que o cronograma já gerou são da OS (núcleo).
    rotas: ["/pmoc", "/api/pmocs"], permissoes: [["pmoc"]], dependeDe: ["equipamentos"],
  },
  {
    id: "estoque", nome: "Estoque", icone: "Package", categoria: "operacao", gateAtivo: true,
    descricao: "Saldo de material, separação para a OS e devolução do que sobrou.",
    aoDesligar: "A OS continua registrando o material consumido e concluindo; param a separação, a reserva e o extrato do estoque.",
    rotas: ["/estoque", "/api/estoque"], permissoes: [["estoque"]],
  },
  {
    id: "projetos", nome: "Obras", icone: "Building2", categoria: "operacao", gateAtivo: true,
    descricao: "A obra com etapas, OS geradas na agenda, avanço físico e documentos.",
    aoDesligar: "As obras e o que foi lançado nelas ficam guardados e voltam ao religar.",
    rotas: ["/projetos", "/api/projetos"], permissoes: [["projetos"]],
  },
  {
    id: "retornos", nome: "Retorno programado", icone: "CalendarDays", categoria: "operacao", gateAtivo: true,
    descricao: "A próxima manutenção do cliente sem contrato: aviso em Pendências para confirmar com o cliente.",
    aoDesligar: "Os retornos combinados ficam guardados e voltam ao religar; o campo, o aviso e a lista somem.",
    rotas: ["/retornos", "/api/retornos", "/configuracoes/retornos", "/api/configuracoes/retornos"],
    permissoes: [["retornos"]],
  },
  {
    id: "orcamentos", nome: "Orçamentos e leads", icone: "Calculator", categoria: "comercial", gateAtivo: true,
    descricao: "Proposta ao cliente, leads do site e a calculadora pública.",
    aoDesligar: "As propostas já enviadas continuam abrindo pelo link, e o lead do site continua chegando e fica guardado.",
    // "/orcamento/<token>" (a proposta que o cliente recebeu) e "/calculadora" ficam catalogadas, mas NÃO são
    // barradas: a proposta já enviada continua aprovável, e o lead do site/calculadora é recebido e guardado
    // (decisões de produto 2 e 3). O que o módulo off impede é criar e mexer na proposta pelo escritório.
    rotas: ["/orcamentos", "/orcamento", "/calculadora", "/api/orcamentos", "/configuracoes/orcamento", "/configuracoes/termos", "/api/termo-templates"],
    // SÓ as ações da proposta. "Ver custo", "Alterar preço de tabela" e "Trocar vendedor" são do RBAC de
    // Orçamentos, mas a OS, a medição, o estoque e o contrato também as usam: ficam fora, valendo sempre.
    permissoes: [["orcamentos", "visualizar"], ["orcamentos", "criar"], ["orcamentos", "editar"], ["orcamentos", "aprovar"], ["orcamentos", "aprovarDesconto"], ["orcamentos", "excluir"], ["orcamentos", "verSoProprios"]],
  },
  {
    id: "contratos", nome: "Contratos", icone: "FileText", categoria: "comercial", gateAtivo: true,
    descricao: "Contrato de manutenção, reajuste e o faturamento mensal do contrato.",
    aoDesligar: "As OS dos contratos continuam; o faturamento automático dos contratos para e volta sem retroativo.",
    rotas: ["/contratos", "/api/contratos"], permissoes: [["contratos"]],
  },
  {
    id: "financeiro", nome: "Financeiro", icone: "Wallet", categoria: "financeiro", gateAtivo: true,
    descricao: "Contas a receber e a pagar, faturas, fluxo de caixa e tesouraria.",
    aoDesligar: "Concluir a OS, aprovar o relatório e lançar a NF de compra continuam; só não geram conta a pagar nem a receber.",
    // Desligado: OS, relatório, nota de compra, fechamento do Desempenho, contrato e obra seguem —
    // a parte do dinheiro deles simplesmente não acontece (if no servidor, nunca 403). Ver docs.
    rotas: ["/financeiro", "/api/contas-receber", "/api/contas-pagar", "/api/medicoes", "/api/faturamento-contratos", "/api/despesas-campo"],
    // Fornecedores mora em /financeiro, mas é de quem compra também (Compras, Estoque, OS)
    foraDoGate: ["/financeiro/fornecedores"],
    // "Antecipar reembolso" gera conta a pagar: é do módulo. Fiscal e folha são os módulos NFS-e e Custo de pessoal.
    // Caçada NF-e N-3: "emitirNfe" (NF-e de produto) também é do módulo, como o botão do orçamento já conferia; antes as
    // rotas /api/fiscal/nfe emitiam com o Financeiro desligado (nenhum módulo era dono da permissão)
    permissoes: [["financeiro", "visualizar"], ["financeiro", "medicoes"], ["financeiro", "contasReceber"], ["financeiro", "fluxoCaixa"], ["financeiro", "conciliar"], ["financeiro", "perdas"], ["financeiro", "anteciparReembolso"], ["financeiro", "encargosBoleto"], ["financeiro", "emitirNfe"], ["financeiro", "fecharMes"], ["financeiro", "aprovarPagamento"]],
  },
  {
    id: "fiscal", nome: "NFS-e", icone: "FileBadge", categoria: "financeiro", gateAtivo: true,
    descricao: "Emissão da nota fiscal de serviço, com certificado e dados do emitente.",
    aoDesligar: "A nota que já está na prefeitura continua chegando; a cobrança do contrato espera a NF registrada à mão.",
    // Desligado: não EMITE nota nova (tela, OS, medição, rotina do contrato — esta espera a NF registrada à mão).
    // A nota que já está na prefeitura continua chegando (aviso do PlugNotas e reconciliação: fato externo).
    rotas: ["/financeiro/notas-fiscais", "/financeiro/notas-recebidas", "/financeiro/fiscal", "/api/fiscal"],
    // Cancelar a NFS-e autorizada também é daqui: sem o módulo não há tela de notas, e a rota seguia cancelando
    permissoes: [["financeiro", "fiscal"], ["financeiro", "cancelarNfse"]], dependeDe: ["financeiro"],
  },
  {
    id: "folha", nome: "Custo de pessoal", icone: "BadgeDollarSign", categoria: "financeiro", gateAtivo: true,
    descricao: "Salários, encargos e benefícios da equipe.",
    aoDesligar: "A obra continua com o último custo de mão de obra gravado; as telas do custo de pessoal saem.",
    // Desligado: as telas e a aba Folha do colaborador somem; o custo da obra já congelado fica, e a atividade
    // concluída continua congelando com o último custo gravado (nunca bloqueia concluir).
    rotas: ["/financeiro/custo-pessoal", "/financeiro/folha-do-mes", "/api/folha"],
    permissoes: [["financeiro", "folha"]], dependeDe: ["financeiro"],
  },
  {
    id: "desempenho", nome: "Desempenho", icone: "Trophy", categoria: "equipe", gateAtivo: true,
    descricao: "Escore do colaborador, ranking, premiação, comissões e o fechamento do mês.",
    aoDesligar: "O modo TV pausa e as comissões continuam sendo calculadas, sem aparecer; tudo volta ao religar.",
    // Comissões vão junto (decisão de produto): mesma permissão ("Desempenho › Gerenciar") e o mesmo
    // fechamento do mês. "/relatorio/desempenho" é o modo TV público — catalogado, mas NÃO redireciona:
    // a TV mostra "pausado" (a tela continua pendurada na parede da empresa).
    rotas: [
      "/desempenho", "/api/desempenho", "/api/comissoes", "/api/tecnico/desempenho", "/api/perfil/comissoes",
      "/relatorio/desempenho", "/api/publico/desempenho",
    ],
    permissoes: [["desempenho"]],
  },
  {
    id: "admissao", nome: "Admissão digital", icone: "UserPlus", categoria: "equipe", gateAtivo: true,
    descricao: "O novo colaborador preenche a ficha e assina pelo celular, por um link.",
    aoDesligar: "Os convites já enviados continuam abrindo, e o contrato assinado continua na ficha do colaborador.",
    // "/admissao/<token>" (o link público) fica catalogado, mas NÃO é barrado: o link que já foi para o novo
    // colaborador continua abrindo até vencer (decisão de produto). O que o módulo off impede é gerar convite novo.
    rotas: ["/admissoes", "/admissao", "/api/admissoes", "/configuracoes/admissao", "/api/publico/admissao"],
    permissoes: [["admissao", "gerenciar"]],
  },
  {
    id: "documentos", nome: "Documentos do colaborador", icone: "FileSignature", categoria: "equipe", gateAtivo: true,
    descricao: "Ficha de EPI, termos, advertências e os modelos da empresa.",
    aoDesligar: "O que já foi assinado continua nos anexos da ficha do colaborador; gerar documento novo para.",
    // "/api/termo-templates" NÃO é daqui: são os termos de referência da proposta (Orçamentos).
    rotas: ["/documentos-em-lote", "/api/documentos-em-lote", "/api/documentos-gerados", "/configuracoes/modelos-documento", "/api/cadastros/modelos-documento"],
    permissoes: [["documentos", "criar"], ["documentos", "gerenciar"], ["documentos", "disciplinar"]],
  },
  {
    id: "documentacao-equipe", nome: "Documentação da equipe", icone: "FolderOutput", categoria: "equipe", gateAtivo: true,
    descricao: "O pacote de documentos da equipe que vai ao cliente por link, zip ou e-mail.",
    aoDesligar: "Os envios já feitos ficam guardados; o envio de documentação da equipe sai da ficha do cliente.",
    // "/documentacao/<token>" (o pacote que o cliente recebeu) continua abrindo até vencer ou ser revogado.
    rotas: ["/documentacao-equipe", "/documentacao", "/api/documentacao", "/api/publico/documentacao"],
    permissoes: [["documentos", "enviar"]], dependeDe: ["documentos"],
  },
  {
    id: "app-tecnico", nome: "App do colaborador", icone: "Smartphone", categoria: "campo", gateAtivo: true,
    descricao: "O celular do técnico em campo: Meu dia, execução guiada e fotos.",
    aoDesligar: "Quem abre o app vê o aviso e o que ficou no celular ainda sobe; os acessos ficam guardados e as OS continuam no escritório.",
    // SEM par de RBAC, de propósito: o app usa as permissões da OS (núcleo), e "Configurações › Gerenciar"
    // é do núcleo — mapear um dos dois para cá faria o App desligado derrubar a OS ou a própria tela que
    // religa o módulo. O gate deste módulo é pela ROTA: a página /tecnico mostra o aviso (e ainda sobe a fila do
    // aparelho) e cada rota de /api/tecnico responde 403 com o módulo.
    // "/equipes/app-colaborador" NÃO entra: a tela também guarda as Conversas e os setores (do núcleo e do WhatsApp);
    // com o App desligado ela mostra o aviso no lugar das opções do app.
    rotas: ["/tecnico", "/api/tecnico"], permissoes: [],
    // NUNCA barradas: a fila do aparelho (concluir a OS não pode se perder), a fila do checklist do veículo (Frota) e
    // a posição (responde "rastreio desligado" para o app parar de capturar, como faz quando a empresa desliga o rastreio). A rota
    // da sessão diz ao aparelho se o acesso foi encerrado.
    foraDoGate: ["/api/tecnico/sync", "/api/tecnico/checklist-diario", "/api/tecnico/posicao", "/api/tecnico/sessao"],
  },
  {
    id: "mapa", nome: "Mapa da equipe", icone: "MapPinned", categoria: "campo", gateAtivo: true,
    descricao: "Última posição dos técnicos no mapa, nos momentos-chave do atendimento.",
    aoDesligar: "O celular para de enviar a localização e o mapa sai do menu; a última posição guardada fica até religar.",
    // SEM par de RBAC: "Equipes › Gerenciar" é do núcleo (cadastro de colaborador e equipe). Gate pela rota; a
    // posição que o app envia (/api/tecnico/posicao) responde "rastreio desligado" sem gravar (lib/tecnico/posicao-server).
    rotas: ["/mapa", "/api/mapa"], permissoes: [], dependeDe: ["app-tecnico"],
  },
  {
    id: "portal", nome: "Portal do cliente", icone: "Headset", categoria: "operacao", gateAtivo: true,
    descricao: "A área do cliente: abrir chamado, acompanhar a OS e aprovar o serviço.",
    aoDesligar: "Os clientes veem um aviso no lugar do portal; os links públicos (relatório, orçamento, QR) continuam abrindo.",
    // SEM par de RBAC (o contato do cliente tem as permissões DELE). O portal tem sessão própria: o gate é o layout
    // protegido (mensagem clara) e cada rota de /api/portal (403 com o módulo) — ver lib/portal/modulos-server.
    // Os links públicos por token (/relatorio/os, /medicao, /orcamento, /qr…) NÃO são o portal: continuam abrindo.
    rotas: ["/portal", "/api/portal"], permissoes: [],
  },
  {
    id: "relatorios", nome: "Relatórios gerenciais", icone: "BarChart3", categoria: "operacao", gateAtivo: true,
    descricao: "Os números da operação por período (atividades, avaliações, colaboradores) e o cumprimento de prazos, em PDF e Excel.",
    aoDesligar: "Os Relatórios do Operacional saem do menu; as OS não mudam.",
    // Só "Ver": "Relatórios › Exportar" é também o EXPORTAR DAS LISTAS (ações em massa), que é do núcleo e
    // não pode cair com este módulo. O PDF do cumprimento é barrado pela rota (`exigirModuloNaApi`).
    rotas: ["/relatorios", "/ordens/cumprimento", "/api/relatorios"], permissoes: [["relatorios", "visualizar"]],
  },

  // ── Leads do site (QA-06): a tela dos leads da calculadora de BTU. Só serve à empresa que tem a calculadora no site
  // dela (hoje, a que a env TERMOFRIO_EMPRESA_ID aponta), então nasce DESLIGADO: para as outras era uma tela sempre vazia.
  // A calculadora (/calculadora) e o recebimento do lead não passam por aqui: o lead continua sendo guardado.
  {
    id: "leadsSite", nome: "Leads do site", icone: "Globe", categoria: "comercial", gateAtivo: true, padraoDesligado: true,
    descricao: "A lista dos pedidos que chegam pela calculadora de BTU do site da empresa.",
    aoDesligar: "Os leads já recebidos continuam nos Orçamentos; só a lista e o aviso no sino somem.",
    // Sem permissão própria: a tela pede "Orçamentos › Ver" (o lead é um orçamento), e esse par é do módulo
    // Orçamentos. Desligado, quem barra é a rota; reivindicar o par faria dois opcionais disputarem o mesmo.
    rotas: ["/leads-site"], permissoes: [], dependeDe: ["orcamentos"],
  },

  // ── Atendimento WhatsApp (Fase 1): vendido à parte, nasce DESLIGADO para todas as empresas. O webhook da Meta
  // (/api/webhooks/whatsapp) é rota pública e NÃO entra aqui: ele mesmo descarta o aviso de quem está com o módulo off.
  {
    id: "whatsapp", nome: "Atendimento pelo WhatsApp", icone: "MessageCircle", categoria: "comercial", gateAtivo: true, padraoDesligado: true,
    descricao: "O número de WhatsApp da empresa dentro do Frivo: as mensagens dos clientes caem na caixa de Solicitações.",
    aoDesligar: "As conversas já recebidas ficam guardadas; as mensagens novas param de chegar ao Frivo até religar.",
    rotas: ["/atendimento", "/api/atendimento", "/configuracoes/whatsapp", "/api/configuracoes/whatsapp"],
    permissoes: [["atendimento"]],
  },

  // ── Documentos da empresa (Licitações, fase 1): o cofre com validade. Nasce DESLIGADO; é a primeira peça do
  // módulo de Licitações e também anda sozinho (a empresa que só quer o aviso de vencimento das certidões).
  {
    id: "documentosEmpresa", nome: "Documentos da empresa", icone: "FileBadge", categoria: "comercial", gateAtivo: true, padraoDesligado: true,
    descricao: "Certidões, contrato social, balanços e alvarás com validade, e o aviso antes de vencer.",
    aoDesligar: "Os documentos guardados ficam; só a lista e os avisos de vencimento somem até religar.",
    rotas: ["/documentos-empresa", "/api/documentos-empresa"],
    permissoes: [["documentosEmpresa"]],
  },

  // ── Licitações: o quadro e a ficha de cada licitação, de ponta a ponta (edital, habilitação, planilha, disputa, ata). Nasce DESLIGADO; anda sozinho (sem vocabulário de
  // ramo) e pode ser vendido a quem não usa o resto do Frivo. A permissão é "licitacao" (ver lib/permissoes).
  {
    id: "licitacoes", nome: "Licitações", icone: "Gavel", categoria: "comercial", gateAtivo: true, padraoDesligado: true,
    descricao: "Edital lido com a página, prazos, certidões, planilha com BDI, disputa, contrato, ata e saldo.",
    aoDesligar: "As licitações cadastradas ficam guardadas; o quadro some do menu até religar.",
    rotas: ["/licitacoes", "/api/licitacoes"],
    permissoes: [["licitacao"]],
  },

  // ── Frivo IA (Fase 1, 19/12): o chat que responde com os dados do sistema, só lendo. Vendido à parte, nasce
  // DESLIGADO para todas as empresas (nada fixo para uma empresa: liga pela Loja). Sem permissão própria: cada
  // assunto continua exigindo a permissão da área que consulta (lib/ia/ferramentas › podeUsar). O "Reescrever
  // texto" da OS e a descrição do orçamento não são o chat e não entram aqui.
  {
    id: "frivoIa", nome: "Frivo IA", icone: "Bot", categoria: "operacao", gateAtivo: true, padraoDesligado: true,
    descricao: "Perguntas sobre OS, clientes, contratos e financeiro, respondidas com os dados do sistema.",
    aoDesligar: "O histórico de uso fica guardado; o ícone e o chat somem até religar.",
    rotas: ["/frivo-ia", "/api/ia/chat", "/api/ia/pedido", "/configuracoes/frivo-ia", "/configuracoes/memoria-da-empresa", "/api/ia/memoria", "/api/contas-pagar/ler-documento", "/api/manuais", "/equipamentos/manuais"],
    permissoes: [],
  },
];

export const MODULOS_CATALOGO: ModuloCatalogo[] = [...NUCLEO, ...OPCIONAIS];

/** Ids do núcleo — a lista que `empresaTemModulo` responde `true` sem nem olhar o banco. */
export const MODULOS_NUCLEO: string[] = NUCLEO.map((m) => m.id);

/** Ids que a empresa pode desligar. */
export const MODULOS_OPCIONAIS: string[] = OPCIONAIS.map((m) => m.id);

/** Os que nascem DESLIGADOS (sem linha na tabela = fora). */
export const MODULOS_PADRAO_DESLIGADO: string[] = OPCIONAIS.filter((m) => m.padraoDesligado).map((m) => m.id);

/** Os que já têm o gate das 3 camadas valendo: os que a Loja oferece. */
export const MODULOS_COM_GATE: string[] = MODULOS_CATALOGO.filter((m) => m.gateAtivo).map((m) => m.id);

export const moduloCatalogo = (id: string): ModuloCatalogo | null => MODULOS_CATALOGO.find((m) => m.id === id) ?? null;

export const ehModuloNucleo = (id: string): boolean => MODULOS_NUCLEO.includes(id);

export const rotuloModulo = (id: string): string => moduloCatalogo(id)?.nome ?? id;

/* ───────── do RBAC para o módulo ───────── */

/**
 * O módulo de produto a que uma permissão de RBAC pertence — e `null` quando a permissão é de
 * núcleo (ou de um módulo que ainda não tem gate). É por aqui que `exigirPermissao` sabe se
 * precisa conferir o entitlement: uma função, um lugar, nenhum `if` espalhado pelas 500 rotas.
 *
 * Só devolve módulo com `gateAtivo`: enquanto a migração não chega num módulo, a API dele
 * continua exatamente como sempre foi.
 */
export function moduloDaPermissao(modulo: string, acao: string = "visualizar"): string | null {
  for (const m of MODULOS_CATALOGO) {
    if (!m.gateAtivo || m.nucleo) continue;
    for (const [rbac, a] of m.permissoes ?? []) {
      if (rbac === modulo && (a === undefined || a === acao)) return m.id;
    }
  }
  return null;
}

/**
 * Esta permissão do RBAC pertence a um módulo que a empresa DESLIGOU? É a pergunta da matriz de Perfis:
 * a caixa some da tela (a empresa não tem onde usá-la), mas o valor fica guardado no perfil — religando,
 * a caixa volta marcada como estava. Mesma ponte de `moduloDaPermissao`: um lugar só decide.
 */
export function permissaoDeModuloDesligado(desligados: ModulosDesligados | null | undefined, modulo: string, acao: string): boolean {
  const id = moduloDaPermissao(modulo, acao);
  return !!id && !empresaTemModulo(desligados, id);
}

/** O módulo (com gate) dono de uma rota — prefixo mais longo vence. `null` = rota sem gate. */
export function moduloDaRotaModular(pathname: string): string | null {
  let melhor: { base: string; id: string } | null = null;
  for (const m of MODULOS_CATALOGO) {
    if (!m.gateAtivo || m.nucleo) continue;
    if (m.foraDoGate?.some((b) => pathname === b || pathname.startsWith(b + "/"))) continue;
    for (const base of m.rotas ?? []) {
      if ((pathname === base || pathname.startsWith(base + "/")) && (!melhor || base.length > melhor.base.length)) {
        melhor = { base, id: m.id };
      }
    }
  }
  return melhor?.id ?? null;
}

/* ───────── o estado de uma empresa ───────── */

/**
 * Os módulos DESLIGADOS de uma empresa — é só isso que o banco guarda. Um conjunto vazio (a
 * esmagadora maioria) significa "tudo ligado", que é o estado de todo mundo hoje.
 */
export type ModulosDesligados = ReadonlySet<string>;

export const TUDO_LIGADO: ModulosDesligados = new Set<string>();

/**
 * O estado de quem nunca mexeu em nada: só os módulos de PADRÃO DESLIGADO estão fora. É também a resposta quando a
 * leitura do banco falha — os módulos de sempre continuam ligados, e o que nasce desligado nunca liga por engano.
 */
export const ESTADO_PADRAO: ModulosDesligados = new Set<string>(MODULOS_PADRAO_DESLIGADO);

/**
 * Os DESLIGADOS de uma empresa a partir das linhas da tabela: as linhas `ativo = false` e, dos módulos de padrão
 * desligado, os que não têm linha `ativo = true`. Núcleo nunca entra.
 */
export function desligadosDasLinhas(linhas: readonly { modulo: string; ativo: boolean }[]): Set<string> {
  const ligados = new Set(linhas.filter((l) => l.ativo).map((l) => l.modulo));
  const fora = new Set(linhas.filter((l) => !l.ativo).map((l) => l.modulo).filter((m) => !ehModuloNucleo(m)));
  for (const m of MODULOS_PADRAO_DESLIGADO) if (!ligados.has(m)) fora.add(m);
  return fora;
}

/** O módulo está ligado SEM linha na tabela? (todos, menos os de padrão desligado) */
export const ligadoSemLinha = (id: string): boolean => !moduloCatalogo(id)?.padraoDesligado;

/**
 * A pergunta que o sistema inteiro faz. Núcleo é sempre `true` — nem o banco derruba.
 * Módulo que não existe no catálogo também é `true`: id desconhecido não bloqueia ninguém
 * (um dado velho na tabela nunca pode esconder uma tela que existe).
 */
export function empresaTemModulo(desligados: ModulosDesligados | null | undefined, id: string): boolean {
  if (ehModuloNucleo(id)) return true;
  // Id que não está no catálogo (módulo renomeado, linha velha no banco) NUNCA bloqueia: um dado
  // esquecido na tabela não pode esconder uma tela que existe.
  const def = moduloCatalogo(id);
  if (!def) return true;
  // Sem o estado lido: os de sempre ficam ligados; o de padrão desligado, não
  if (!desligados) return !def.padraoDesligado;
  return !desligados.has(id);
}

/**
 * Quem o `id` arrasta junto ao ser desligado: os módulos ligados que dependem dele (em cascata).
 * Desligar Estoque arrasta Compras — senão sobraria um pedido de compra que não consegue dar
 * entrada em lugar nenhum.
 *
 * Só entram na lista os módulos com `gateAtivo` (desde o PR 9, todos os opcionais; a regra fica para o módulo
 * novo que entrar no catálogo antes do gate dele): a dependência de um módulo sem gate fica registrada e vale na
 * hora de LIGAR (`dependenciasFaltando`), mas não é anunciada nem gravada — dizer "vai junto" e ele continuar
 * inteiro no menu seria mentir para quem está desligando. A travessia segue passando por ele, para o caso de
 * alguém depender do dependente.
 */
export function dependentesLigados(desligados: ModulosDesligados, id: string): string[] {
  const fora = new Set(desligados);
  const arrastados: string[] = [];
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const m of MODULOS_CATALOGO) {
      if (m.nucleo || fora.has(m.id) || arrastados.includes(m.id)) continue;
      if ((m.dependeDe ?? []).some((d) => d === id || fora.has(d) || arrastados.includes(d))) {
        arrastados.push(m.id);
        mudou = true;
      }
    }
  }
  return arrastados.filter((m) => moduloCatalogo(m)?.gateAtivo);
}

/** O que falta ligar para o `id` poder ser ligado (dependências desligadas, em cascata). */
export function dependenciasFaltando(desligados: ModulosDesligados, id: string): string[] {
  const faltando: string[] = [];
  const visitar = (alvo: string) => {
    for (const d of moduloCatalogo(alvo)?.dependeDe ?? []) {
      if (!empresaTemModulo(desligados, d) && !faltando.includes(d)) { faltando.push(d); visitar(d); }
    }
  };
  visitar(id);
  return faltando;
}

/**
 * O conjunto EFETIVO de desligados: além das linhas gravadas, todo módulo com gate cuja dependência
 * está desligada (em cascata). A cascata do "desligar" já grava essas linhas — isto cobre a empresa que
 * desligou a base ANTES de o dependente ganhar gate (desligou Equipamentos antes do PMOC ter gate,
 * o Financeiro antes da NFS-e): sem isto, o PMOC continuaria inteiro com Equipamentos desligado.
 */
export function comDependencias(desligados: Iterable<string>): Set<string> {
  const fora = new Set(desligados);
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const m of MODULOS_CATALOGO) {
      if (m.nucleo || !m.gateAtivo || fora.has(m.id)) continue;
      if ((m.dependeDe ?? []).some((d) => fora.has(d))) { fora.add(m.id); mudou = true; }
    }
  }
  return fora;
}

/** O módulo e tudo de que ele depende (em cascata): se qualquer um estiver desligado, ele está. */
export function cadeiaDoModulo(id: string): string[] {
  const cadeia = [id];
  for (let i = 0; i < cadeia.length; i++) {
    for (const d of moduloCatalogo(cadeia[i])?.dependeDe ?? []) if (!cadeia.includes(d)) cadeia.push(d);
  }
  return cadeia;
}

/** A frase que a tela mostra ao desligar algo que arrasta outros. */
export function avisoDependencia(arrastados: string[]): string {
  if (!arrastados.length) return "";
  const nomes = arrastados.map(rotuloModulo);
  const lista = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
  return `${lista} ${nomes.length === 1 ? "depende" : "dependem"} deste módulo e ${nomes.length === 1 ? "será desligado" : "serão desligados"} junto. Nada é apagado: religando, tudo volta como estava.`;
}

/** Mensagem única da API quando o módulo está desligado (a tela mostra tal e qual). */
export const MSG_MODULO_DESLIGADO = (id: string) =>
  `O módulo ${rotuloModulo(id)} está desligado para esta empresa. Ligue em Configurações para usar de novo.`;
