# Guia de linguagem do Frivo

Um guia só para todo texto que sai do sistema: menu, tela, janela, aviso, ajuda (ⓘ), e-mail, WhatsApp, PDF, app do colaborador e portal do cliente. Junta o antigo `docs/glossario-frivo.md` (Onda 7 da despoluição, 08/11/2026) e o vocabulário aprovado pelo Edione em 07/12/2026 e depois. Juntado em 22/12/2026.

Quem escreve texto de tela lê este guia antes. Termo novo entra aqui antes de entrar no código.

**Quando duas regras divergem:** vale o que o Edione aprovou por último. Dúvida de financeiro segue o Conta Azul; dúvida de operacional segue o Field. Mudança só no texto exibido: nunca em rota, enum, coluna, permissão nem dado gravado.

## Tom

- Software sério e neutro. Voz impessoal: sem "você", sem "pra/pro", sem gíria, sem "!", sem emoji, sem "Olá", "Pronto", "Ótimo", "com sucesso", "por favor".
- **Rótulo curto.** Um substantivo ou dois: "Cliente", "Vencimento", "Valor (R$)".
- **Verbo no botão.** O botão diz o que faz: "Salvar", "Emitir nota", "Gerar medição". Nunca "OK", "Sim" ou "Continuar" quando cabe o verbo.
- **Ajuda no ícone.** Explicação, regra de preenchimento e "como funciona" vão na ⓘ (`components/ui/dica.tsx`), nunca num parágrafo na tela.
- **Aviso com o problema e a ação.** Primeiro o que está errado, depois o que fazer, em uma ou duas frases curtas: "Cliente sem e-mail. Preencha o e-mail no cadastro para enviar o orçamento."
- Mensagem de sucesso: frase curta com ponto: "Salvo.", "Cliente criado.", "Link copiado."
- Sem permissão: "Somente leitura: requer a permissão Módulo › ação."

## Limite de texto por tela

- Título da página e, se precisar, uma linha curta de descrição (menos de 110 caracteres). O resto vai na ⓘ do título.
- Nenhum parágrafo que explica a tela, nenhuma informação repetida, nenhum subtítulo que só repete o título.
- Frase com até 25 palavras, na tela e na ⓘ.
- Texto que ensina a usar a tela ("Use esta tela para…", "Clique em…", "Aqui ficam…") não fica solto: vira ⓘ ou sai.
- **Nunca se corta** aviso de dinheiro, fiscal, legal, de segurança ou de erro: encurta mantendo o sentido, e fica visível (fora da ⓘ).

## Nomes

| Use | No lugar de | Observação |
|---|---|---|
| Local | Endereço, Unidade, Local de atendimento | O lugar do cliente onde o serviço acontece. "Endereço" continua só como o campo de rua dentro do Local. |
| Obra | Projeto | O trabalho com etapas, custo e entrega. |
| Agenda | Calendário | A tela das atividades por dia, semana e mês. |
| Painel | Dashboard | A tela inicial com os números. |
| Fluido refrigerante | Gás, Gás refrigerante | Em campo, lista, relatório, PDF e mensagem. |
| OS a conferir | Materiais a conferir | A fila das OS concluídas esperando a conferência do material e dos valores. |
| OS a faturar | Faturamento pendente, OS para faturar | A fila das OS concluídas com algo a cobrar, ainda sem fatura nem medição. Com a conferência ligada, entram depois de conferidas. |
| App do colaborador | App do técnico, App de campo | O app de quem trabalha em campo. No código: `lib/colaborador/app.ts`. Aprovado em 09/12/2026. |
| Colaborador | Técnico (como cadastro) | A pessoa cadastrada. "Técnico" fica só como função da pessoa (e em "responsável técnico", "visita técnica", "laudo técnico"). Aprovado em 09/12/2026; substitui a regra da Onda 7, que usava "Técnico" para o papel em campo. |
| Etiqueta | QR Code (quando é o adesivo) | O adesivo físico com o QR, colado no equipamento. "QR Code" continua como o código. Aprovado em 09/12/2026. |
| Atendente | Dono (da conversa) | Quem está com a conversa do WhatsApp no Atendimento: "Sem atendente", "em atendimento por". Varredura 16/12/2026. |
| OS | Ordem de serviço | OS em rótulos, colunas e etiquetas; "Ordem de serviço" em título de página e na primeira menção em texto corrido. |

## Ações

