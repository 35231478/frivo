# Opções de Configurações: o que cada uma faz

O que liga, desliga, limita ou escreve algo padrão no Frivo, opção por opção: onde se grava, o padrão, o limite, onde age e o teste que prova o efeito.

- **App:** se a opção muda algo no app do colaborador.
- **Prova:** arquivos de `tests/unit`. "—" quando não há efeito a provar.
- **Opção nova:** ligue de verdade, ponha a coluna aqui, entre crases, e prove os dois sentidos. `tests/unit/opcao-com-uso.test.ts` reprova a que não age e a que falta nesta tabela.
- **Passado:** opção que muda o que já existe diz isso na tela, antes de salvar.
- **Quem grava:** Configurações › gerenciar. Sem ela, a tela abre só para leitura. Cadastros seguem a permissão própria.

## Empresa, usuários e acesso

| Tela | Opção | Campo | Padrão | Limite | Onde age | App | Prova |
|---|---|---|---|---|---|---|---|
| Dados da empresa | Logomarca | `empresa.logo` | vazia | recorte / tipo pelos bytes e tamanho (/api/empresa/logo) | documentos, e-mails, portal | relatório | logo-pedido-malfeito, saida-mensagens-e-logo |
| Dados da empresa | CNPJ | cnpj | cadastro | formato / válido, único, travado com nota autorizada | timbre, notas, Asaas (app/api/empresa/route.ts) | não | cf-decisoes-ui |
| Dados da empresa | Razão social, Nome fantasia, E-mail, Telefone | nome, `nomeFantasia`, email, telefone | cadastro | 2 a 200 / igual; e-mail válido | timbre (lib/pdf/timbre), e-mails (lib/email-empresa.ts) | relatório | principio7-ui |
| Dados da empresa | Celular, Site | celular, site | vazio | formato / texto livre | padrão do WhatsApp e do site do QR (lib/qr-config-regra.ts); rodapé do e-mail | não | decisoes-config |
| Dados da empresa | CNAE principal | `cnaePrincipal` | vazio | exige Financeiro › Fiscal na tela e no servidor | NFS-e de serviço sem CNAE próprio | não | nfse-cnae-empresa-pg |
| Dados da empresa | Data de fundação | `dataFundacao` | vazia | não futura | Só informativo: fica no cadastro da empresa | não | diferencas-cadastros-pg |
| Dados da empresa | Regime de tributação | `EmpresaFiscal.regimeTributario` | vazio | Fiscal + módulo | notas (mesmo dado dos Dados fiscais) | não | diferencas-cadastros-pg |
| Dados da empresa | Minha empresa vende (Produto / Serviço) | `vendeProduto`, `vendeServico` | ambos | ao menos um | Mostra a inscrição estadual ou a municipal no próprio cadastro | não | diferencas-cadastros-ui |
| Dados da empresa | Inscrição estadual | `inscricaoEstadual` | vazia | 30 | orçamento, NF-e (lib/nfe/nota-nfe.ts), timbre, pedido de compra | não | proposta-corporativa |
| Dados da empresa | Endereço | endereco... lat/lng | vazio | CEP, município IBGE | distância, NFS-e, relatório | sim (relatório) | nfse-cnae-empresa-pg, mapa-posicao-pg |
| Dados da empresa | Dados bancários e Chave PIX | banco*, `pixChave` | vazio | 80/20/30/30/120/120 | orçamento (lib/orcamentos/dados-bancarios.ts), e-mail e cobrança | não | orcamento-ajustes-pg, orcamento-nome-banco |
| Dados da empresa | Responsáveis técnicos / Tornar principal | `responsavelTecnicoId` | vazio | servidor: RT ativo da empresa | padrão de documento novo (lib/orcamentos/padroes-server.ts, lib/rt/responsaveis-server.ts) | não | responsaveis-tecnicos-pg, responsaveis-tecnicos-ui, responsavel-padrao |
| Documentos da empresa | Avisar (dias antes) | `documentoEmpresaConfig`.`avisoDias` | 15 | 1 a 180 na tela e no servidor | situação Vencendo, Pendências e sino (lib/documentos-empresa/servidor.ts) | não | documentos-empresa-regras, documentos-empresa-pg |
| Documentos da empresa | Sites de emissão por tipo | `sites` | catálogo | servidor: http(s), 500; vazio = padrão | botão Emitir (tipos.ts) | não | documentos-empresa-regras |
| Horário comercial | Expediente por dia + início/fim | `horarioComercial` | seg a sex 8h às 18h | ao menos 1 dia, fim > início | jornadaDaEmpresa: prazo do contrato, sugestão de horário, fila do PMOC, alarme e resposta do WhatsApp, atividade esquecida, orçamento a fazer, urgência do portal | sim (aviso de atividade esquecida) | prazos-pr4, prazos-pr4-pg, prazos-pr4-ui, whatsapp-pr5-pg |
| Horário comercial | Folga entre locais (min) | `agendaFolgaMin` | 30 | 0 a 240 | fila do cronograma do PMOC (lib/pmoc-cronograma-server.ts) | indireto | decisoes-pmoc-d19-d21-pg |
| Horário comercial | Almoço padrão | `agendaAlmocoInicio`, `agendaAlmocoFim` | 12 a 13 | os dois ou nenhum, fim > início | Fila do cronograma do PMOC, para quem não tem intervalo na jornada | indireto | decisoes-pmoc-d19-d21-pg |
| Horário comercial | Hora padrão da agenda | `agendaHoraPadrao` | 08 | HH:MM | OS nova, visitas, obras, PMOC, IA | indireto | agenda-hora-padrao, agenda-hora-padrao-pg |
| Feriados | Nome, Data, Repete todo ano, ativo | feriado.* | não repete, ativo | 80; servidor recusa nacional e repetido | Jornada da empresa (lib/atendimento/prazo-server.ts), OS da obra, Agenda e Linha do tempo | sim (jornada) | feriados-pg |
| Módulos | Veículos, Compras, Equipamentos, QR Codes, PMOC, Estoque, Obras, Retorno programado, Orçamentos, Contratos, Financeiro, NFS-e, Folha, Desempenho, Admissão, Documentos, Documentação da equipe, App do colaborador, Mapa, Portal, Relatórios gerenciais | EmpresaModulo | ligado | só administrador; os dependentes caem juntos | menu, página, API, sino (sino-server.ts), push, painel, busca (lib/busca/global.ts), portal, app | sim | modulos-app-pg, modulos-comercial-pg, modulos-desempenho-pg, config-modulo-desligado-pg |
| Módulos | Leads do site, Atendimento pelo WhatsApp, Documentos da empresa, Licitações, Frivo IA | EmpresaModulo | desligado | só administrador | Menu, página e API do módulo. O lead do site continua guardado com a chave desligada | Frivo IA e leads: não | modulos-comercial-pg, frivo-ia-prova-pg |
| Frivo IA | Nível de cada ação (20) | ia_autonomia | 2 | Teto 2; gerar OS do PMOC, 3; servidor e banco | chat (ferramentas-acoes.ts), Confirmar (api/ia/acoes), semana, rotina do nível 3 | não | frivo-ia-acoes-pg, frivo-ia-semana-pg |
| Frivo IA | Limite de gasto no mês (US$) | `iaLimiteMensalUsd` | US$ 50 | 1 a 5.000 na tela e no servidor; vazio volta ao padrão | Toda chamada da IA a pedido de alguém: chat, orçamento, leitura de documento e textos (lib/ia/limite-mes.ts) | não | orcamento-ia-pg, frivo-ia-prova-pg |
| Tela inicial | Escritório / App | `telaInicialEscritorio`, `telaInicialCampo` | Agenda / Meu dia | catálogo na tela e no servidor | /inicio (lib/inicio/servidor.ts) | sim | tela-inicial, tela-inicial-pg, tela-inicial-ui |
| Numeração | Próximo número (11 tipos) | numeracao | maior + 1 | maior + 1 a 999.999.999 | próximo documento de cada tipo | não | numeracao, numeracao-pg, numeracao-renovacao-d3 |
| Implantação | Não se aplica / reabrir etapa | `implantacaoDispensadas` | nenhuma | só administrador | progresso da implantação (lib/implantacao/etapas.ts) | não | implantacao-1, implantacao-1-pg |
| Exportar dados / Encerrar conta | ações | exportação; encerramento | prazo 90 dias (painel do dono, 30 a 365) | só ADMIN | cópia; reativação | não | exportar-dados-pg, encerrar-conta-pg |
| Usuários | Nome, Perfil de acesso, ativo | usuario.* | convite 72 h | travas em lib/cadastros/especificos.ts | sessão conferida a cada requisição | sim | perfil-acesso-login-pg, usuarios-cartoes-ui, usuarios-convite-ui |
| Usuários | Avisos por e-mail | email:tipos | 5 ligados, 2 desligados | servidor só tipos do perfil | desligaramEmail e rotinas | não | notificacoes-email-pg, avisos-email-financeiros-pg |
| Perfis de acesso | Matriz módulo/ação | permissoes | vazia | servidor barra autopromoção | Menu, página e API | sim | permissoes, perfis-decisoes-pg |
| Perfis de acesso | Ver só os próprios / Sem CPF | `verSoProprios`, `ocultarDadosPessoais` | não | — | escopo das listas; dados do colaborador | não | escopo-proprios, perfis-decisoes-pg |
| Perfis de acesso | Exigir verificação em duas etapas | `exigirDoisFatores` | não (Contador novo: sim) | — | login e sessão (lib/acesso/dois-fatores-obrigatorio.ts) | sim | dois-fatores-obrigatorio-pg |
| Perfis de acesso | Tipo, Cor, Descrição | tipo, cor, descricao | Personalizado | lista | Contador = somente leitura e limite de 2; demais = modelo de permissões | sim | perfil-contador-pg |
| Contador | Convidar, reenviar, revogar | login + perfil | — | 2 contadores | acesso; pacote só com Financeiro ligado | não | contador-convite-pg, pacote-contador-pg |
| ARTs (/arts › Renovação da ART) | Mandar a renovação; Aviso; Lembrete; E-mail do escritório | `artRenovacaoAuto`, `artAvisoDias`, `artLembreteDias`, `artEmailEscritorio` | não; 30; 7; vazio | servidor: 1 a 120, 0 a 60, lembrete < aviso | rotina diária (lib/arts/renovacao-server.ts) | não | arts-pg |
| Meu perfil | Notificações do aparelho | push:tipos | ligadas | servidor só tipos permitidos | lib/push/servidor.ts | sim | push-regras, push-pg |
| Meu perfil | Resumo da manhã | `ResumoManhaConfig`: `ativo`, `hora`, `canal`, `telefone` | desligado, 7h | 5 a 9 h, celular 10 a 13 dígitos | cron resumo-manha | não | resumo-manha, resumo-manha-pg, resumo-manha-voz-ui |

