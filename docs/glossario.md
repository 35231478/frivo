# Glossário do Frivo

O termo certo de cada coisa e os termos proibidos, num lugar só. Vale para tela, menu, janela, aviso, ajuda (ⓘ), e-mail, WhatsApp, PDF, planilha, app do colaborador, escritório no celular e portal do cliente.

Termo novo entra aqui antes de entrar no código. O tom, o limite de texto por tela e a grafia ficam em `docs/vocabulario.md`.

**Palavra formal e técnica (Edione, 26/12/2026):** o sistema usa a palavra que qualquer empresa do ramo entende, nunca o jeito de falar de uma empresa só. Nome novo de tela, botão, situação ou aviso passa por essa pergunta antes de entrar. Ficam os nomes oficiais: PMOC, ART, NFS-e, boleto e laudo da qualidade do ar. A IA entende o jeito de falar da pessoa e responde com o termo da tela.

**Quando duas regras divergem:** vale o que o Edione aprovou por último. Dúvida de financeiro, contratos, vendas, estoque e compras segue o Conta Azul; dúvida de OS, atividades, equipamentos, formulários, equipes e frota segue o Field. Se os dois existirem na mesma tela, vale o do módulo. Mudança só no texto exibido: nunca em rota, enum, coluna, permissão nem dado gravado.

## Nomes