| Use | Quando | Não use |
|---|---|---|
| Novo / Nova + entidade | Criar um registro: "Novo cliente", "Nova OS", "Novo local" | Adicionar, Criar, Cadastrar, Incluir |
| Adicionar + o que | Incluir um item dentro de um formulário: "Adicionar item", "Adicionar foto", "Adicionar etapa" | Novo |
| Salvar | Confirmar formulário ou diálogo de edição. "Confirmar" só em diálogo de confirmação; "Aplicar" só em reajuste | Gravar |
| Editar | Mudar um registro. Senha: "Trocar senha"; situação: "Mudar situação". No financeiro, os nomes do Conta Azul ("Alterar vencimento") | Alterar, Modificar |
| Pesquisar | Procurar em lista ou campo. Fonte externa (Receita, CEP, Serasa): "Consultar" | Buscar, Procurar |
| Concluir | Terminar OS ou atividade. "Fechar" só fecha janela; "Fechar mês" encerra competência | Finalizar, Encerrar |
| Encerrar conta | Pedido do administrador para sair do Frivo, com prazo para reativar. "Em encerramento" é a situação; "Reativar conta" desfaz. Só para a conta da empresa | Cancelar conta, Excluir conta, Desativar conta |
| Backup da conta | O arquivo com todos os dados da empresa (Configurações › Exportar dados). "Exportar dados" é a exportação por parte | Exportação completa |
| Excluir | Apagar de vez | Remover, Apagar, Deletar |
| Inativar | Tirar das listas e dos seletores, com o histórico guardado (cliente, produto, perfil…) | Desativar, Arquivar, Excluir |
| Remover | Desvincular uma coisa da outra (um equipamento da OS, um orçamento da OS, um colaborador da equipe). Aprovado em 07/12/2026; substitui a regra da Onda 7, que usava "Excluir" também para vínculo | Apagar o cadastro |
| Cancelar | OS, orçamento, medição e cobrança que não vão seguir | Inativar, Anular |
| Conferir | Revisar o material e os valores da OS concluída antes de faturar (a etapa "A conferir"; a OS fica "Conferida") | Aceite do cliente, aprovação do orçamento, relatório ao cliente |
| Revisar e enviar | Ler o relatório da visita (e corrigir o texto do colaborador) antes de mandar ao cliente | A conferência da OS para cobrar |
| Desativar o link | Tirar do ar um link enviado (admissão, documentação da equipe, modo TV); o selo fica "Link desativado". Varredura 16/12/2026. "Desativar" também desliga um recurso da própria pessoa (verificação em duas etapas, notificações do aparelho) | Inativar um cadastro |
| Arquivar | Só atividade da OS (some da lista e volta com "Com as arquivadas") | Cadastro |

## Conceitos que ficam distintos

| Par | Quando usar cada um |
|---|---|
| Faturar / Fatura × Medição | Fatura = cobrança de OS ou orçamento avulso. Medição = cobrança periódica de contrato ("Gerar medição") |
| Cobrança × Boleto | Cobrança = a linha do Contas a receber. Boleto = o título bancário emitido para ela |
| Inativar × Cancelar | Inativar = cadastro. Cancelar = documento ou OS |
| Produto / Material / Peça | Produto = cadastro. Material = produto incluso no serviço (separado para a OS). Peça = produto cobrado à parte na OS |
| Anexo × Documento | Anexo = arquivo que a pessoa sobe (foto, PDF, contrato assinado). Documento = o que o sistema emite (relatório, orçamento, medição, NF) ou documento legal datado (CNH, ASO, CRLV) |

## Situações e mensagens

| Conceito | Termo |
|---|---|
| Cobrança ou conta sem pagamento | Em aberto (não "A receber" nem "Pendente" como situação). "Previsto" fica só para a previsão de orçamento aprovado ainda sem fatura |
| Mensagem a cliente ou fornecedor (e-mail, WhatsApp) | "Prezado(a) Nome," / "Prezados,", sem emoji, assinatura com o nome da empresa |
| Painel e app do colaborador | Sem saudação na tela (anotação do Edione, 07/12/2026) |

## Grafia

- Títulos, abas, rótulos e botões em caixa de frase: "Contas a receber", "Novo cliente", "Ordens de serviço". Siglas (OS, NF, QR, CNPJ) e nomes próprios (Banco Inter, Minas Gerais) mantêm a caixa.
- Sem emoji; ícone é `lucide-react`.
- "Em branco, …" no lugar de "X = Y".

## Termos proibidos na tela