## Equipe de campo

| Tela | Opção | Campo | Padrão | Limite | Onde age | App | Prova |
|---|---|---|---|---|---|---|---|
| App | Exibir dados do cliente no app | `appExibirDadosCliente` | ligado | sim/não | Cartão, ficha, conversa, acompanhante e avisos no celular saem sem o cliente | sim | config-app, config-app-avisos-cliente-pg |
| App | Esconder valor de produtos e serviços | `appEsconderValores` | ligado | sim/não | lib/execucao/ficha-equipamento.ts | sim | padronizacao-leva4b-pg, app-colaborador-ui |
| App | Marca d'água | `appMarcaDagua` | ligado | sim/não | components/tecnico captura.tsx | sim | config-app, app-foto-em-pe-ui |
| App | Identificador da OS | `appMarcaDaguaOs` | ligado | sim/não | captura.tsx | sim | config-app |
| App | Local (na marca) | `appMarcaDaguaEndereco` | desligado | sim/não | captura.tsx | sim | config-app |
| App | Coordenadas (na marca) | `appMarcaDaguaCoordenadas` | desligado | sim/não | captura.tsx | sim | config-app, app-p01-localizacao |
| App | Foto somente pela câmera | `appFotoSomenteCamera` | desligado | sim/não | Câmera do app e servidor, que recusa a galeria. Fora: fotos gerais, cupom e conversa | sim | leva-campo-t2-pg, app-colaborador-ui |
| App | Fotos gerais por OS | `appFotosGeraisLimite` | 60 | 1 a 300 na tela e no servidor | acoes.ts; fotos-os.tsx | sim | leva-campo-t2-pg, leva-campo-t2-fotos |
| App | Campo de conclusão obrigatório | `appConclusaoObrigatoria` | desligado | sim/não | sync.ts (422); execucao.tsx | sim | app-p03-revisar-resumo-ui |
| App | Permitir cadastrar equipamento em campo | `appCadastrarEquipamento` | ligado | sim/não | permissao-equipamento.ts; cadastro-campo.ts | sim | cadastro-campo, app-p05-permissao-equipamento-pg |
| App | Permitir desvincular | `appDesvincularEquipamento` | ligado | sim/não | desvincular-equipamento.ts (403) | sim | leva-campo-t5-pg |
| App | Avisar o cliente | `appAvisarCliente` | ligado | sim/não | Desligado, A caminho some e o cliente não recebe aviso; Cheguei continua | sim | prazos-pr4-pg, tecnico-o-que-levar |
| App | O que levar | `appOQueLevar` | ligado | sim/não | rotas agenda, atividades, meu-dia | sim | tecnico-o-que-levar, tecnico-o-que-levar-pg |
| App | Lançar despesas pelo app | `appLancarDespesas` | ligado | sim/não | lib/execucao/despesas.ts (403); app despesas.tsx | sim | app-campo-leva2-despesas-pg, app-p23-despesa-recusada-pg |
| App | Perguntar quem está junto | `appPerguntarPresentes` | ligado | sim/não | presentes-server.ts | sim | a9-presentes-pg |
| App | Atividade esquecida: Avisar depois de | `appAlertaAndamentoHoras` | 4 h | 1 a 24 na tela e no servidor | andamento-server.ts (push); execucao.tsx | sim | app-campo-leva1-pr2, app-campo-leva1-pr2-pg |
| App | OS simultâneas | `appOsSimultaneas` | mesmo local | 3 opções | simultaneas-server.ts; simultaneas.tsx | sim | leva-campo-t4-simultaneas, leva-campo-t4-simultaneas-pg |
| App | O técnico corrige dados do equipamento | `appCorrigirEquipamento` | com conferência | 3 opções | alteracoes-campo-server.ts | sim | app-p05-permissao-equipamento-pg, app-etiqueta-sem-sinal-pg |
| App | Localização do técnico | `appRastrearLocalizacao` | só na chegada | opções | localizacao-modo.ts; posicao-server.ts | sim | mapa-posicao, mapa-posicao-pg |
| App | Raio da chegada | `appRaioChegadaM` | 150 m | 30 a 1000, 0 = sem pergunta | posicao-server.ts; app/tecnico/page.tsx | sim | app-chegada-gps-pg |
| App | Exigir localização ativa | `appExigirLocalizacao` | desligado | sim/não | app/tecnico/page.tsx | sim | mapa-posicao, mapa-posicao-pg, mapa-ui |
| App | Notificações no celular (7 avisos: Obrigatório, Opcional, Desligado) | `appPushRegras` | 5 obrigatórias; aceite e despesa opcionais | 3 opções | lib/push/servidor.ts; api/push/preferencias | sim | push-pg, notificacoes-gestao-pg |
| App | Conversa entre as equipes da OS | `conversaOsAtiva` | ligado | sim/não | lib/chat/conversa-os-servidor | sim e computador | a26-continuidade-ui, a26-continuidade-pg |
| App | Só leitura depois de | `conversaOsDiasLeitura` | 30 dias | 0 a 365 dias | lib/chat/conversa-os-servidor | sim e computador | a26-continuidade-pg |
| App | Apenas um dispositivo ativo | `appUmDispositivo` | ligado | sim/não | lib/sessao-ativa.ts | sim | sessao-ativa, sessao-loop |
| App (fora da tela) | Medir o uso do app | `appMedirUso` | — | sim/não | Nada: o app ainda não mede. A chave e o painel saíram da tela | não | metricas-app-ui |
| Checklists | Checklist obrigatório no app | `checklistDiarioAtivo`, `checklistDiarioDesde` | desligado | exige dia e modelo (servidor.ts) | regras.ts `diaExigeChecklist`; porteiro do app | sim, sem conexão | checklist-diario, checklist-diario-pg, checklist-diario-app |
| Checklists | Dias | `checklistDiarioDias` | seg a sex | 1+ dia | regras.ts `diaExigeChecklist`; `desde` protege o passado | sim | checklist-diario, fr4-frequencia-checklist |
| Checklists | Modelo | `checklistDiarioTemplateId` | vazio | obrigatório ao ligar | servidor.ts | sim | checklist-diario-pg |
| Checklists | Quem faz (todos ou escolhidos) | `checklistDiarioTodos`, `checklistDiarioTecnicos` | todos | sim/não | regras.ts `colaboradorObrigado` | sim | checklist-diario |
| Admissão | Documentos pedidos e Obrigatório | `documentos` | lista padrão | lista | O que a pessoa envia pelo link | não (link público) | admissao-pg, admissao-regras |
| Admissão | Modelo do contrato | `contratoModelo` | padrão do sistema | texto | Contrato gerado na admissão | não | admissao-entrega-pg |
| Admissão | Validade do convite | `validadeDias` | 7 | 1 a 60 na tela e no servidor | Convites novos | não | admissao-pg |
| Admissão | Experiência e Prorrogação | `experienciaDias`, `experienciaProrrogacaoDias` | 45 / 45 | 0 a 90 na tela e no servidor | Contrato de experiência da admissão; painel e aviso do fim da experiência | não | admissao-regras, admissao-experiencia-pg |
| Admissão | Orientações | `orientacoes` | texto | texto | Página que a pessoa abre pelo link | não | admissao-pg |
| Admissão | Assinatura reforçada: Usar | `assinaturaReforcada` | desligado | sim/não | Contrato da admissão e documentos gerados na ficha: visto por parte, desenho e localização | não (link público) | assinatura-reforcada-pg, assinatura-reforcada-ui |
| Admissão | Nome e Cargo do representante | `representanteNome`, `representanteCargo` | vazio | texto; obrigatórios com a assinatura reforçada | Quem assina pela empresa no documento | não | assinatura-reforcada, assinatura-reforcada-pg |
| Admissão | Documentos junto com o contrato: modelo, cargos, Obrigatório | `documentosAssinar` | vazio | lista; só com a assinatura reforçada ligada | Admissão assinada a partir daí; a já assinada não muda | não | admissao-varios-documentos-pg, admissao-varios-documentos-ui |
| Modelos | Nome, tipo, texto | nome, tipo, texto | — | texto até 20.000 | Documento novo; o emitido não muda | não | documentos-modelos-pg |
| Modelos | Tem lista de itens | `temItens` | desligado | sim/não | Documento novo; o emitido não muda | não | documentos-modelos-ui |
| Modelos | Gaveta | categoria | por tipo | lista | Documento novo; o emitido guarda a dele | não | documentos-modelos-pg |
| Modelos | Validade | `validadeDias` | vazio | 1 a 3650 na tela e no servidor | Documento novo; o emitido guarda a dele | não | documentos-modelos-pg |
| Modelos | Pede assinatura | `exigeAssinatura` | ligado | sim/não | Documento novo; o emitido guarda a dele | não | documentos-modelos-pg |
| Cargos | Nome, Descrição, situação | cargo.* | ativo | nome obrigatório | colaborador; regras, tetos e divisão da comissão; mão de obra prevista | não | comissoes-pg, com2-executor-pg |
| Colaborador | Jornada: faixas (dias, entrada, saída, intervalo) | `jornadaFaixas` | seg-sex 08-17 | validado nos dois; acima de 44 h/semana ou 10 h/dia só avisa | documentos; fila de visitas (fila-de-visitas-server.ts); ausência (lib/operacao/ausencia.ts); chat; sinal do reembolso | não | pj4-colaborador-admissao-pg |
| Colaborador | Jornada: escala (texto) | `jornadaEscala` | vazio | 80 letras | só texto de documentos; não entra em conta | não | pj4-colaborador-admissao-pg |
| Desempenho | Grupo: nome, O que o grupo mede, participantes | desempenho_perfil | 4 iniciais | 2+ letras; tipo travado após ter regra | painel.ts, medicao-server.ts | não | desempenho-pg |
| Desempenho | Pesos prazo, relatório, avaliação | peso* | 40/30/30 | 0 a 100, soma 100 na tela e no servidor | regras.ts | não | desempenho-regras |
| Desempenho | Relatório completo exige foto antes e depois | `exigirFotoAntesDepois` | ligado | sim/não | regras.ts | não | desempenho-regras, prazos-pr3-pg |
| Desempenho | Meta mínima, descontos por retorno e reclamação | `metaMinima`, penalidade* | — | 0 a 100 na tela e no servidor | regras.ts | não | desempenho-regras, desempenho-fechamento |
| Desempenho | Faixas (nome, mínimo, valor) | faixas | — | até 6; mínimo >= meta; 0 a 1.000.000 | regras.ts | não | desempenho-regras |
| Desempenho | Prazo do retorno (dias) | `retornoDias` | 30 | 1 a 365 na tela e no servidor | retornos-server.ts; executor-server.ts (Comissões); climatizacao-server.ts | não | cf-decisoes-pg, desempenho-pg |
| Desempenho | Tipos de OS que contam como retorno | desempenho_tipo_retorno | corretiva | lista | Retornos do Desempenho e das Comissões | não | cf-decisoes-pg |
| Desempenho | Modo TV (gerar, trocar, desligar) | `tvToken` | desligado | — | /relatorio/desempenho/[token] | não | desempenho-pg, prazos-pr3-pg |
| Folha do mês | Vira conta (10 itens) | `folhaFinanceiro` (itens) | ligado; INSS desligado no Simples/MEI | sim/não | lib/folha/financeiro.ts `montarPrevia` | não | folha-financeiro, folha-financeiro-pg |
| Folha do mês | Categoria, Centro de custo, Fornecedor | itens.*.*Id | — | cadastro da empresa | `montarPrevia` | não | folha-financeiro-pg |
| Folha do mês | Vencimento | itens.*.vencimento | por item | dia 1 a 31; dia útil até o 15º | `vencimentoDoItem` | não | folha-financeiro |
| Folha do mês | Categoria das horas extras, do bônus | `categoriaHoraExtraId`, `categoriaBonusId` | a do salário | cadastro | `rateioDaConta` | não | folha-financeiro |
| Folha do mês | Guia de cada encargo | encargos | pelo nome | 4 destinos | `destinoDoEncargo` | não | folha-financeiro |
| Folha do mês | Pago em (cada benefício) | itens.*.pagoEm | cartão | cartão ou direto; exceção na ficha e no mês | `montarPrevia` | não | folha-do-mes-pg |
| Folha do mês | Avisar no sino antes do vencimento do salário | diasAviso | 3 | 0 (sem aviso) a 15 | lib/folha/mes.ts `mesDoAviso` | não | folha-mes, folha-do-mes-pg |
| Encargos | Modelo: nome, tipo, padrão do tipo, itens % | modelo_encargos | modelos do sistema | 0 a 100 por item, até 20 itens; soma livre | lib/folha/server.ts `modeloAplicado`; custo das obras | não | folha-calculo, rotas-folha |
| Reembolso | Quando reembolsar | `reembolsoConfig` (todas as opções de reembolso) | junto com o salário | 4 opções | lib/reembolso/config.ts; servidor.ts | sim (texto) | reembolso-regras, reembolso-pg |
| Reembolso | Dia do salário | tipo e dia | 5º útil | útil 1 a 20, fixo 1 a 31 | config.ts | sim (texto) | reembolso-regras |
| Reembolso | Dia da semana | `diaSemana` | sexta | 7 | config.ts | sim (texto) | reembolso-regras |
| Reembolso | A cada (dias) | `cadaDias` | 15 | 1 a 60 na tela e no servidor | config.ts | sim (texto) | reembolso-regras |
| Reembolso | A partir de | base | 2027-01-01 | data real, até 1 ano à frente | Base do reembolso a cada N dias | — | config-comissoes-tela-ui, reembolso-regras |
| Reembolso | Fechamento antes da data | `antecedenciaDias` | 3 | 0 a 30 na tela e no servidor | config.ts | não | reembolso-regras |
| Reembolso | Forma de pagamento | `formaPagamento` | PIX | 2 | servidor.ts | não | reembolso-pg |
| Reembolso | Centro de custo | `centroCustoId` | vazio | cadastro | servidor.ts; despesa-campo-conta-server.ts | não | reembolso-pg |
| Reembolso | Exigir a OS | `exigeOs` | desligado | sim/não | lib/execucao/despesas.ts (422) | sim | app-campo-leva2-despesas-ui, reembolso-pg |
| Reembolso | Exigir a foto do cupom | `exigeFoto` | ligado | sim/não | lib/execucao/despesas.ts (422); escritório isento por decisão | sim | app-campo-leva2-despesas-pg |
| Reembolso | Avisar despesa lançada depois de | `diasAtrasoSinal` | 7 | 1 a 60 na tela e no servidor | Sinal da despesa, também nas já lançadas (a tela avisa) | não | reembolso-regras |
| Reembolso | Limites por categoria (por despesa, por dia) | limites | vazio | até 100.000 | Aviso no app e sinal da despesa, também nas já lançadas (a tela avisa) | sim | reembolso-regras |
| Despesas de campo | Categorias das despesas de campo | `despesasCampoCategorias` | automático | cadastro | servidor.ts | não | despesa-campo-empresa-pg |
| Comissões | Liberar a comissão | `comissaoQuando` | no recebimento | lista | servidor.ts (congela na aprovação) | extrato | comissoes-pg |
| Comissões | Base líquida de impostos | `comissaoLiquidaImpostos` | desligado | sim/não | servidor.ts; executor-server.ts | extrato | comissoes-pg |
| Comissões | Vencimento | `comissaoVencimentoTipo`, `comissaoVencimentoDia` | 5º útil | útil 1 a 20, fixo 1 a 31 na tela e no servidor | fechamento-server.ts (próximos) | não | comissoes-pg |
| Comissões | Liberar a comissão do técnico | `comissaoExecutorQuando` | na conclusão da OS | lista | executor-server.ts | extrato | com2-executor-pg |
| Comissões | Prazo do retorno (dias) | `comissaoRetornoDias`, `retornoDias` | 30 | 1 a 365 na tela e no servidor | Revisão da comissão, também de serviço já feito (a tela avisa). O mesmo prazo do Desempenho | não | com2-executor-pg, config-comissoes-passado-pg |
| Comissões | Tipos de OS que contam como retorno | desempenho_tipo_retorno | corretiva | lista | A mesma lista do Desempenho | não | cf-decisoes-pg, config-comissoes-passado-pg |
| Comissões | Renovação também gera | `comissaoRenovacaoGera` | desligado | sim/não | contrato-server.ts | não | com12-contrato-pg |
| Comissões | Teto mensal (pessoa, cargo) | `comissaoTeto` | vazio | até 10.000.000 | servidor.ts | extrato | pj4-cenarios-comissoes-pg, com2-executor-pg |
| Comissões | Regra: quem recebe, sobre, para quem, calculado como, valor | ComissaoRegra | — | 0 a 100%; até R$ 10.000,00 por item e R$ 100.000,00 por contrato | Comissão nova. A regra do técnico alcança OS já atendidas, e a tela diz quantas | extrato | comissoes, config-comissoes-passado-pg |
| Comissões | Regra: divisão, % por cargo | divisao | igual | 4 opções | `comissoesDaUnidade` | extrato | com2-executor, a9-presentes-pg |
| Comissões | Regra: tipo de contrato, meses | `tipoContrato`, meses | 3 meses | 0 a 120 | contrato-server.ts | não | com12-contrato-regras |
| Comissões | Regra: ativar e inativar | ativo | ativa | — | Inativar mantém a comissão já prevista de quem fez o serviço | extrato | config-comissoes-passado-pg |
| Cargos | CBO | `cargo.cbo` | vazio | 6 números | Ficha de Admissão e documentos com o campo CBO | não | documentos-modelos-pg |
| App | Mostrar o atendimento anterior de outra OS | `appAnteriorOutrasOs` | ligado | sim/não | Atendimento anterior no app | sim | app-p08-anterior-outras-os-pg, config-app-chaves-ui |
| App | Opções do local da unidade externa | `appLocaisExterna` | lista padrão | lista de textos | Toque rápido no campo Local | sim | app-unidade-externa-pg, config-app-chaves-ui |
| App | Assumir visita de colega | `appAssumirVisita` | desligado | sim/não | Visitas da equipe, no Hoje, e o servidor (lib/tecnico/assumir-visita-server.ts) | sim | assumir-visita-pg, assumir-visita-ui, config-app |
| App | Situação do equipamento; Exigir a foto do problema | `appSituacaoEquipamento` | padrão do sistema | 3 opções; sim/não | Equipamento pronto no app | sim | app-situacao-equipamento-pg, config-app-chaves-ui |
| App | Guiar o primeiro acesso, item a item | `appPrimeiroAcesso` | ligado | 3 opções por item | Passos do primeiro acesso | sim | app-primeiro-acesso-pg, config-app-chaves-ui |
| App | Regras da sugestão do tipo de equipamento (sem tela) | `appTipoEquipamentoRegras` | padrão do sistema | — | Sugestão do tipo de equipamento no app | sim | app-tipo-equipamento-pg |
| App (fora da tela) | Contatos do cliente | `appExibirContatosCliente` | — | — | Nada: decisão de 19/12, vale Exibir dados do cliente | sim | config-app |

