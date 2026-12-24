# Os primeiros 30 minutos de quem nunca viu o Frivo (24/12/2026)

Duas empresas fictícias, criadas do zero e levadas só pela tela até o primeiro recebimento:

- **Dono de 6 pessoas**: vem de planilha e WhatsApp. Feito inteiro em 1440 e de novo em 390.
- **Quem trabalha sozinho**: sem funcionário, só no celular (390).

O percurso rodou no navegador, com o build de produção e uma base local zerada. O relógio soma o que o sistema demorou de verdade com o tempo de uma pessoa: 0,3 s por tecla, 2,5 s por clique e 8 s para ler cada tela nova. A pessoa do modelo não erra: o tempo real é maior, mas a comparação entre antes e depois vale.

## Relógio

**Dono de 6 pessoas** (relógio acumulado)

| Etapa pronta | 1440 antes | 1440 agora | 390 antes | 390 agora |
|---|---|---|---|---|
| Cadastro e senha | 1m30 | 1m19 | 1m21 | 1m21 |
| Dados da empresa e logo | 2m00 | 1m46 | 2m02 | 1m47 |
| Técnico cadastrado e convidado | 4m05 | 2m52 | 3m31 | 2m55 |
| 12 clientes importados | 5m08 | 3m39 | 4m18 | 3m39 |
| Primeiro equipamento | 6m04 | 4m26 | 5m30 | 4m29 |
| Primeira OS agendada | 7m19 | 5m08 | 6m17 | 5m10 |
| Técnico no Meu dia | 9m06 | 6m54 | 8m03 | 6m57 |
| OS concluída no celular | 11m59 | 8m29 | 9m38 | 8m31 |
| Fatura pronta | 15m05 | 10m02 | 12m10 | 10m05 |
| **Primeiro recebimento** | **16m08** | **10m23** | **12m30** | **10m26** |
| Telas · cliques · teclas | 68 · 135 · 268 | 42 · 83 · 246 | 51 · 99 · 267 | 42 · 83 · 252 |

O 1440 de antes inclui as voltas de quem procura (menu, Mais ações, ficha do técnico). O 390 veio em seguida, já sem elas: é a comparação mais justa, 2 minutos a menos. O ganho maior não aparece no relógio: nenhuma etapa termina mais em erro ou sem dizer o próximo passo.

**Quem trabalha sozinho** (390)

| Etapa pronta | Antes | Agora |
|---|---|---|
| Cadastro e senha | 1m20 | 1m20 |
| Dados da empresa | 1m47 | 1m47, com a logo |
| O próprio dono em campo | 2m32 | 2m35 |
| Primeira OS agendada | 4m06 | 3m51 |
| Entrou no app | 6m07 | 5m12 |
| OS concluída | 7m02 | 6m07, já na tela de cobrança |
| **Primeiro recebimento** | **8m20** | **7m32** |
| Telas · cliques · teclas | 33 · 69 · 200 | 30 · 59 · 196 |

Antes, este recebimento era uma receita solta, sem ligação com a OS, e os Primeiros passos paravam em 5 de 6. Agora sai da OS, com fatura, e o cartão termina.

## Onde travava e o que foi feito

| Etapa | O que acontecia | Agora |
|---|---|---|
| Cadastro (390) | O aviso "Confira o e-mail" ficava fora da tela | A tela desce até ele |
| Dados da empresa | O endereço do CNPJ era jogado fora e o passo 1 não ficava feito | O endereço entra na confirmação do cadastro; o passo já nasce feito |
| Logo | Ninguém lembrava dela antes do relatório | O passo feito oferece "Enviar a logo" |
| Técnico | Salvava, voltava à lista e nada dizia que faltava o convite | O cadastro termina no convite |
| Clientes | Lista vazia sem importação; coluna "Whats" ignorada | "Importar planilha" na lista vazia; a coluna é reconhecida |
| Equipamento | Exigia marca e modelo | Basta o tipo |
| Primeira OS | O técnico não aparecia, por falta de "competência" | Em empresa nova, o técnico já nasce habilitado |
| Início | Depois da 1ª OS abria a Agenda e o cartão sumia | Continua no Início até o último passo |
| App | "Seguir sem foto" e a foto era cobrada no fim | O botão diz "Tirar as fotos depois" |
| App do dono | Sem volta para o escritório e sem cobrar | "Ir para o escritório" e "Cobrar a OS" |
| Cobrança | Mandava marcar item que não existia; catálogo vazio sem saída | "Adicionar serviço", "Novo serviço…" e "Linha livre" |
| Faturar | Confirmava e devolvia erro de conferência | Um botão: "Conferir e faturar" |
| Nota fiscal | A janela abria sozinha, com erros, sem emissão configurada | Não abre; a fatura mostra "Configurar emissão" |
| Fatura do cliente | Dizia "A emitir"; o envio estava escondido | Sai limpa; "Enviar ao cliente" é o primeiro item |
| Recebimento | Vinha com "Boleto", sem banco ligado | Vem em Pix |

A página pública continua fora do ar: a correção do cadastro está no #1431, que só liga com o OK do Edione.

## Para o Edione decidir

Nada disto foi construído. A recomendação vem junto.

| Ponto | Recomendação |
|---|---|
| A fatura que o cliente recebe não tem como pagar quando não há boleto | Mostrar a chave Pix da empresa na fatura |
| "À vista" gera vencimento para 30 dias depois | Vencimento no dia da fatura |
| "Nova receita" exige categoria já no primeiro lançamento | Vir com "Serviços" escolhida |
| Empresa em uso também esconde o técnico sem habilidade marcada | Colaborador novo nascer habilitado em qualquer empresa |
| Foto mínima vale desde a primeira OS | Começar desligada em empresa nova e ligar quando a equipe estiver no ritmo |
| Primeiros passos não fala em clientes nem em planilha | Incluir "Trazer os clientes" depois dos dados da empresa |
| O catálogo de serviços nasce vazio | Lista pronta de climatização, sem preço |

## Ficou para depois

- O Início de empresa nova mostra vários quadros zerados abaixo dos Primeiros passos.
- A importação de equipamentos por planilha ainda pede marca e modelo.
