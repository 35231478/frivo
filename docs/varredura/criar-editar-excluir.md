# Tudo que se cria no Frivo: abrir, editar, duplicar, inativar, excluir e desfazer (22/12/2026)

A pergunta: depois de criado, dá para mexer? Cada linha da tabela responde para um tipo de registro. "Antes" é o Pacote E
([35231478/frivo#1364](https://github.com/35231478/frivo/pull/1364)) e "depois" é este ramo, em base local e com dados fictícios. Os prints estão em `docs/varredura/prints/criar-editar-excluir/` e os
testes de banco em `tests/unit/criar-editar-excluir-pg.test.ts`. Clientes e Fornecedores ficam com outra sessão.

**Como ler:** "sim" já existia; "**novo**" entrou nesta rodada; "regra" não se faz de propósito, e o motivo está em "Fica como está";
"falta" está em "O que ficou de fora"; "—" não se aplica. Excluir é sempre só sem uso: em uso, a tela diz onde e indica o caminho.
"Motivo" responde se a tela explica quando a ação não pode.

## A tabela

### Operação
| O que se cria | Abrir | Editar | Duplicar | Inativar e reativar | Excluir | Desfazer | Motivo | Celular |
|---|---|---|---|---|---|---|---|---|
| OS | sim | sim | **novo** | regra: cancela | regra | sim, reabre | sim | sim |
| Atividade da OS | sim | sim | sim | arquiva | sim | sim | sim | sim |
| Etapa com prazo da OS | sim | sim | — | cancela | — | **novo**, volta e retoma | **novo** | sim |
| Serviço adicional | sim | **novo** | — | — | **novo** | sim, volta a avaliar | **novo** | sim |
| Comentário externo da OS | sim | regra; o cliente corrige o dele em 15 min | — | — | **novo** | — | **novo** | sim |
| Anotação interna | sim | **novo** | — | descarta | regra | **novo**, reabre a descartada | sim | sim |
| Foto e anexo da OS | sim | sim, legenda | — | — | sim | — | sim | sim |
| Mensagem do chat | sim | regra | — | — | **novo**, em 15 min | — | — | sim |
| Equipamento | sim | sim | sim | sim | **novo** | — | **novo** | sim |
| Etiqueta QR | sim | sim | — | cancela | regra | regra | sim | sim |
| Veículo | sim | sim | — | sim | **novo** | — | **novo** | sim |
| Equipe | sim | sim | — | sim | **novo** | — | **novo** | sim |
| Colaborador | sim | sim | — | sim | **novo** | — | **novo** | sim |
| Admissão | sim | sim | — | cancela | regra | regra | sim | sim |
| Retorno programado | sim | sim | — | desiste | — | regra | sim | sim |
| ART | sim | sim | — | encerra | sim | sim | falta | sim |

### Comercial, contratos e PMOC
| O que se cria | Abrir | Editar | Duplicar | Inativar e reativar | Excluir | Desfazer | Motivo | Celular |
|---|---|---|---|---|---|---|---|---|
| Orçamento | sim | sim | sim | cancela | **novo**, só rascunho nunca enviado | sim, reabre | sim | sim |
| Foto do orçamento | sim | **novo**, legenda | — | — | sim | — | sim | sim |
| Pedido do cliente | sim | sim | — | — | falta | falta | falta | sim |
| Contrato | sim | sim | sim | suspende | **novo** | sim, reativa | **novo** | sim |
| Anexo do contrato | sim | falta, categoria | — | — | sim | — | sim | **novo** |
| Reajuste aplicado | sim | — | — | — | — | sim | sim | sim |
| Reajuste dispensado | sim | — | — | — | — | **novo** | **novo** | sim |
| Renovação | sim | sim, pelo contrato | — | — | — | falta | — | sim |
| Plano PMOC | sim | sim | sim | sim | **novo**, nunca publicado | sim | **novo** | sim |
| Licitação e edital | sim | sim | — | sim | sim | sim | sim | sim |
| Lance e pedido da ata | sim | falta, em outro PR | — | — | sim | — | sim | sim |

### Obras
| O que se cria | Abrir | Editar | Duplicar | Inativar e reativar | Excluir | Desfazer | Motivo | Celular |
|---|---|---|---|---|---|---|---|---|
| Obra | sim | sim | falta | sim | **novo** | sim, reabre | **novo** | sim |
| Etapa e item da planilha | sim | sim | sim | — | sim | — | sim | falta, a planilha é de leitura |
| Modelo de etapas | sim | **novo**, nome | — | — | sim | — | sim | sim |
| Medição da obra | sim | sim | — | cancela | sim, rascunho | sim | **novo** | sim |
| Aditivo | sim | sim | — | cancela | sim, rascunho | sim | **novo** | sim |
| Anotação do diário | sim | sim | — | — | **novo** | — | sim | sim |
| Pendência | sim | sim | — | — | sim | sim | falta | sim |
| Equipamento da obra | sim | sim, na ficha | — | — | **novo**, remove da obra | — | sim | sim |
| Termo de entrega anexado | sim | — | — | — | **novo** | **novo**, volta a pendente | **novo** | sim |
| Documento da obra | sim | falta, tipo | — | — | sim | — | sim | sim |

### Financeiro
| O que se cria | Abrir | Editar | Duplicar | Inativar e reativar | Excluir | Desfazer | Motivo | Celular |
|---|---|---|---|---|---|---|---|---|
| Conta a pagar | sim | sim | **novo** no menu | cancela | regra | **novo**, reabre a cancelada | **novo** | sim |
| Conta a receber | sim | sim | sim | cancela | sim, avulsa | **novo**, reabre a cancelada | **novo** | sim |
| Pagamento e recebimento | sim | sim | — | — | — | sim, estorna | sim | sim |
| Despesa que se repete | sim | sim | — | **novo**, pausa e retoma | encerra | — | sim | sim |
| Fatura | sim | sim, rascunho | falta | cancela | regra | **novo**, desfaz NF, boleto e envio | **novo** | sim |
| Conta financeira e transferência | sim | sim | — | sim | sim | sim | sim | sim |
| Conciliação e regra automática | sim | sim | — | — | sim | sim | sim | sim |
| Importação de extrato | falta | — | — | — | falta | falta | — | — |
| Despesa de campo | sim | **novo**, valor e categoria | — | — | sim | **novo**, reabre a recusada | sim | sim |
| Comissão estornada na revisão | sim | — | — | — | — | **novo**, até o mês fechar | sim | sim |
| Regra de comissão | sim | sim | falta | sim | **novo** | — | **novo** | sim |

### Compras e estoque
| O que se cria | Abrir | Editar | Duplicar | Inativar e reativar | Excluir | Desfazer | Motivo | Celular |
|---|---|---|---|---|---|---|---|---|
| Pedido de compra | sim | sim | **novo** | cancela | **novo**, nunca enviado | **novo**, reabre | **novo** | sim |
| Nota de compra | sim | sim | — | descarta | — | sim, estorna | falta na já lançada | sim |
| Contagem de estoque | sim | sim | — | cancela | sim | sim | falta na já contada | sim |
| Separação, consumo e devolução | sim | sim | — | — | — | sim | sim | sim |
| Movimento manual | sim | regra | — | — | regra | regra: lança o contrário | — | sim |

### Cadastros e configurações
| O que se cria | Abrir | Editar | Duplicar | Inativar e reativar | Excluir | Motivo | Celular |
|---|---|---|---|---|---|---|---|
| Produto e perfil de acesso | sim | sim | sim | sim | sim | sim | sim |
| Serviço | sim | sim | **novo**, com os materiais | sim | sim | sim | sim |
| Kit de material | sim | sim | **novo**, com os itens | sim | sim | sim | sim |
| Tabela de preços | sim | sim | **novo**, com os preços | sim | sim | sim | sim |
| Tipo de OS | sim | sim | **novo** | sim | sim | sim | sim |
| Modelo de etapas da OS | sim | sim | **novo** | sim | sim | sim | sim |
| Modelo de documento | sim | sim | **novo** | sim | sim | sim | sim |
| Modelo de encargos | sim | sim | **novo** | sim | sim | sim | sim |
| Regra fiscal de produto | sim | sim | **novo** | sim | sim | sim | sim |
| Formulário | sim | sim | sim | arquiva | **novo** | **novo** | sim |
| Modelo de checklist de veículo | sim | sim | **novo** | sim | **novo** | **novo** | sim |
| Modelo de checklist de equipamento | sim | sim | falta | sim | **novo** | **novo** | sim |
| Tipo de equipamento | sim | sim | falta | sim | sim | sim | sim |
| ISS por município | sim | sim | — | — | sim | sim | sim |
| Categoria financeira | sim | sim | — | sim | sim | falta no grupo | sim |
| Natureza de operação e série da NF-e | sim | sim | — | sim | regra | sim | sim |
| Usuário | sim | sim | — | sim | falta, convite nunca aceito | sim | sim |
| Foto do perfil | sim | sim | — | — | **novo** | — | sim |
| Texto do e-mail | sim | sim | — | — | **novo**, volta ao padrão | — | sim |
| Modelo de WhatsApp, setor, marcador, régua, teto de desconto | sim | sim | — | sim | sim | sim | sim |
| Filtro salvo e colunas da lista | sim | sim, em outro PR | — | — | sim | — | sim |

## Corrigidos

### CE-01. Registro criado por engano não saía
- Contrato, orçamento, obra, PMOC, equipamento, equipe, colaborador, veículo, formulário, modelos de checklist, regra de comissão e pedido de compra só se inativavam ou cancelavam.
- Agora têm Excluir. O uso é lido do próprio banco: qualquer tabela que aponte para o registro, aberta ou fechada, impede. A tela diz onde está em uso antes de perguntar.
- A exclusão fica registrada no histórico da empresa.
- **Prints:** `antes|depois-excluir-veiculo-{1440,390}.png` e `depois-excluir-em-uso-{1440,390}.png`.

### CE-02. Clonar nos cadastros
- Só Produtos tinha Clonar. Entrou nos cadastros marcados na tabela, com os itens de dentro (materiais, preços, etapas). O registro novo só existe depois de salvar.
- **Prints:** `antes|depois-clonar-servico-{1440,390}.png`.

### CE-03. Pedido de compra cancelado era o fim
- Agora reabre na situação em que estava, e se duplica. O rascunho nunca enviado se exclui.
- **Prints:** `antes|depois-pedido-cancelado-{1440,390}.png`.

### CE-04 e CE-05. Conta cancelada por engano
- A conta a pagar e a conta a receber avulsa reabrem com o saldo. A que nasceu de fatura, contrato, orçamento, obra ou reembolso volta por eles, e o menu diz por onde. Sem essa trava, a mesma cobrança existiria duas vezes.
- **Prints:** `antes|depois-conta-cancelada-{1440,390}.png`.

### CE-06. Ação da conta que sumia
- Editar e Cancelar ficam no menu, desligados e com o motivo, quando a conta está paga.

### CE-07. Fatura não voltava um passo
- NF ou boleto registrado à mão com o número errado, ou envio antes da hora, só se resolviam cancelando a fatura. Agora cada passo se desfaz, do último para o primeiro.
- A nota emitida pelo sistema e o boleto do banco seguem com o próprio cancelamento. Com recebimento, o estorno vem antes. A rotina do contrato não reenvia a fatura que voltou a rascunho.
- **Prints:** `antes|depois-fatura-desfazer-{1440,390}.png`.

### CE-08 a CE-10. Obra
- CE-08: o equipamento ligado à obra errada sai dela. A ficha continua no cliente, e a garantia dada pela obra sai junto.
- CE-09: o termo anexado errado se remove e volta a pendente. O assinado pelo link fica.
- CE-10: a anotação do diário se exclui na tela.

### CE-11. Reajuste dispensado por engano
- A dispensa se desfaz e o reajuste volta a ser sugerido. O valor do contrato não muda.

### CE-12 a CE-15 e CE-18. OS
- CE-12: o comentário externo da equipe se exclui, com o texto no histórico. A resposta do cliente não.
- CE-13: a etapa com prazo volta à anterior, e as etapas canceladas se retomam.
- CE-14: o serviço adicional se corrige e se exclui no escritório enquanto está "A avaliar", como no aplicativo.
- CE-15: a anotação interna muda de texto, e a descartada reabre.
- CE-18: Duplicar OS, em Mais opções. Leva cliente, local, tipo, serviço, prioridade e equipamentos. Data e técnico não vêm.
- O menu ⋮ ficava aberto por cima da tela nova quando o item era um link. Agora fecha em todas as telas.
- **Prints:** `antes|depois-os-duplicar-{1440,390}.png`.

### CE-16 e CE-17. Foto do perfil e texto do e-mail
- A foto do perfil se remove. O texto do e-mail volta ao padrão.
- **Prints:** `antes|depois-foto-perfil-{1440,390}.png` e `antes|depois-email-padrao-{1440,390}.png`.

### CE-19. Despesa que se repete sem pausa
- O sistema já sabia pausar, mas nenhuma tela oferecia. Agora o detalhe da conta tem Pausar e Retomar.
- Retomar deixava canceladas as contas dos meses pausados, e elas nunca mais seriam cobradas. Agora as que a pausa cancelou voltam, do mês atual em diante. A pulada à mão continua cancelada.
- **Prints:** `antes|depois-repeticao-pausar-{1440,390}.png`.

### CE-20 a CE-23. Outros
- CE-20: a despesa de campo recusada por engano reabre no escritório.
- CE-21: o modelo de etapas da obra muda de nome.
- CE-22: a legenda da foto do orçamento se corrige no rascunho.
- CE-23: a medição e o aditivo fechados dizem por que não mudam e qual o caminho.
- Os checklists de veículo e o ISS por município mostravam lista vazia quando a leitura falhava. Agora mostram o erro e "Tentar de novo".

## Fica como está, de propósito
- OS, fatura e conta a pagar não se excluem: cancelam-se, e o histórico fica.
- Movimento manual de estoque e nota autorizada se corrigem com o lançamento contrário.
- Contrato gerado por orçamento, PMOC já publicado e orçamento já enviado não se excluem.
- Série da NF-e não se exclui: o número já usado não pode voltar.
- A mensagem do chat não se edita: exclui-se em até 15 minutos.
- Etiqueta QR e admissão canceladas não voltam: cria-se outra.

## O que ficou de fora
Por ordem do que mais atrapalha:
1. Importação de extrato: sem lista das importações e sem desfazer.
2. Pedido do cliente no orçamento: sem retirar e sem trocar.
3. Fatura cancelada: não reabre nem se duplica. O caminho é faturar de novo.
4. Planilha da obra no celular: só leitura, sem dizer.
5. Obra: não se duplica. Renovação de contrato: sem desfazer; hoje se corrige pela edição.
6. Usuário com convite nunca aceito: não se exclui.
7. Duplicar tipo de equipamento, modelo de checklist de equipamento e regra de comissão.
8. Tipo do documento da obra e categoria do anexo do contrato: não se editam.
9. Motivo que falta: ART encerrada, pendência da obra, nota de compra lançada, contagem já contada, grupo de categoria.

## Decisões do dono
Tomadas em 22/12/2026 e feitas em seguida:
- **Portal:** o cliente cancela o chamado que abriu enquanto ninguém saiu para atender, corrige o próprio comentário em até 15 minutos e retira o pedido em conferência. A empresa é avisada nos três casos.
- **Chat:** sem editar. O autor exclui a própria mensagem em até 15 minutos e fica "Mensagem apagada".
- **Despesa de campo:** o escritório corrige valor e categoria antes de pagar, com o motivo. O valor original fica no histórico e o técnico é avisado.
- **Comissão:** a decisão da revisão pode ser trocada até o mês fechar, com o registro de quem trocou.

Como cada uma foi lida:
- "Saiu para atender" é o toque em "A caminho" ou "Cheguei", ou o serviço iniciado. Só quem abriu o chamado cancela.
- Despesa do bolso já aprovada: a conta do reembolso acompanha o valor novo, até ser paga. Paga pela empresa: a conta nasce paga, então primeiro se desaprova.
- O mês da comissão é o da decisão. Também trava se o acerto dela já entrou num fechamento. Com o mês reaberto, volta a trocar.

## Em outros PRs abertos
Filtro salvo ([35231478/frivo#1326](https://github.com/35231478/frivo/pull/1326)), linha da lista de contratos ([35231478/frivo#1285](https://github.com/35231478/frivo/pull/1285)), versões do orçamento ([35231478/frivo#1329](https://github.com/35231478/frivo/pull/1329) e [35231478/frivo#1304](https://github.com/35231478/frivo/pull/1304)) e licitações ([35231478/frivo#1351](https://github.com/35231478/frivo/pull/1351)).