## Operação

| Tela | Opção | Campo | Padrão | Limite | Onde age | App | Prova |
|---|---|---|---|---|---|---|---|
| Tipos de OS | Cor | `TipoOs`: `cor` | paleta | — | lib/os/cor-tipo-os.ts, usada por lib/tecnico/linha-os.ts e telas | sim | app-p14-cor-tipo-os |
| Tipos de OS | Exige equipamento para concluir | `exigeEquipamento` | ligado | — | Recusa concluir a OS sem equipamento, no computador e no app | sim | app-acompanhante-orcamento-pg |
| Tipos de OS | Prazo padrão (dias) | `prazoExecucaoDias` | vazio | 0 a 365 | Prazo da OS nova, venha da tela, do PMOC, do orçamento, da pendência, da obra ou da agenda | sim (nova OS) | nova-os-ajustes, pmoc-cronograma-pg, config-regras-os-age-pg |
| Tipos de OS | Ao concluir, pedir orçamento | `pedirOrcamento` | desligado | — | lib/orcamentos/pendencia.ts; pendencia-server.ts | não | r5-pendencia-pg, leva-campo-t4-orcamento-pg |
| Tipos de OS | Usar a equipe do contrato | `usarEquipeContrato` | pelo uso em cronograma | — | lib/contratos/equipe-preventiva-server.ts; lib/pmoc-executor.ts | sim | contrato-equipe-preventiva |
| Tipos de OS (App) | Abas do equipamento no app | `etapasEquipamento` | — | — | components/tecnico/equipamento.tsx; lib/os/perfil-tipo-os.ts | sim | app-a1-camera-antes-depois, app-a1-camera-antes-depois-ui |
| Tipos de OS (App) | Aba Materiais no app | `abaMateriais` | — | — | lib/tecnico/abas-os.ts; equipamento.tsx | sim | app-a17-materiais-concluir |
| Tipos de OS (App) | Usar o checklist geral | `checklistGeral` | — | — | lib/checklist/modelos-server.ts | sim | app-a1-camera-antes-depois-ui |
| Tipos de OS (App) | Materiais ao concluir | `materiaisAoConcluir` | pela aba Materiais | — | lib/tecnico/materiais-concluir.ts; sync.ts; fila da conferência | sim | a17-materiais-pg, app-a17-materiais-concluir-pg |
| Tipos de OS (App) | Acompanhado por, ao concluir | `acompanhanteAoConcluir` | — | — | lib/execucao/acompanhante.ts | sim | app-acompanhante-orcamento, app-acompanhante-orcamento-pg |
| Tipos de OS (App) | Orçamento pela situação do equipamento | `orcamentoPelaSituacao` | — | — | lib/tecnico/precisa-orcamento.ts; lib/execucao/precisa-orcamento.ts | sim | app-acompanhante-orcamento, app-acompanhante-orcamento-pg |
| Tipos de OS (App) | Avisar equipamentos não atendidos | `avisarNaoAtendidos` | — | — | lib/tecnico/conferir-conclusao.ts | sim | reabrir-concluir-contagem-ui |
| Tipos de OS (App) | Fotos de antes e de depois por equipamento (mínimo) | `fotosAntesMinimo`, `fotosDepoisMinimo` | 1 / 1 | 0 a 10 | O equipamento não conta como concluído no app abaixo do mínimo | sim | app-fotos-minimas, app-fotos-minimas-pg |
| Tipos de equipamento | Nome, ícone, observações | nome, icone | automático | — | seletor e desenho do tipo | sim | padronizacao-leva1-ui |
| Tipos de equipamento, checklist | Tipo de resposta, unidade | `tipoResposta`, unidade | OK / Atenção / Não se aplica | — | lib/execucao/pendencias.ts | sim | app-camera-unica-ui |
| Tipos de equipamento, checklist | Mínimo e máximo esperado | `valorMin`, `valorMax` | vazio | número | só alerta, não trava (é o que a tela propõe) | sim | d10-checklist-modelos-ui |
| Tipos de equipamento, checklist | Foto | `pedirFoto` | desligado | — | lib/execucao/pendencias.ts; atenção sempre pede | sim | app-acompanhante-orcamento, antes-de-comecar-ui |
| Tipos de equipamento, checklist | Observação | `pedirObservacao` | desligado | — | lib/execucao/pendencias.ts | sim | antes-de-comecar-ui |
| Tipos de equipamento, checklist | Vale para os tipos de OS (modelo) | `ChecklistModelo.tiposOsIds` | — | 1 a 100 | lib/checklist/modelos.ts; a data de criação do modelo protege a visita antiga | sim | d10-checklist-tipo-os-pg |
| Tipos de equipamento, formulários | Obrigatório ao concluir | obrigatorio | desligado | — | lib/execucao/pendencias.ts; dados.ts | sim | execucao-os-regras |
| Formulários | Visibilidade: Público / Interno | visibilidade | Público | — | Interno não sai no relatório, no PDF nem no link do cliente | sim (preenchido lá) | formulario-interno-pg, formularios-relatorio |
| Formulários | Formulário avaliado | avaliado | desligado | — | lib/relatorios-operacional/formularios-server.ts | não | decisoes-n8-n10-ui |
| Formulários | Pontos da opção | opções do campo | vazio | -1000 a 1000 | Pontuação do relatório, só no Formulário avaliado | não | decisoes-n8-n10-ui |
| Formulários | Campo obrigatório | `campo.obrigatorio` | desligado | — | lib/execucao/pendencias.ts | sim | execucao-os-regras |
| Formulários | Campo: mínimo e máximo | min, max | vazio | número | só alerta | sim | d10-checklist-modelos-ui |
| Formulários, vínculos | Obrigatório ao concluir | `obrigatorioConcluir` | desligado | — | lib/execucao/dados.ts; pendencias.ts | sim | execucao-os-regras |
| Formulários, vínculos | Obrigatório ao impedir | obrigatorio_impedir | — | — | Nada: saiu da tela. O gravado fica | não | — |
| Regras da OS | Mostrar o andamento ao vivo | `osAndamentoAoVivo` | ligado | — | lib/os/lista-server.ts; andamento-ao-vivo-server.ts | não | andamento-ao-vivo-a19-pg, andamento-ao-vivo-a19-ui |
| Regras da OS | Pedir avaliação do cliente | `aceitePedirAvaliacao` | ligado | — | lib/os/aceite-server.ts; confirmar-recebimento-server.ts | link do cliente | os-aceite-pg |
| Regras da OS | Exigir prestação de contas de material para concluir a OS | `osExigirPrestacaoMaterial` | desligado | — | Recusa concluir a OS e segura o Faturar e o Faturar o mês | sim | estoque-e42-consumo-pg, estoque-e43-devolucao-pg, config-regras-os-age-pg |
| Regras da OS | Preencher os equipamentos previstos pelo orçamento | `osPrevistoDoOrcamento` | ligado | — | gerar-os-server.ts; editar-venda-server.ts | reflete | previsto-vinculado-a25-pg |
| Regras da OS | Garantia do serviço (dias) | `garantiaServicoDias` | 90 | 0 a 3.650 na tela e no servidor | Garantia da OS, também das já concluídas (a tela avisa) | não | garantia-retorno-pg, config-regras-os-age-ui |
| Conferência e estoque | Conferir materiais das OS concluídas | `conferirMateriais`, `conferenciaDesde` | ligado | — | lib/materiais/conferencia-server.ts; rotas-por-configuracao.ts | não | os-a-faturar-pg, a17-materiais-pg |
| Conferência e estoque | Quais OS passam pela conferência | `conferenciaQuais` | Todas | Todas / Só com destaque | conferencia-server.ts (idsNaFila) | não | os-conferencia-etapa, os-a-faturar-pg |
| Conferência e estoque | Faturar espera a conferência | `faturarEsperaConferencia` | ligado | — | Segura o Faturar da OS, a medição, o material de campo e o Faturar o mês | não | faturar-avulso-pg, config-regras-os-age-pg |
| Conferência e estoque | Destacar quando o lançado passar do previsto em (%) | `materiaisToleranciaPct` | 50 | 1 a 1000 na tela e no servidor | montarItens, destaquesDaOs | não | a17-materiais-pg |
| Conferência e estoque | Controlar estoque do veículo | `controlarEstoqueVeiculo` | desligado | — | lib/estoque/veiculo.ts; api/tecnico/catalogo; estoque/carregado | sim | a17-materiais-pg |
| Conferência e estoque | Bloquear saída sem estoque | `bloquearEstoqueNegativo` | desligado | — | Separação, movimentação, devolução e exclusão de compra | não trava (por desenho) | estoque-ciclo-30-pg |
| Conferência e estoque | Inventário com aprovação de outra pessoa | `aprovarInventario` | desligado | — | lib/estoque/contagem-server.ts | não | estoque-contagem-pg |
| Impressão da OS | 14 seções do relatório (Resultado do atendimento; Previstos e vinculados; Cliente e local; Equipe; Equipamentos atendidos; Fotos da execução; Serviços adicionais; Formulário geral; Equipamentos não atendidos; Horários e duração; Observações; Valores totais; Assinaturas; Executado por) | `relatorioOsConfig` | ligadas, menos Previstos, Não atendidos e Horários (empresa nova nasce com Horários) | chaves; a ordem é fixa | components/relatorio/relatorio-os-documento.tsx (OS, link, portal). PDF ignora | não | efeito-impressao-os, leva-relatorio-os |
| Impressão da OS | 6 itens da atividade (Situação por equipamento; Foto de quem atendeu; Quem acompanhou; Conclusão e próximo passo; Produto aplicado; Método) | SECOES_ATIVIDADE | ligados | — | lib/relatorio-os/conteudo-atividade.ts, página e PDF | não | r4-conteudo, r4-pdf |
| Impressão da OS | Mostrar especialidades do técnico | `mostrarEspecialidadesTecnico` | — | — | lib/relatorio-server.ts (mostrarEspecialidades) | não | leva-j-colaborador-pg |
| Impressão da OS | Produto, fabricante, registro e método padrão | `relatorioHigienizacao`* | vazio | texto | higienização do relatório | não | r4-relatorio-pg |
| Impressão da OS | Formato do relatório por tipo de OS | `TipoOs`: `modeloRelatorio` | — | lista | relatorio-os/dados.ts; conteudo-atividade.ts | não | efeito-impressao-os, r4-conteudo |
| Impressão da OS | Fotos por equipamento, por tipo de OS | `relatorioFotosPorEquipamento` | todas | lista | relatorio-os/dados.ts; conteudo-atividade.ts | não | efeito-impressao-os, relatorio-cliente-a |
| Impressão da OS | Modelos de relatório da empresa (nome; fotos, checklist, leituras, materiais, assinatura) | tabela `relatorio_modelos` | nenhum: vale o padrão da empresa | interruptores | lib/relatorio-os/modelo-server.ts (página e PDF) | parte 2 | relatorio-modelos-empresa-pg |
| Impressão da OS | Modelo de relatório por tipo de OS | `TipoOs`: `relatorioModeloId` | Padrão da empresa | lista | lib/relatorio-os/modelo-server.ts | parte 2 | relatorio-modelos-empresa-pg |
| Ficha do cliente | Modelo de relatório | `Cliente`: `relatorioModeloId` | Padrão da empresa | lista | lib/relatorio-os/modelo-server.ts | parte 2 | relatorio-modelos-empresa-pg |
| Envio do relatório | Modo: Conferir / Automático ao concluir | `relatorioEnvioModo` | Conferir | — | lib/relatorio-envio/server.ts; os/ao-concluir-server.ts | dispara na conclusão do app | relatorio-automatico-pg, opcoes-dois-sentidos-pg |
| Envio do relatório | Mensagem | `relatorioEnvioMensagem` | texto do sistema | máximo e link obrigatório | relatorio-envio/server.ts | não | opcoes-dois-sentidos-pg |
| Retornos | Avisar com (dias) | `retornoAvisoDias` | 30 | 0 a 365 na tela e no servidor | lib/retornos/pendencia-server.ts; lista-server.ts; ao-concluir.ts | sim (oferta) | retorno-pendencia-pg, retorno-programado-pg |
| Retornos | Mensagem | `retornoMensagem` | texto do sistema | 1000 na tela e no servidor | pendencia-server.ts | não | retorno-programado-pg |
| Pendências técnicas | Ligadas | `ocorrenciasLigadas`, `ocorrenciasLigadasEm` | ligado | — | quem-trata-server.ts; rotas-por-configuracao.ts; avisos-server.ts | não | a34-ocorrencias-pg |
| Pendências técnicas | Reincidência (dias) | `ocorrenciasReincidenciaDias` | 90 | 0 a 730 na tela e no servidor | lib/ocorrencias/servidor.ts | não | a34-ocorrencias-pg |
| Pendências técnicas | Lembretes: a orçar, enviado, aprovado, recusado | `ocorrenciasLembreteOrcarDias`, `ocorrenciasLembreteEnviadoDias`, `ocorrenciasLembreteAprovadoDias`, `ocorrenciasLembreteRecusadoDias` | padrão do sistema | 0 a 365 | avisos-server.ts; regras.ts | não | a34-ocorrencias-regras |
| Pendências técnicas | Comissão por indicação | `ocorrenciasComissaoIndicacao` | desligado | — | orcamento-server.ts | não | a34-ocorrencias-pg |
| Pendências técnicas | Portal: atenção / reclamação | `ocorrenciasPortalAtencao`, `ocorrenciasPortalReclamacao` | ligados | — | portal-server.ts | portal | a34-ocorrencias-pg |
| Pendências técnicas, quem trata | Responsável; etapa de orçamento | responsavel, `orcamentoResponsavel` | — | — | Quem recebe a pendência; ao salvar, as abertas são refeitas (a tela avisa) | não | a34-ocorrencias-regras |
| Pendências técnicas, quem trata | Escalonar para / em (dias) | `escalonaPapel`, `escalonaDias` | vazio | 1 a 365 | avisos-server.ts | não | a34-ocorrencias-regras |
| Pendências técnicas, quem trata | Sino / Push / Resumo | `avisoSino`, `avisoPush`, `avisoResumo` | — | — | servidor.ts; avisos-server.ts | push | a34-ocorrencias-regras, a34-ocorrencias-pg |
| Serviços | Valor de venda, unidade, ativo | `valorPadrao`, unidade, ativo | — | — | orçamento, OS, tabelas | sim | catalogo-cliente-pg |
| Serviços | Tipo (Prestado / Tomado) | tipo | Prestado | — | Tomado sai de orçamento, contrato, fatura, OS e NFS-e | não | servicos-conta-azul-pg |
| Serviços | Valor de custo (R$) | `valorCusto` | vazio | >= 0 | Informativo: lista, planilha e editor da tabela de preços | não | — |
| Serviços | Centro de custo | `Servico.centroCustoId` | vazio | — | Informativo: só no cadastro | não | — |
| Serviços | Observação fiscal | `observacaoFiscal` | vazio | texto | Informativo: só no cadastro | não | — |
| Serviços | Código LC 116, ISS, retenções, discriminação, ISS devido no local | `codigoLc116` e outros | vazio | — | lib/nfse | não | nfse-cnae-empresa-pg, iss-municipio-pg |
| Produtos | Controla estoque | `controlaEstoque` | ligado | — | estoque, separação, conferência | sim | a17-materiais-pg |
| Produtos | Estoque mínimo / máximo | `estoqueMinimo`, `estoqueMaximo` | vazio | máximo >= mínimo | lib/compras/sugestao-compra.ts | não | diferencas-cadastros-pg |
| Produtos | Uso (venda, consumo) | uso | — | — | seletores de venda e de campo | sim | produto-unidade-uso |
| Produtos | Tabela exclusiva | `tabelaExclusivaId` | vazio | — | lib/precos/catalogo-cliente | não | catalogo-cliente-pg |
| Produtos | Garantia do fabricante (meses) | `garantiaFabricanteMeses` | vazio | até 120 | lib/garantia/servidor.ts | não | garantia-retorno-pg |
| Produtos | Unidade de uso, fator e conversões | `unidadeUso`, `fatorUso` | vazio | — | consumo em campo e recebimento | sim | produto-unidade-uso |
| Produtos | NCM, CEST, origem, unidade tributável | ncm e outros | vazio | — | emissão de NF-e | não | nfe-emissao-pg |
| Produtos | Tipo de produto | `tipoItem` | — | lista | Informativo: só no cadastro | não | — |
| Produtos | Altura, largura, profundidade e volume | `alturaCm` e outros | vazio | >= 0 | Informativo: só no cadastro | não | — |
| Produtos | Centro de custo | `Produto.centroCustoId` | vazio | — | Informativo: só no cadastro | não | — |
| Tabelas de preços | Operação, Em, Desconto/Acréscimo, Vale para | `regraPercentual`, `regraValor`, `regraAplicaEm` | sem regra | — | lib/precos/tabela-vigente.ts; tabela-vigente-server.ts | não | tabela-preco-regra-pg, tabela-preco-regra-vigencia |
| Tabelas de preços | Arredondamento | `regraArredondamento` | — | lista | tabela-vigente.ts | não | tabela-preco-regra-vigencia |
| Tabelas de preços | Início e término da vigência; rascunho; ativa | `vigenciaInicio`, `vigenciaFim`, rascunho, ativo | vazio | fim >= início | tabela-vigente.ts | não | tabela-preco-regra-pg |
| Tabelas de preços | Preço próprio: valor ou desconto % | `tipoPreco` | Valor | — | tabela-vigente.ts (precoNaTabela) | não | tabela-preco-regra-pg |
| Kits | Comprimento padrão, valor do metro adicional, escala, arredondar para cima | `comprimentoPadrao` e outros | vazio | — | lib/orcamentos/metros-linha.ts | não | metros-linha, metros-linha-pg |
| Unidades de medida | Sigla, nome, ativa | sigla | — | sigla fixa quando em uso | seletores de produto e serviço | não | padronizacao-leva1-ui |
| Locais de estoque | Local padrão | padrao | — | — | lib/estoque/servidor.ts | não | estoque-lista-pg, estoque-contagem-pg |
| Marcadores | Nome, cor, ativo | nome, cor, ativo | — | — | lib/os/lista-server.ts; api/ordens/route.ts (inativo não entra em OS nova) | não | padronizacao-leva1-ui |
| Classificações | Nome, ativo | nome, ativo | — | — | lib/os/abertura.ts (inativa é recusada) | não | padronizacao-leva1-ui |
| Motivos de pausa | Tipo (pausa / impedimento) | tipo | — | — | lib/pausas/servidor.ts (cópia: o passado não muda) | sim, só lá | janeiro2-pausas-pg |
| Motivos de pausa | Pedir texto | `pedeTexto` | desligado | — | lib/pausas/regras.ts; servidor.ts | sim | janeiro2-pausas-pg, janeiro2-pausas-regras |
| Motivos de pausa | Ordem | ordem | — | 0 a 999 | ordem no app | sim | opcoes-dois-sentidos-pg |
| Etapas com prazo | Prazo (horas) | `prazoHoras` | 24 | >0 a 8760 | lib/prazo-server.ts (cópia na OS: o passado não muda) | não | leva3-cadastros |
| Etapas com prazo | Responsável | responsavel | — | lista | Quem recebe o aviso da etapa (api/os-prazos/[id]/avancar). Comprador e Gestor chegam à mesma pessoa | não | saida-aviso-etapa |
| Etapas com prazo | Aviso por: WhatsApp | canal | WhatsApp | lista | Abre a conversa com a mensagem pronta; sem contato, a tela diz o motivo | não | saida-aviso-etapa |
| Etapas com prazo | Aviso por: E-mail, Sem aviso | canal | — | lista | E-mail envia pelo e-mail da empresa e registra; Sem aviso não envia. Falha aparece na tela | não | saida-aviso-etapa |
| Etapas com prazo | Mensagem | mensagem | — | 2000 | Texto do WhatsApp e do e-mail, com as variáveis da lista | não | saida-aviso-etapa |
| PMOC, configuração | Avisar o plano com (dias) | `diasAviso` | 30 | 1 a 365 na tela e no servidor | lib/pmoc-avisos-server.ts; dashboard/dados.ts | não | pmoc-etapa3-pg |
| PMOC, configuração | Avisar o laudo com (dias) | `diasAvisoLaudo` | 30 | 1 a 365 na tela e no servidor | lib/pmoc-laudos-server.ts | não | pmoc-c-pg |
| PMOC, configuração | Texto técnico dos planos novos | `textoPadrao` | texto do sistema | 20.000 | Documento do plano novo e do já criado sem descrição própria (a tela avisa) | não | pmoc-etapa3-ui |
| ARTs, Mais ações | Mandar a renovação ao responsável técnico por e-mail | `artRenovacaoAuto` | desligado | — | lib/arts/renovacao-server.ts | não | arts-pg |
| ARTs, Mais ações | Avisar com (dias) | `artAvisoDias` | 30 | 1 a 120 | lib/arts/art-server.ts | não | arts-pg |
| ARTs, Mais ações | Lembrar com (dias) | `artLembreteDias` | 7 | 0 a 60, menor que o aviso | renovacao-server.ts | não | arts-pg |
| ARTs, Mais ações | E-mail do escritório | `artEmailEscritorio` | vazio | e-mail | renovacao-server.ts | não | arts-pg |
| Modelo de checklist | Frequência | frequencia | Diário | lista | lib/veiculos/frequencia-checklist.ts; regras.ts | sim | checklist-diario |
| Modelo de checklist | Item obrigatório | obrigatorio | — | — | O app e o computador não concluem com item obrigatório vazio. O envio tardio, sem sinal, é aceito e fica marcado como incompleto | sim (na tela) | checklist-diario-pg |
| Etapas com prazo | Prazos de aviso: garantia do equipamento, medições fora da faixa, garantia da obra | `garantiaEquipamentoAvisoDias`, `foraDaFaixaDias`, `garantiaObraAvisoDias` | 30 cada | 0 a 365; fora da faixa, 1 a 365 | lib/prazos-aviso-server.ts | não | prazos-aviso-pg |
| Etapas com prazo | Documentos e revisões do veículo (dias) | `veiculoAvisoDias` | 30 | 0 a 365 | lib/veiculos/despesas-server.ts | não | veiculo-despesas-vencimento-pg |
| Relatório da OS (sem tela) | Confirmar recebimento pelo link | `relatorioConfirmarRecebimento` | ligado | sim/não, só pela API | Botão no link do relatório enquanto o aceite está pendente | não | relatorio-confirmar-recebimento-pg |
| Tipos de OS | Nome, Descrição, situação | `TipoOs`: `nome`, `descricao`, `ativo` | os tipos do sistema | nome único | Lista de tipos na OS nova, no contrato e na agenda. O inativo sai da OS nova e continua na antiga | sim | cadastros-em-uso-pg |