| Use | No lugar de | Observação |
|---|---|---|
| Versão (do orçamento) | Revisão, Cópia | Os itens, os valores e o desconto do orçamento guardados em um momento: "Guardar versão", "Comparar versões", "Restaurar". "Versão atual" é o orçamento como está. Clonar cria outro orçamento. |
| Local | Endereço, Unidade, Local de atendimento | O lugar do cliente onde o serviço acontece. "Endereço" continua só como o campo de rua dentro do Local. |
| Obra | Projeto | O trabalho com etapas, custo e entrega. |
| Agenda | Calendário | A tela das atividades por dia, semana e mês. |
| Painel | Dashboard | A tela inicial com os números. |
| Fluido refrigerante | Gás, Gás refrigerante | Em campo, lista, relatório, PDF e mensagem. |
| Fatura | Medição, Boletim de medição (na OS, na nota e no contrato) | A cobrança da OS e do contrato: "Faturar", "Fatura 21", "Aprovar a fatura". Medição fica só para a leitura do equipamento e para a cobrança em Obras. |
| Faturamento de contratos (permissão) | Medições | A permissão do Financeiro que fatura OS e contratos: "Financeiro › Faturamento de contratos". Em Obras, a permissão continua "Medições". |
| Saldo previsto no fim do mês | Saldo projetado, Saldo futuro | O saldo de hoje, mais o que há a receber e menos o que há a pagar até o fim do mês. O mesmo número do Fluxo de caixa. |
| Líder da equipe | Encarregado | Quem lidera a equipe em campo, no Desempenho, nas ocorrências e no chat do app. Fica o "Encarregado (DPO)" da privacidade, que é o nome da lei. |
| Relatório da OS | Laudo, Laudo técnico | O documento do serviço feito. Laudo fica só no laudo da qualidade do ar. |
| Modelo de relatório | Template, Layout | O que aparece no relatório da OS, com o nome que a empresa dá. Escolhido no cliente ou no tipo de OS; sem escolha, "Padrão da empresa". |
| Formato (do relatório) | Modelo | Padrão, Vistoria, Higienização ou Desinstalação: a organização do conteúdo, por tipo de OS. |
| OS a conferir | Materiais a conferir | A fila das OS concluídas esperando a conferência do material e dos valores. |
| OS a faturar | Faturamento pendente, OS para faturar | A fila das OS concluídas com algo a cobrar, ainda sem fatura. Com a conferência ligada, entram depois de conferidas. |
| App do colaborador | App do técnico, App de campo | O app de quem trabalha em campo. No código: `lib/colaborador/app.ts`. Aprovado em 09/12/2026. |
| Colaborador | Técnico (como cadastro) | A pessoa cadastrada. "Técnico" fica só como função da pessoa (e em "responsável técnico", "visita técnica"). Aprovado em 09/12/2026; substitui a regra da Onda 7, que usava "Técnico" para o papel em campo. |
| Etiqueta | QR Code (quando é o adesivo) | O adesivo físico com o QR, colado no equipamento. "QR Code" continua como o código. Aprovado em 09/12/2026. |
| Atendente | Dono (da conversa) | Quem está com a conversa do WhatsApp no Atendimento: "Sem atendente", "em atendimento por". Varredura 16/12/2026. |
| Pedidos da equipe | Comando, Bot, Robô | As ações que a equipe pede pelo WhatsApp da empresa e confirma na conversa ou pelo link, dentro do Frivo. Chave em Configurações › WhatsApp; em Meu perfil, "Pedidos pelo WhatsApp". |
| Celular conectado | Número autorizado, Número vinculado | O celular que o próprio usuário conectou com o código de Meu perfil. Ações: "Conectar celular", "Trocar celular", "Desconectar". |
| Plano e faturamento | Plano e assinatura, Minha assinatura | A tela da empresa cliente com o plano do Frivo, a forma de pagamento e as faturas. Decisão do Edione em 22/12/2026. |
| Adiantamento de salário | Vale (do colaborador) | O dinheiro pago antes do salário e descontado na folha. Botão "Novo adiantamento", coluna "Adiantamentos", categoria Adiantamento Salarial. "Vale" fica só em vale-transporte e vale-alimentação. Decisão do Edione em 25/12/2026. |
| Contracheque | Holerite, recibo de pagamento | O PDF do contador com o salário de cada um. Botão "Importar contracheques" na Folha do mês; "Contador" e "Frivo" são as colunas da conferência. |
| Folha do mês | Fechar folha, Folha no financeiro | A tela do Financeiro com os salários, as guias e os benefícios do mês, de onde saem as contas a pagar. "Custo de pessoal" é só a análise, em Relatórios. |
| Pavimento | Andar, Piso, Bloco (como nome do grupo) | O grupo opcional dos itens do orçamento e da OS, com subtotal. O nome de cada um é livre: "Térreo", "Cobertura", "Bloco B". |
| Ambiente | Cômodo, Sala (como nome do grupo) | O grupo dentro do pavimento: "Recepção", "Sala 101". |
| Desconto do pavimento | Desconto do grupo, Desconto parcial | O desconto de um pavimento, em R$ ou %, sobre os itens dele. |
| Desconto da venda | Desconto geral, Desconto total (como nome do campo) | O desconto da venda inteira. Com desconto do pavimento, vale sobre o que sobra. |
| Limite de desconto | Teto de desconto, Alçada | O percentual máximo que o perfil de acesso dá no orçamento sem aprovação. Conta o desconto digitado e o preço abaixo da tabela. Decisão do Edione em 24/12/2026. |
| Aprovar desconto, Recusar desconto | Liberar desconto, Autorizar desconto | A decisão sobre o orçamento acima do limite. Até lá, ele fica "Desconto a aprovar". |
| Biblioteca de climatização | Catálogo pronto, Modelos de serviço | Os serviços, produtos e formulários prontos que a empresa marca e importa. O que entra é da empresa: mudar a biblioteca não muda o cadastro. |
| Tempo previsto (do serviço) | Duração estimada, Tempo médio | As horas no local para uma unidade do serviço. Com as Pessoas na equipe, dá as horas de trabalho. |
| Formação de preço | Calculadora de preço, Precificação, Preço pelo custo | A conta do preço de um serviço: hora da equipe, materiais inclusos, deslocamento, impostos e margem. Dá o Preço sugerido, que só vira Valor de venda quando a pessoa usa e salva. |
| Custo informado (do produto) | Custo manual, Custo estimado | O custo de uma unidade digitado no cadastro. Vale só para formar preço, sem Custo médio e sem nota de compra. |
| Custo da hora por pessoa | Hora-homem, Homem-hora | O custo de uma hora de uma pessoa da equipe. Em branco, vale a média do Custo de pessoal. |
| Dia não útil | Fim de semana (na regra do cronograma do PMOC) | Sábado, domingo, feriado nacional e feriado de Configurações › Feriados. A visita do PMOC adianta, posterga ou mantém a data. |
| Veículo da equipe | Carro da equipe | O veículo vinculado no cadastro da equipe. Entra nas OS dela; com mais de um, o primeiro em uso pela ordem da placa. Na troca de técnico, acompanha; o escolhido à mão fica. |
| Veículo padrão | Carro do colaborador | O veículo do dia no cadastro do colaborador. Entra nas OS em que ele responde sem equipe. Não é o responsável do cadastro do veículo. |
| Memória da empresa | Aprendizado da IA, Treinamento, Preferências da IA | As regras que a empresa confirmou para a Frivo IA usar nos cartões. Cada linha é uma "regra": "Confirmada por", "Recusada". O nome dito na frase é "Outro nome" do cliente ou do produto, e não "apelido" no rótulo. |
| OS | Ordem de serviço | OS em rótulos, colunas e etiquetas; "Ordem de serviço" em título de página e na primeira menção em texto corrido. |