O teste `tests/unit/despoluicao-ratchet.test.ts` lê esta tabela (categoria `termo`) e reprova o termo em texto novo. O termo vale como escrito (maiúscula conta). A terceira coluna lista os trechos em que o termo é permitido, separados por ponto e vírgula.

| Proibido | Use | Permitido só em |
|---|---|---|
| Dashboard | Painel | |
| Calendário | Agenda | |
| Projeto | Obra | "Projeto executivo"; "Projeto e ART"; "Projeto do ambiente" |
| Projetos | Obras | |
| Gás | Fluido refrigerante | |
| gás | fluido refrigerante | "Energia elétrica e gás" |
| App do técnico | App do colaborador | |
| app do técnico | app do colaborador | |
| App de campo | App do colaborador | |
| app de campo | app do colaborador | |
| Materiais a conferir | OS a conferir | |
| Faturamento pendente | OS a faturar | |
| OS para faturar | OS a faturar | |
| Local de atendimento | Local | |
| Unidade de atendimento | Local | |
| Dono da conversa | Atendente | |
| Deletar | Excluir | |
| Apagar | Excluir | |
| Gravar | Salvar | |
| Buscar | Pesquisar | |
| Procurar | Pesquisar | |
| Finalizar | Concluir | |
| Desativar | Inativar | "Desativar o link"; "Desativar a verificação em duas etapas"; "Desativar neste aparelho" |

## O que não muda

- **Unidade de medida:** "Unidade do estoque", "Unidade tributável", "Unidade da capacidade", "un" nas quantidades.
- **Unidade externa e unidade interna:** as partes do equipamento (condensadora e evaporadora).
- **Endereço como campo:** rua, número, bairro, cidade e CEP de um Local, de um cliente ou da empresa; o endereço IP no aceite.
- **Nomes no banco e no código:** tabelas, colunas, rotas e endereços das páginas ficam como estão. A troca é só no texto que a pessoa lê. Nenhum dado muda.
- **Nome que a empresa deu:** um Local chamado "Unidade Sousas" continua com esse nome.
- **Histórico já gravado:** os registros da OS de antes de 09/12/2026 continuam dizendo "(app do técnico)". O resumo do histórico lê os dois.

## Guarda automática

- `tests/unit/despoluicao-ratchet.test.ts` com `tests/unit/despoluicao-baseline.json`: emoji, cor crua, tom informal, "!", Title Case e texto longo (fechadas desde a Onda 7), e desde 22/12/2026 termo proibido, tom de assistente, frase longa e orientação solta na tela, contados em components/, app/ e lib/ e só podendo diminuir. Quem limpa um arquivo roda `npm run despoluicao:baseline` para encolher a contagem.
- Testes de cada grupo de telas: `vocabulario-*.test.ts`, `despoluicao-*.test.ts`, `varredura-*-termos.test.ts`.

## Onde a troca já foi feita

| Grupo de telas | Situação |
|---|---|
| Ordens de serviço (lista, nova OS, detalhe, cadastro rápido de Local) | Feito |
| Clientes e Locais | No PR do grupo |
| Equipamentos | No PR do grupo |
| Contratos, PMOC e orçamentos | No PR do grupo |
| Painel e agenda | No PR do grupo |
| Obras (lista, detalhe, cadastro, entrega, situação, trilha e mensagens do servidor) | Feito (`tests/unit/vocabulario-obras.test.ts`) |
| Estoque, veículos e ocorrências | No PR do grupo |
| Colaboradores e equipes | No PR do grupo |
| Menu, navegação do celular, trilha, módulos, permissões, tela inicial e numeração | Feito pela sessão Configurações (`tests/unit/vocabulario-unico.test.ts`) |
| Componentes comuns (`components/ui`: texto padrão de inativar e do seletor com cadastro rápido) | Pedido à sessão Configurações |
| App do colaborador e Etiqueta no escritório (foto da OS, função do colaborador, admissão, tipos de OS e de equipamento, QR) e no histórico da OS | Feito (`tests/unit/vocabulario-app-etiqueta.test.ts`) |
| App do colaborador e Etiqueta nas telas do próprio app (`app/tecnico`, `components/tecnico`, `lib/tecnico`, tela sem sinal) | Pedido à sessão do app |
| App do colaborador em Configurações, login, perfis padrão e site (`components/config`, `lib/navegacao/configuracoes.ts`, `lib/inicio/tela-inicial.ts`, `lib/empresa/padroes.ts`, `components/auth`, `components/marketing`) | Pedido à sessão Configurações+Velocidade |
