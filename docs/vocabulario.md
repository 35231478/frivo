# Guia de linguagem do Frivo

Um guia só para todo texto que sai do sistema: menu, tela, janela, aviso, ajuda (ⓘ), e-mail, WhatsApp, PDF, app do colaborador e portal do cliente. Junta o antigo `docs/glossario-frivo.md` (Onda 7 da despoluição, 08/11/2026) e o vocabulário aprovado pelo Edione em 07/12/2026 e depois. Juntado em 22/12/2026.

Quem escreve texto de tela lê este guia antes. Termo novo entra aqui antes de entrar no código.

**Quando duas regras divergem:** vale o que o Edione aprovou por último. Dúvida de financeiro segue o Conta Azul; dúvida de operacional segue o Field. Mudança só no texto exibido: nunca em rota, enum, coluna, permissão nem dado gravado.

## Tom

- Software sério e neutro. Voz impessoal: sem "você", sem "pra/pro", sem gíria, sem "!", sem emoji, sem "Olá", "Pronto", "Ótimo", "com sucesso", "por favor".
- **Rótulo curto.** Um substantivo ou dois: "Cliente", "Vencimento", "Valor (R$)".
- **Verbo no botão.** O botão diz o que faz: "Salvar", "Emitir nota", "Gerar medição". Nunca "OK", "Sim" ou "Continuar" quando cabe o verbo.
- **Clonar** é o nome único de criar um registro com os dados de outro, em todo o sistema (não "Duplicar" nem "Criar cópia").
- **Ajuda no ícone.** Explicação, regra de preenchimento e "como funciona" vão na ⓘ (`components/ui/dica.tsx`), nunca num parágrafo na tela.
- **Aviso com o problema e a ação.** Primeiro o que está errado, depois o que fazer, em uma ou duas frases curtas: "Cliente sem e-mail. Preencha o e-mail no cadastro para enviar o orçamento."
- **Instrução no imperativo, botão no infinitivo.** "Escolha outro local.", "Confira os campos." no aviso; "Escolher", "Conferir" no botão.
- Mensagem de sucesso: frase curta com ponto: "Salvo.", "Cliente criado.", "Link copiado."
- Sem permissão para alterar: "Somente leitura: requer a permissão Módulo › ação."
- **Tela sem dado.** Quatro casos, cada um com o seu componente de `components/ui/sem-dado.tsx`: vazia pela primeira vez, sem resultado, sem permissão e erro ou sem internet. As frases e a tabela tela por tela estão em `docs/linguagem/telas-sem-dado.md`.

## Limite de texto por tela

- Título da página e, se precisar, uma linha curta de descrição (menos de 110 caracteres). O resto vai na ⓘ do título.
- Nenhum parágrafo que explica a tela, nenhuma informação repetida, nenhum subtítulo que só repete o título.
- Frase com até 25 palavras, na tela e na ⓘ.
- Texto que ensina a usar a tela ("Use esta tela para…", "Clique em…", "Aqui ficam…") não fica solto: vira ⓘ ou sai.
- **Nunca se corta** aviso de dinheiro, fiscal, legal, de segurança ou de erro: encurta mantendo o sentido, e fica visível (fora da ⓘ).

## Termos

O termo certo de cada coisa, os termos proibidos e o que não muda estão em `docs/glossario.md`. Termo novo entra lá antes de entrar no código.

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

## Guarda automática

- `tests/unit/glossario.test.ts`: termo proibido do glossário em components/, app/ e lib/ reprova, sem contagem (a conta é zero).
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