## Ações

| Use | Quando | Não use |
|---|---|---|
| Novo / Nova + entidade | Criar um registro: "Novo cliente", "Nova OS", "Novo local" | Adicionar, Criar, Cadastrar, Incluir |
| Adicionar + o que | Incluir um item dentro de um formulário: "Adicionar item", "Adicionar foto", "Adicionar etapa" | Novo |
| Salvar | Confirmar formulário ou diálogo de edição. "Confirmar" só em diálogo de confirmação; "Aplicar" só em reajuste | Gravar |
| Clonar | Criar um registro novo com os dados de outro, que não muda; o nome ganha "(cópia)". Como no Conta Azul. Decisão do Edione em 24/12/2026. Texto e link continuam "Copiar" | Duplicar, Criar cópia |
| Editar | Mudar um registro. Senha: "Trocar senha"; situação: "Mudar situação". No financeiro, os nomes do Conta Azul ("Alterar vencimento") | Alterar, Modificar |
| Pesquisar | Procurar em lista ou campo. Fonte externa (Receita, CEP, Serasa): "Consultar" | Buscar, Procurar |
| Mais filtros | Financeiro, Vendas, Compras, Estoque e os cadastros do Conta Azul: botão na linha da busca, com a seta e a contagem dos ligados. Abre o menu com os nomes; escolher um abre o campo, a escolha vale na hora e vira etiqueta com ×. "Limpar filtros" tira todos. Com um filtro só, ele fica à vista e o botão não existe | Filtros, Filtrar, Aplicar filtros |
| Filtrar | Operacional (OS, Atividades, Agenda, Contratos, Equipamentos, Veículos, Colaboradores, Ocorrências, Mapa e Linha do tempo): abre a gaveta Filtros, com busca, estrela em cada filtro e a aba Salvos. Vale na hora | Mais filtros |
| Concluir | Terminar OS ou atividade. "Fechar" só fecha janela; "Fechar mês" encerra competência | Finalizar, Encerrar |
| Excluir | Apagar de vez | Remover, Apagar, Deletar |
| Inativar | Tirar das listas e dos seletores, com o histórico guardado (cliente, produto, perfil…) | Desativar, Arquivar, Excluir |
| Remover | Desvincular uma coisa da outra (um equipamento da OS, um orçamento da OS, um colaborador da equipe). Aprovado em 07/12/2026; substitui a regra da Onda 7, que usava "Excluir" também para vínculo | Apagar o cadastro |
| Cancelar | OS, orçamento, fatura e cobrança que não vão seguir. Também a assinatura do Frivo; desfazer, com acesso ainda valendo, é "Reativar assinatura" | Inativar, Anular |
| Encerrar ART | Tirar a ART, ou um item da múltipla, dos avisos de vencimento. Vale só no Frivo e não dá baixa no CREA. O contrato deixa de mostrá-la como atual. "Reabrir" desfaz. "Sem plano vigente" é a que não cobre mais nenhum plano; "Manter" tira só o aviso | Dar baixa, Cancelar ART |
| Usar esta ART | No contrato sem ART atual, confirmar a do plano vigente. O Frivo só sugere: o contrato muda depois da confirmação ou, na edição, ao salvar | Aplicar, Vincular ART |
| Encerrar conta | Pedido do administrador para sair do Frivo, com prazo para reativar. "Em encerramento" é a situação; "Reativar conta" desfaz. Só para a conta da empresa | Cancelar conta, Excluir conta, Desativar conta |
| Backup da conta | O arquivo com todos os dados da empresa (Configurações › Exportar dados). "Exportar dados" é a exportação por parte | Exportação completa |
| Conferir | Revisar o material e os valores da OS concluída antes de faturar (a etapa "A conferir"; a OS fica "Conferida") | Aceite do cliente, aprovação do orçamento, relatório ao cliente |
| Revisar e enviar | Ler o relatório da visita (e corrigir o texto do colaborador) antes de mandar ao cliente | A conferência da OS para cobrar |
| Enviar para assinar | Gerar o link de um documento do colaborador e liberar o documento no app dele | Solicitar assinatura, Compartilhar |
| Dar visto | Registrar a leitura de uma parte do contrato ou documento (cláusula, anexo). A assinatura só abre com todos os vistos. Decisão do Edione, 30/12/2026 | Rubricar, Li e concordo, Marcar como lido |
| Recusar o documento | Registrar que a pessoa não quis assinar um documento voluntário da admissão; o selo fica "Recusado" | Rejeitar, Negar, Pular |
| Documentos junto com o contrato | Os modelos que a pessoa assina na mesma admissão, depois do contrato. Cada um é Obrigatório ou Voluntário | Fila de documentos, Kit admissional, Opcional |
| Documentos em lote | Um modelo enviado para vários colaboradores de uma vez, cada um com o próprio documento para assinar. Cada envio tem a sua lista de quem falta | Disparo, Envio em massa, Campanha |
| Desativar o link | Tirar do ar um link enviado (admissão, documento para assinar, documentação da equipe, modo TV); o selo fica "Link desativado". Varredura 16/12/2026. "Desativar" também desliga um recurso da própria pessoa (verificação em duas etapas, notificações do aparelho) | Inativar um cadastro |
| Fim da experiência | O último dia da experiência ou da prorrogação do colaborador, pelos prazos da empresa | Vencimento do contrato, Término do período probatório |
| Arquivar | Só atividade da OS (some da lista e volta com "Com as arquivadas") | Cadastro |