## Comercial e financeiro

| Tela | Opção | Campo | Padrão | Limite | Onde age | App | Prova |
|---|---|---|---|---|---|---|---|
| Orçamentos | Validade padrão (dias) | `orcamentoValidadeDias` | 10 | 1 a 365 na tela e no servidor | Orçamento novo, o que nasce do PMOC ou do lead e o reaberto (lib/orcamentos/padroes-server.ts) | não | proposta-corporativa-pg, config-orcamento-todo-caminho-pg |
| Orçamentos | Garantia dos serviços | `orcamentoGarantiaServico` | 90 dias | 200 caracteres | padroes-server.ts → documento | não | proposta-corporativa-pg |
| Orçamentos | Garantia das peças | `orcamentoGarantiaPecas` | Conforme garantia do fabricante | 200 caracteres | padroes-server.ts | não | orcamento-e2-ui |
| Orçamentos | Alíquota de ISS sobre serviços (%) | `issAliquota` | 0 | formato / 0 a 100 | Orçamento (congelada nele) e, sem ISS por município, a nota e a retenção | não | orcamento-iss-pg, servico-municipio-pg |
| Orçamentos | Não incluso / Normas atendidas | `orcamentoNaoIncluso` / `orcamentoNormas` | texto / lista | 4000 caracteres / 20 itens | padroes-server.ts | não | proposta-corporativa-pg |
| Orçamentos | Como os materiais entram na cobrança | `orcamentoCobrancaMateriais` | INCLUSO | lista | padroes-server.ts; lib/os/materiais-server.ts; lib/contratos/novo-server.ts | não | orcamento-e2-pg |
| Orçamentos | Mostrar a lista de materiais ao cliente | `orcamentoMostrarMateriais` | ligado | sim/não | padroes-server.ts | não | orcamento-leva-d-pg |
| Orçamentos | Gerar a OS sozinho | `aprovacaoGeraOs` | ligado | sim/não | lib/orcamentos/aprovado-server.ts, na aprovação pelo cliente e pelo escritório | a OS aparece nele | orcamento-aprovado-automatico |
| Orçamentos | Gerar a cobrança sozinho | `aprovacaoGeraCobranca` | ligado | sim/não | Aprovação pelo cliente e pelo escritório (lib/orcamentos/aprovado-server.ts) | não | orcamento-aprovado-automatico |
| Orçamentos | Mostrar o pagamento ao cliente | `orcamentoPagamentoNoLink` | ligado | sim/não | lib/orcamentos/pagamento-publico-server.ts: a página do orçamento aprovado e a aba Orçamentos do portal | sim | orcamento-pagamento-publico-pg |
| Orçamentos | Avisar no sino depois de (dias) | `pedidoClienteDiasAlerta` | 7 | 1 a 90 na tela e no servidor | lib/pedido-cliente/server.ts (mais de N dias) | não | pedido-cliente-pg |
| Orçamentos | Lembrar o contato de compras por e-mail | `pedidoLembretesAtivo` | ligado | sim/não (e por cliente) | lib/pedido-cliente/lembretes-server.ts | não | pedido-cliente-portal-pg |
| Orçamentos | Enviar nos dias | `pedidoLembretesDias` | 3, 7, 15 | 1 a 90, até 6 | lib/pedido-cliente/lembretes.ts | não | pedido-cliente-portal-pg |
| Orçamentos | Orçamento a fazer › Prazo (dias úteis) | `orcamentoPendenciaDias` | 2 | 1 a 30 na tela e no servidor | lib/orcamentos/pendencia-server.ts; congela ao nascer | não | r5-pendencia-pg |
| Orçamentos | Formação de preço: Margem padrão / Impostos sobre a venda / Custo por km / Custo fixo por visita / Custo da hora por pessoa / Km por visita | ConfigPreco | 0 / 0 / vazio / vazio / vazio / vazio | 0 a 90, 0 a 60, soma < 95, 0 a 1.000, 0 a 100.000, acima de 0 a 10.000, 0 a 10.000 (tela e servidor iguais) | lib/ia/orcamento/preco-server.ts, no cadastro do serviço e nas linhas do "Elaborar com a IA" | não | orcamento-ia-preco-pg |
| Orçamentos | Aviso do fim da vigência do contrato (dias antes) | `contratoAvisoDias` | 60 | 0 a 365 na tela e no servidor | lib/contratos/renovacao-server.ts (lista, ficha, painel, Pendências, IA) | não | contrato-renovacao-pg, config-financeiro-ui |
| Categorias | Categoria padrão: Mensalidade de contrato, Medição, Orçamento, Obra, Nota de compra, Despesa de campo, Veículo, Comissão | `CategoriaPadrao.operacao` | empresa nova: preenchidas; antiga: vazias | tipo da categoria | categoriaPadraoId: lib/financeiro-server.ts; lib/projetos/medicao-financeiro-server.ts; lib/compras/notas.ts; lib/reembolso/servidor.ts; lib/veiculos/despesas-server.ts; lib/desempenho/fechamento-server.ts | gasto do técnico usa a de campo | comissoes-pg, compras-notas-unica-pg |
| Categorias | Juros e Multas (recebidos/pagos), Descontos financeiros (obtidos/concedidos), Tarifas | `CategoriaPadrao.operacao` | sugestão pelo nome | tipo da categoria | DRE e competência, também dos meses passados (a tela avisa) | não | conferencia-numeros-pg |
| Categorias | Fretes recebidos, Fretes pagos, Impostos retidos em vendas, Descontos incondicionais obtidos/concedidos, Perdas | `CategoriaPadrao.operacao` | — | — | Nada: saíram da tela. O gravado fica | não | config-financeiro-pg |
| Categorias | Tipo, grupo, ativa | CategoriaFinanceira | — | — | seletores, plano e DRE; categoria inativa deixa de entrar sozinha (plano-categorias-server.ts) | não | plano-categorias-pg |
| Centros de custo | Nome, código, ativo | CentroCusto | — | código único | seletores e relatórios. Não existe "obrigatório" | não | categorias-centros-ca-ui |
| Faturar o mês | Até o dia [ ] o Faturar o mês abre no mês anterior | `faturarMesCorte` | 10 | 1 a 28 | lib/faturamento/faturar-mes-auto-server.ts | não | faturar-mes-pr4-pg |
| Faturar o mês | Gerar as faturas sozinho / No dia | `faturarMesAuto`, `faturarMesDia`, `faturarMesAutoPorId` (quem ligou), `faturarMesUltima`, `faturarMesUltimaEm`, `faturarMesUltimoResumo` (última geração) | desligado / 5 | 1 a 28 | Rotina diária. Com o dia já passado, a próxima é no mês que vem (a tela avisa) | não | faturar-mes-pr4-pg, config-financeiro-ui |
| Multa e juros | Boleto: multa e juros ao mês | `boletoMultaPercentual` / `boletoJurosMesPercentual` | 2 / 1 | 0 a 10, aviso acima de 2 e 1 | Emissão do boleto novo (Inter e Itaú); o já emitido não muda | não | boleto-multa-juros-pg |
| Multa e juros | Pix: multa e juros ao mês | `pixMultaPercentual`, `pixJurosMesPercentual` | 2 / 1 | 0 a 10 | sugestão no recebimento informado (cobranca-encargos.ts) | não | cobranca-encargos-pg |
| Régua | E-mail; Quando mandar; Limite de lembretes por parcela; WhatsApp e 2 modelos; clientes fora | `reguaCobrancaAtiva`, `reguaCobrancaDias`, `reguaCobrancaMaxEnvios`, `reguaWhatsappAtivo`, `reguaWhatsappModeloAntesId`, `reguaWhatsappModeloAtrasoId` | desligada; -3,0,3,7; 4 | −30 a 90 até 8; 1 a 20 | De segunda a sábado, pela manhã (lib/financeiro/regua-cobranca-server.ts) | não | regua-cobranca-pg, regua-whatsapp-pg |
| Bancos › Inter | Ambiente, credenciais, certificado, Conta de recebimento, Ligar/Desligar | IntegracaoInter | Teste, desligado | só liga com credenciais, certificado e sim/não | lib/bancos/inter.ts; boleto-conferir-server.ts (conta da baixa) | não | config-financeiro-pg, integracoes-bancarias-ui |
| Bancos › Inter | Proteção da emissão (3 chaves) | `boletoConfirmar` / `boletoNovaTentativa` / `boletoFila` | desligadas | só administrador; 2 e 3 dependem da 1 | boleto-server.ts chavesDoPedido | não | boleto-inter-pedido-pg |
| Bancos › Itaú | Modo, credenciais, Agência, Conta, Carteira, Próximo nosso número, Conta de recebimento, Pix no boleto, Chave PIX | IntegracaoBancaria | Teste, desligado | nosso número 1 a 99.999.999, nunca volta; Pix exige sim/não | adaptador do Itaú | não | itau-adaptador-pg, itau-simulado-pg |
| Dados fiscais | Regime, regime especial, incentivos, ambiente, município | EmpresaFiscal | Homologação | listas | corpoEmpresaPlugNotas (cadastro do emitente) | não | nfse-emitente-pg |
| Dados fiscais | Regime regular do IBS/CBS | `ibscbsRegimeRegular` | não informado | Sim/Não | NF-e (emissao-nfe-server.ts). Na NFS-e, não vai | não | ibscbs-dados-fiscais-pg |
| Dados fiscais | Código da atividade do Simples Nacional | `codigoAtividadeSn` | não informado | lista | Só o aviso de pendência: espera a regra da nota nacional | não | ibscbs-dados-fiscais-pg |
| Dados fiscais | Classificação do IBS/CBS (CST, cClassTrib, cIndOp) | ibscbs*Padrao | vazio | tabelas oficiais | lib/nfse/classificacao-ibscbs.ts e NF-e | não | ibscbs-emissao-pg |
| Dados fiscais | Retenção automática (ligada, modos, limites, 5 alíquotas) | `regraRetencao` | desligada; 215,05; 10 | limite ≥ 0; alíquota > 0 até 100 | lib/financeiro/retencoes-server.ts (faturas novas) | não | regra-retencao-pg, regra-retencao |
| Dados fiscais | ISS por município (alíquota, retido, devido no local, 5 federais, observação) | IssMunicipio | — | 0 a 100 | lib/fiscal/iss-municipio.ts → nota, retenção e orçamento | não | iss-municipio-pg |
| Dados fiscais | Prazo da prefeitura | `cancelamentoPrazoTipo`/Valor | Não informado | 0 a 365 dias / dia 1 a 31 | lib/nfse/cancelamento.ts situacaoDoCancelamento | não | nfse-cancelamento-pg, nfse-cancelamento |
| Dados fiscais | Série e próximo número da NFS-e | no emissor | — | 1 a 999.999.999 | fica no PlugNotas | não | nfse-numeracao-rps |
| Notas recebidas | Busca automática | `recebidasAtiva` | desligada | liga e desliga | Rotina diária e botão de buscar | não | notas-recebidas-pg, config-financeiro-pg |
| NF-e de produto | Natureza: tipo, destinatário, 2 CFOPs, consumidor final, informações complementares, ordem, ativa | NaturezaOperacao | 6 naturezas | CFOP 5/6/7 | Nota da venda. As informações acompanham a natureza até serem editadas; Devolução não aparece | não | nfe-regras-pg, config-financeiro-pg |
| NF-e de produto | Regra: natureza, produto, NCM, prioridade, CSOSN, crédito, CFOP, PIS, COFINS, class. trib., observação, ativa | RegraFiscalProduto | CSOSN 102; 49/49 | prioridade ±999 | lib/nfe/fiscal-produto.ts regraQueVale / tributacaoDoItem | não | nfe-regras-pg, nfe-emissao-pg |
| NF-e de produto | Série, próximo número, padrão | NfeSerie | — | 0 a 889; 1 a 999.999.999 | lib/nfe/serie-nfe.ts | não | nfe-series-pg |
| Contas financeiras | Conta padrão | padrao | Caixa na empresa nova | só conta corrente ativa | lib/financeiro/conta-padrao.ts (13+ caminhos de criação) | gasto de campo usa | contas-bancarias-cadastro-pg |
| Contas financeiras | Ativa | ativo | sim | — | seletores, importação de extrato, boleto | não | fluxo-extrato-f9-contas-financeiras-pg |
| Contas financeiras | Cartão: fechamento, vencimento, conta de pagamento | dia* / `contaPagamentoId` | — | 1 a 31 | lib/financeiro/fatura-cartao.ts | não | fatura-cartao |
| Contas financeiras | Saldo inicial e data | `saldoInicial`(Em) | — | data até hoje | extrato e saldo | não | fluxo-extrato-f9-contas-financeiras-pg |
| Aprovar pagamento | Exigir aprovação antes de pagar | `pagarExigeAprovacao` | desligado | sim/não | Pagar, pagar em lote e conciliar (lib/financeiro/aprovacao-pagamento-server.ts) | não | aprovar-pagamento, aprovar-pagamento-pg, aprovar-pagamento-ui |
| DRE / Visão de caixa | Linhas, grupos e lugar das categorias | DreConfiguracao | estrutura do sistema | — | lib/financeiro/dre-config-server.ts; tem "Restaurar padrão" | não | dre-config-pg |
| Conciliação | Sugerir o par (exata, aproximada) | exata / aproximada | ligadas | sim/não | lib/financeiro/conciliacao.ts | não | conciliacao-lote2-pg |
| Conciliação | Ativar conciliação (exata, aproximada) | `conciliarExata` / `conciliarAproximada` | desligadas | sim/não | conciliacao-automatica.ts paresAutomaticos, só no que entra na importação | não | conciliacao-lote2-pg |
| Conciliação | Automações (condições, ordem, criar e conciliar sozinha, ativa) | ConciliacaoAutomacao | — | até 10 condições | conciliacao-automatica-server.ts | não | conciliacao-lote2-pg |
| Comissões (interno) | Data em que a divisão em equipe passou a valer | `comissaoEquipeDesde` | data da atualização | — | O serviço anterior segue a conta antiga | não | com2-executor-pg |

