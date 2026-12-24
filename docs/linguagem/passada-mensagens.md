# Passada 13: textos que saem do sistema e mensagens de erro (23/12/2026)

Só o texto exibido muda. Rota, enum, coluna, permissão e dado gravado ficam como estão.

## Textos que saem do sistema

| Onde | Antes | Depois |
|---|---|---|
| Assunto dos e-mails (40 modelos) | Orçamento 120 — Empresa | Orçamento 120 · Empresa |
| Boleto emitido, assunto | Boleto de X — vencimento 10/01/2027 — Empresa | Boleto de X, vencimento 10/01/2027 · Empresa |
| Medição e aditivo da obra, assunto | Medição 2 — obra X — Empresa | Medição 2 da obra X · Empresa |
| Convite de admissão, assunto | Admissão — Empresa: preencha os seus dados | Admissão em Empresa: dados para preencher |
| Convite de admissão, prazo do link | 7 dia(s) | 7 dias |
| Lembrete de pedido de compra, sem contato no cadastro | Olá, comprador(a). | Olá, Nome do cliente. |
| Portal, situação do pedido de compra | Recebido — em conferência | Recebido, em conferência |
| Portal, chamado com serviço pendente | confirme os serviços pendentes — ou abra como emergência | confirme os serviços pendentes ou abra como emergência |
| Título das páginas do portal | Portal — Faturas | Portal · Faturas |
| OS pausada (escritório, app e chat) | Pausada — Falta de peça — há 2 h | Pausada: Falta de peça, há 2 h |
| Urgência informada pelo cliente | Urgente — Equipamento parado | Urgente: Equipamento parado |
| PDF do PMOC, laudo | Vigente — vence em 40 dias | Vigente · vence em 40 dias |
| PDF do PMOC, anexo | Anexo — ART nº 123 | Anexo: ART nº 123 |
| PDF da obra (boletim, aditivo, relatório, termo) | Obra: OBR-1 — Nome | Obra: OBR-1 · Nome |
| Relatório da OS, foto do serviço adicional | Adicional — foto 1 | Adicional, foto 1 |
| Ficha de admissão | CTPS — número | Número da CTPS |
| Calculadora de BTU | 3 pessoa(s) | 3 pessoas |

Ficam com travessão, porque identificam e não são frase: endereço ("Rua X, 10 — Centro") e equipamento ("Split Piso Teto — 48.000 BTU/h").
Também ficam os textos já gravados: descrição de conta, item de fatura e histórico.
O modelo de e-mail que a empresa editou continua com o texto dela.

### Separador dos assuntos

A regra EML-08 pedia um separador só nos assuntos de e-mail, o "—". Com o pedido de tirar o travessão, o separador único passou a ser "·". O travessão que faz parte do nome gravado do plano ou do equipamento fica.

## Mensagens de erro

Cada mensagem diz o que aconteceu e o que fazer.

| Caso | Antes | Depois |
|---|---|---|
| Login vencido | Não autorizado | Sessão encerrada. Entre de novo. |
| Sem permissão | Sem permissão para esta ação | Sem permissão para esta ação. Fale com o administrador. |
| Formulário recusado | Dados inválidos | Dados inválidos. Confira os campos e tente de novo. |
| Registro excluído ou de outra empresa | OS não encontrada | OS não encontrada. Atualize a página. |
| Falha ao gravar, carregar ou enviar | Não foi possível cancelar. | Não foi possível cancelar. Tente de novo. |
| Sem internet | Erro de conexão: nada foi salvo. | Sem conexão: nada foi salvo. Tente de novo. |
| Campo com valor errado | Data inválida. | Data inválida. Confira o campo. |
| Escolha que não vale mais | Veículo inválido. | Veículo inválido. Escolha outro. |
| Arquivo grande | Arquivo maior que 10 MB. | Arquivo maior que 10 MB. Envie um arquivo menor. |
| Leitura de foto | Não deu para ler a etiqueta | Não foi possível ler a etiqueta |

Cerca de 1.930 pontos em 1.010 arquivos.

Embaixo do próprio campo a frase fica curta ("Data inválida."): o lugar já diz o que corrigir.

No app do colaborador, o aviso de envio recusado mostra só o motivo do servidor. A orientação é a do app ("Nada foi perdido; o app tenta de novo.").

### O que ficou de fora

- Arquivos travados: Banco Inter, Itaú, webhooks, PlugNotas, cálculo e importação da folha.
- Páginas públicas de aprovação do relatório e da medição.
- 80 arquivos que os PRs abertos também mudam nas mesmas linhas. Entram quando esses PRs entrarem.

## Prints

Antes à esquerda, depois à direita, com os filtros abertos, a 1440 e a 390, na base de demonstração. Só as telas em que o texto muda de tamanho.

| Tela | 1440 | 390 |
|---|---|---|
| Ordens de serviço | [abrir](prints/passada-13/ordens-de-servico-1440.jpg) | [abrir](prints/passada-13/ordens-de-servico-390.jpg) |
| Contratos | [abrir](prints/passada-13/contratos-1440.jpg) | [abrir](prints/passada-13/contratos-390.jpg) |
| Contas a receber | [abrir](prints/passada-13/contas-a-receber-1440.jpg) | [abrir](prints/passada-13/contas-a-receber-390.jpg) |
| Contas a receber, campo aberto e etiqueta (só o depois) | [abrir](prints/passada-13/contas-a-receber-etiqueta-1440.jpg) | [abrir](prints/passada-13/contas-a-receber-etiqueta-390.jpg) |
| Estoque | [abrir](prints/passada-13/estoque-1440.jpg) | [abrir](prints/passada-13/estoque-390.jpg) |
| Estoque, campo aberto e etiqueta (só o depois) | [abrir](prints/passada-13/estoque-etiqueta-1440.jpg) | [abrir](prints/passada-13/estoque-etiqueta-390.jpg) |
| Agenda | [abrir](prints/passada-13/agenda-1440.jpg) | [abrir](prints/passada-13/agenda-390.jpg) |