## Conceitos que ficam distintos

| Par | Quando usar cada um |
|---|---|
| Faturar / Fatura × Medição | Fatura = cobrança de OS, venda ou contrato, avulsa ou periódica. Medição = leitura do equipamento (pressão, corrente, temperatura) ou, em Obras, a cobrança pelo que foi executado, com o boletim. Mudou em 30/12/2026: antes, a fatura do contrato se chamava medição |
| Cobrança × Boleto | Cobrança = a linha do Contas a receber. Boleto = o título bancário emitido para ela |
| Inativar × Cancelar | Inativar = cadastro. Cancelar = documento ou OS |
| Produto / Material / Peça | Produto = cadastro. Material = produto incluso no serviço (separado para a OS). Peça = produto cobrado à parte na OS |
| Anexo × Documento | Anexo = arquivo que a pessoa sobe (foto, PDF, contrato assinado). Documento = o que o sistema emite (relatório, orçamento, fatura, NF) ou documento legal datado (CNH, ASO, CRLV) |
| Em aberto × Rascunho (NFS-e) | Em aberto = fatura liberada e ainda sem NFS-e. Rascunho = a mesma fatura, com a descrição da nota já guardada |
| Confirmação da visita × Situação | Situação = o andamento da atividade (Agendada, Em andamento, Concluída). Confirmação = a resposta do cliente sobre o dia: A pedir, Pedido enviado, Confirmada ou Pediu outro dia. "Pedir confirmação" envia o link; "Remarcar" muda o dia |
| NFS-e × RPS | NFS-e = a nota autorizada pela prefeitura, com o número dela. RPS = o recibo provisório enviado para virar a nota |
| Venda avulsa × Contrato | O tipo de negociação da nota: Contrato = fatura de um contrato. Venda avulsa = as demais (OS, orçamento ou fatura avulsa) |

## Em campo: app do colaborador e celular

O app do colaborador e o escritório no celular usam o mesmo termo das telas do computador. A tabela lista os nomes próprios do trabalho em campo.

| Use | O que é | No lugar de |
|---|---|---|
| Meu dia | A tela de abertura do app: as atividades de hoje | Home |
| Atividade | O serviço de uma pessoa ou equipe dentro da OS | Tarefa, Serviço (quando é a atividade) |
| A caminho / Cheguei | Os dois avisos ao cliente antes de começar | Saí, Estou indo |
| Concluir atividade | Terminar a atividade no app. "Encerrar sem concluir" fecha a visita que não terminou, com o motivo | Finalizar |
| Pausar atividade | Parar sem concluir, para voltar depois | Suspender |
| Falta completar | A OS do Serviço já feito registrada sem o que o checklist ou as fotos pedem. Não segura a próxima OS e fica no Meu dia até ser concluída. Decisão do Edione, 01/01/2027 | Em andamento (quando o serviço já terminou), Pendente |
| Pedir material | No app: pausar a atividade por falta de peça ou material, com aviso ao escritório | Solicitar peça |
| Não atendido | O equipamento previsto que ficou sem serviço, com o motivo | Pulado, Ignorado |
| Sincronização | A fila do que foi feito sem sinal e ainda não subiu | Upload, Fila de envio |
| Sem sinal | O aparelho sem internet, no app. No escritório, "Sem conexão" | Offline |
| Escritório | Quem trabalha no painel, do ponto de vista do app | Painel (como pessoa), Base, Central |
| Despesa de campo | Combustível, pedágio, refeição lançados no app | Gasto, Reembolso (como o lançamento) |
| Checklist do veículo | A conferência do veículo antes de sair | Vistoria do carro |
| Etiqueta | O adesivo com o QR colado no equipamento | QR (quando é o adesivo) |