## Clientes e comunicação

| Tela | Opção | Campo | Padrão | Limite | Onde age | App | Prova |
|---|---|---|---|---|---|---|---|
| Cadastro de clientes | E-mail obrigatório | `clienteEmailObrigatorio` | desligado | sim/não | Cadastro, edição, cadastro rápido, planilha, lançamento, IA e etiqueta Cliente: recusa sem o campo | não cria cliente | cf01-cliente-obrigatorios-pg, config-clientes-portal-qr-pg |
| Cadastro de clientes | Celular (WhatsApp) obrigatório | `clienteWhatsappObrigatorio` | desligado | sim/não | As mesmas telas do e-mail obrigatório; o cadastro rápido tem o campo | não | cf01-cliente-obrigatorios-pg, cf01-cliente-obrigatorios-ui |
| Cadastro de clientes | Telefone obrigatório | `clienteTelefoneObrigatorio` | desligado | sim/não | As mesmas telas do e-mail obrigatório | não | cf01-cliente-obrigatorios-pg, cf01-cliente-obrigatorios-ui |
| Cadastro de clientes | CEP obrigatório | `clienteCepObrigatorio` | desligado | sim/não | As mesmas telas do e-mail obrigatório | não | cf01-cliente-obrigatorios-pg, cf01-cliente-obrigatorios-ui |
| Cadastro de clientes | Exigir pelo menos um endereço no cadastro de cliente | `clienteExigirUnidade` | desligado | sim/não | Cadastro, edição, cadastro rápido, planilha e etiqueta Cliente | não | config-clientes-portal-qr-pg, cf01-cliente-obrigatorios-pg |
| Portal | Cor primária do portal | `portalCorPrimaria` | cor de acento do Frivo | #RRGGBB | Portal, e-mails da empresa e página do QR Code | não | opcoes-dois-sentidos-pg |
| Portal | Logo do portal | `portalLogo` | logo da empresa | 1 MB, imagem | Portal, e-mails da empresa e página do QR Code | não | opcoes-dois-sentidos-pg |
| Portal | Mensagem de boas-vindas | `portalBoasVindas` | vazio | 1.000 caracteres | Painel do portal; e a página do QR Code sem mensagem própria | não | opcoes-dois-sentidos-pg |
| Portal | Pedir a confirmação dos serviços antes de um novo chamado | `portalAceiteObrigatorio` | desligado | sim/não | os/aceite-server.ts → api/portal/chamados/route.ts (409; emergência passa) e chamados/novo | não | os-aceite-pg, portal-escopo-chamado-pg |
| Portal | Tolerância da preventiva do PMOC (dias) | `preventivaToleranciaDias` | 0 | 0 a 31 na tela e no servidor | portal/conformidade-server.ts → equipamentos do portal e relatório mensal do contrato | não | portal-rodada3-conformidade-pg |
| Portal | Vídeos por chamado | `portalVideosPorChamado` | 5 | 1 a 100 na tela e no servidor | portal/limite-video-server.ts (a cada envio) | não | cacada-cliente-pg |
| Portal | Vídeos por dia | `portalVideosPorDia` | 10 | 1 a 100 na tela e no servidor | Cada envio de vídeo no portal | não | cacada-cliente-pg |
| Portal | Tipos de problema: Nome, Urgência sugerida, Tipo de OS sugerido, Ordem, Ativo | TipoProblema | lista padrão | nome 100, ordem 0 a 999 | Chamado do portal e aceite da solicitação. O QR Code não pergunta | não | portal-rodada2-bc-pg, opcoes-dois-sentidos-pg |
| Portal | Motivos de urgência: Motivo, Aparece em, Ordem, Ativo | MotivoUrgencia | lista padrão | 80, 0 a 999 | chamado-urgencia-server.ts; api/portal/chamados/route.ts | não | portal-rodada2-bc-pg, opcoes-dois-sentidos-pg |
| E-mails | E-mails ativos | `EmailConfig`.`ativo` | desligado | sim/não | Todo envio pelo sistema, manual ou automático. Inativo, a tela avisa que convite e senha também não saem | sim (avisos ao cliente) | opcoes-dois-sentidos-pg |
| E-mails | Remetente, Nome, E-mail de resposta, Chave | `apiKey`, `remetente`, `nomeRemetente`, `replyTo` | vazio | e-mail válido; nome 120; resposta 200 | Remetente e resposta de cada e-mail (lib/email.ts) | não | opcoes-dois-sentidos-pg |
| E-mails | Enviar boleto ao emitir | `notifBoletoEmitido` | desligado | sim/não | email.ts (boleto, pedido, contratos) | não | inter-segunda-via-pg |
| E-mails | Confirmação de pagamento | `notifConfirmacaoPagamento` | desligado | sim/não | Toda conta quitada: baixa manual, em lote, boleto pago, conciliação e fatura paga. A parcial não avisa | não | config-comunicacao-pg |
| E-mails (fora da tela) | Orçamento enviado | `notifOrcamentoEnviado` | — | sim/não | Nada na tela: quem envia escolhe o canal no orçamento. Só vale no envio pela API sem canal | não | config-orcamento-tela-ui |
| E-mails | Orçamento não respondido / Não respondido (dias após envio) | `lembreteOrcNaoRespondido` / `diasLembreteOrcamento` | desligado / 3 dias | lista 1,2,3,5,7 / 1 a 365 | orcamentos/lembretes.ts | não | saida-emails |
| E-mails | Orçamento vencendo / Vencendo (dias antes) | `lembreteOrcVencendo` / `diasLembreteOrcamentoVencendo` | desligado / 3 dias | lista / 1 a 365 | lembretes.ts; também lista de orçamentos, ciclo-server.ts | não | saida-emails |
| E-mails | Orçamento vencido | `lembreteOrcVencido` | desligado | sim/não | lembretes.ts | não | saida-emails |
| E-mails | Aprovado sem OS gerada / Aprovado sem OS (dias após) | `lembreteOrcAprovadoSemOs` / `diasAposAprovacaoSemOs` | desligado / 5 dias | lista 1,3,5,7 | api/email/processar-lembretes/route.ts | não | config-orcamento-todo-caminho-pg |
| E-mails | Parar se o cliente visualizou | `pararSeVisualizado` | ligado | sim/não | lembretes.ts | não | saida-emails |
| E-mails | Máximo de lembretes por orçamento | `maxLembretesOrcamento` | 3 | 1 a 10 | Soma dos quatro tipos de lembrete do orçamento | não | config-orcamento-todo-caminho-pg, saida-emails |
| Modelos de e-mail | Modelo ativo | `EmailTemplate.ativo` | ativo | sim/não | Inativo, aquele e-mail não sai. Os de senha, convite e código ficam sempre ativos | — | opcoes-dois-sentidos-pg, config-comunicacao-pg |
| Modelos de e-mail | Remetente, Assunto, Corpo, Voltar ao padrão, Recuperar anterior, Excluir | EmailTemplate | textos de lib/email-templates.ts | assunto 300 | O e-mail daquele tipo (lib/email.ts) | — | opcoes-dois-sentidos-pg |
| WhatsApp | Sem resposta depois de (minutos) | configuração do WhatsApp | 30 | 5 a 3000; vazio desliga | whatsapp/alarmes-server.ts | push | whatsapp-pr5-pg |
| WhatsApp | Sem OS depois de (minutos) | configuração do WhatsApp | 120 | 5 a 3000; vazio desliga | alarmes-server.ts | push | whatsapp-pr5-pg |
| WhatsApp | Responder automaticamente fora do expediente / Texto da resposta | configuração do WhatsApp | desligado / sugerido | 1000 | resposta-automatica-server.ts | não | whatsapp-pr5-pg |
| WhatsApp | Modelos: nome, idioma, categoria, corpo, Ativo | modelo do WhatsApp | — | — | modelos-server.ts; regua-whatsapp-server.ts; ia/resumo-manha-server.ts | não | regua-whatsapp-pg |
| QR Code | Página pública ativa | `qrConfig` (todas as opções do QR Code) | ligada | sim/não | Inativa, a página exibe só o nome da empresa e o botão de WhatsApp, e não aceita chamado | não | padronizacao-leva3-pg, leva3-acessos |
| QR Code | Mostrar histórico, próxima manutenção, dados, localização, PMOC | mostrar* | ligados | sim/não | qr/[token]/page.tsx | não | leva3-acessos, cacada-config4-pg |
| QR Code | Botão WhatsApp | `botaoWhatsapp` | ligado | sim/não | Página do QR Code, ativa ou inativa | não | config-clientes-portal-qr-pg |
| QR Code | Botão orçamento / chamado; restrições "somente logado" | botao*, *SomenteLogado | orçamento desl., chamado lig., restrições desl | sim/não | página e api/qr/[token]/chamado/route.ts | não | leva3-acessos, leva2-portal |
| QR Code | WhatsApp para contato | `whatsappNumero` | celular da empresa | Com DDD, 10 a 15 dígitos | página do QR | não | config-clientes-portal-qr-pg |
| QR Code | Site / Mensagem de boas-vindas | `linkSite` / `mensagemBoasVindas` | site da empresa / boas-vindas do portal | 300 / 500 | página do QR | não | decisoes-config-pg |
| QR Code, imprimir | Tamanho, disposição, por página e campos da etiqueta | parâmetros da impressão | — | listas fechadas | Só a impressão do momento: não fica gravado | não | — |
| App do colaborador | Nome e imagem da conversa | `conversaNome` / imagem | Escritório / logo | 30 caracteres; 64 mil | chat/identidade-servidor.ts → app, chat e push | sim | chat-1-3-pg |
| App do colaborador | Setores: nome, imagem, ativo, atendentes, ordem | setores do chat | nenhum | 20 setores, 30 caracteres | setores-servidor.ts (inativo só leitura; só atendente ou admin responde) | sim | chat-varredura-pg |
| Usuários / Meu perfil | Avisos por e-mail da pessoa | PreferenciaUsuario | ligados | só tipos do perfil | notificacoes-email/servidor.ts | não | notificacoes-email-pg, avisos-email-financeiros-pg |
| Meu perfil | Notificações no aparelho | push:tipos | ligadas | só tipos permitidos | push/tipos.ts deveReceber | sim | push-pg |
| Cliente, Comunicação | Ordens de Serviço e Agendamentos (contato + canal) | ComunicacaoPreferencia ORDENS | nenhum: vale o contato por tipo ou o e-mail do cadastro | e-mail, WhatsApp, ambos | E-mails e avisos da OS, relatório e documentos do PMOC | sim | config-comunicacao-pg |
| Cliente, Comunicação | Orçamentos (contato + canal) | ORCAMENTOS | nenhum: vale o contato principal | e-mail, WhatsApp, ambos | E-mail do orçamento e, sem número no A/C, o WhatsApp | não | config-comunicacao-pg |
| Cliente, Comunicação | Notas Fiscais e Boletos (contato + canal) | FINANCEIRO | nenhum: vale o contato principal | e-mail, WhatsApp, ambos | Boleto, nota, régua, fatura e carta de reajuste | não | config-comunicacao-pg, regua-whatsapp-pg |
| Cliente, Cobrança | E-mails de cobrança / WhatsApp de cobrança | `emailsFaturamento` / `whatsappFaturamento` | vazio | — | Têm prioridade sobre os contatos marcados | não | regua-whatsapp-pg |
| Cliente, Comunicação | E-mails que o cliente recebe (6 chaves) e E-mails em cópia | `emailReceberBoletos` e outros, `emailsCopia` | ligados; vazio | e-mail válido | Cada envio ao cliente (lib/email.ts) | sim (avisos da OS) | config-comunicacao-pg |
| E-mails | Automático herdado da versão antiga | `notifOsConcluida` | desligado | — | Vale como Automático ao concluir até o modo do Envio do relatório ser gravado | não | relatorio-automatico-pg |