- **Um toque por ação:** o botão diz a ação inteira ("Concluir atividade", "Salvar a série no cadastro"), sem pergunta de volta quando nada se perde.
- **Sem frase explicativa no meio da tela:** o porquê vai na ⓘ. Fica visível só o aviso com o problema e a ação ("OS fora do aparelho. Abra uma vez com sinal.").
- **Técnico** continua como a função da pessoa e nos avisos ao cliente ("Técnico a caminho"). O cadastro é **Colaborador**.

## Termos proibidos na tela

O teste `tests/unit/glossario.test.ts` lê esta tabela e reprova qualquer termo proibido em texto de tela, mensagem, PDF, e-mail e app (components/, app/ e lib/): não há contagem a manter, a conta é zero. A exceção é a lista de pendências do teste: arquivo preso em PR aberto, com o número exato e o motivo, que só diminui. O termo vale como escrito (maiúscula conta). A terceira coluna lista os trechos em que o termo é permitido, separados por ponto e vírgula.

| Proibido | Use | Permitido só em |
|---|---|---|
| Dashboard | Painel | |
| Duplicar | Clonar | |
| Criar cópia | Clonar | |
| Calendário | Agenda | |
| Projeto | Obra | "Projeto executivo"; "Projeto e ART"; "Projeto do ambiente" |
| Projetos | Obras | |
| Gás | Fluido refrigerante | |
| gás | fluido refrigerante | "Energia elétrica e gás"; "Carga de gás refrigerante e verificação de vazamentos" |
| App do técnico | App do colaborador | |
| app do técnico | app do colaborador | |
| App de campo | App do colaborador | |
| app de campo | app do colaborador | |
| Materiais a conferir | OS a conferir | |
| Faturamento pendente | OS a faturar | |
| Gerar medição | Faturar | |
| Gerar Medição | Faturar | |
| boletim de medição | fatura | |
| Medição de serviços | Fatura | |
| Financeiro › Medições | Financeiro › Faturamento de contratos | |
| Encarregado | Líder da equipe | "Encarregado (DPO)"; "Encarregado pelo tratamento" |
| encarregado | líder da equipe | |
| laudo técnico | relatório da OS | |
| Laudo técnico | Relatório da OS | |
| laudo da OS | relatório da OS | |
| Prazo de atendimento estourado | Prazo de atendimento vencido | |
| OS para faturar | OS a faturar | |
| Local de atendimento | Local | |
| Unidade de atendimento | Local | |
| Dono da conversa | Atendente | |
| Deletar | Excluir | |
| Apagar | Excluir | |
| Gravar | Salvar | |
| Buscar | Pesquisar | |
| Procurar | Pesquisar | |
| Mais ações | Mais opções | No rodapé do registro aberto, Outras ações. |
| Finalizar | Concluir | |
| Desativar | Inativar | "Desativar o link"; "Desativar a verificação"; "Desativar neste aparelho" |
| Frivo Técnico | Frivo | |
| Novo vale | Novo adiantamento | |
| Vales | Adiantamentos | |

O item "Carga de gás refrigerante e verificação de vazamentos" é o nome gravado do item no checklist de fábrica das empresas que já usam: trocar o texto exige mudar dado gravado, o que fica para decisão.

## O que não muda

- **Unidade de medida:** "Unidade do estoque", "Unidade tributável", "Unidade da capacidade", "un" nas quantidades.
- **Unidade externa e unidade interna:** as partes do equipamento (condensadora e evaporadora).
- **Endereço como campo:** rua, número, bairro, cidade e CEP de um Local, de um cliente ou da empresa; o endereço IP no aceite.
- **Nomes no banco e no código:** tabelas, colunas, rotas e endereços das páginas ficam como estão. A troca é só no texto que a pessoa lê. Nenhum dado muda.
- **Nome que a empresa deu:** um Local chamado "Unidade Sousas" continua com esse nome.
- **Medição fora de Obras e da leitura do equipamento:** o teste `tests/unit/nomes-formais.test.ts` reprova. A lista de onde ela pode aparecer, com o motivo, fica no próprio teste.
- **Histórico já gravado:** os registros da OS de antes de 09/12/2026 continuam dizendo "(app do técnico)". O resumo do histórico lê os dois.