## No banco, sem tela e sem efeito

Colunas antigas que nada lê. Coluna não se apaga: ficam declaradas no teste, com o motivo.

| Coluna | Motivo |
|---|---|
| `Configuracao`.`osExigirFoto` | sem tela; nunca chegou à ficha da OS |
| `Configuracao`.`osExigirAssinatura` | sem tela; nunca chegou à ficha da OS |
| `Configuracao`.`osPermitirSemContrato` | sem tela; nunca chegou à ficha da OS |
| `Configuracao`.`osExigirQuestionario` | sem tela; nunca chegou à ficha da OS |
| `Configuracao`.`osPermitirEdicaoConcluida` | sem tela; nunca chegou à ficha da OS |
| `Configuracao`.`clienteRtObrigatorio` | sem tela; não é exigência do cadastro |
| `Configuracao`.`clienteArtObrigatorio` | sem tela; não é exigência do cadastro |
| `Configuracao`.`clienteExigirDocumento` | sem tela; o documento não é obrigatório, por decisão |
| `Configuracao`.`corrigirDigitacao` | sem tela |
| `Configuracao`.`mostrarMapa` | sem tela |
| `Configuracao`.`mostrarDistancia` | sem tela |
| `Configuracao`.`mostrarTecnicoProximo` | sem tela |
| `Configuracao`.`orcamentoMostrarValoresMateriais` | sem tela |
| `Configuracao`.`notifEmailAbrirOs` | sem tela; os avisos ficam nos modelos de e-mail e de WhatsApp |
| `Configuracao`.`notifEmailConcluirOs` | sem tela; os avisos ficam nos modelos de e-mail e de WhatsApp |
| `Configuracao`.`notifWhatsappAbrirOs` | sem tela; os avisos ficam nos modelos de e-mail e de WhatsApp |
| `Configuracao`.`notifWhatsappConcluirOs` | sem tela; os avisos ficam nos modelos de e-mail e de WhatsApp |
| `EmailConfig`.`notifMedicaoGerada` | sem tela; a fatura sai pelo Enviar |
| `EmailConfig`.`notifLembreteVencimento` | sem tela; quem lembra é a Régua de cobrança |
| `EmailConfig`.`diasLembreteVencimento` | sem tela; quem lembra é a Régua de cobrança |
| `EmailConfig`.`notifCobrancaVencida` | sem tela; quem cobra é a Régua de cobrança |
| `EmailConfig`.`notifOsAberta` | sem tela; a abertura não avisa por e-mail |
| `EmailConfig`.`notifContratoAssinatura` | sem tela; o contrato sai pelo Enviar |
| `DesempenhoConfig`.`notaBaixaAte` | sem tela |
