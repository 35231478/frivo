# Importação com arquivo ruim e e-mail (22/12/2026)

Duas regras para toda importação por planilha: o erro diz a linha e o que corrigir, e a planilha entra inteira ou não
entra. Base local de teste, com dados fictícios; nada rodou no banco de produção. Prints em
`prints/importacao-arquivo-ruim/` (1440 e 390; o e-mail tem só o depois, porque os botões não existiam).

## E-mail

### M-1. Modelo de e-mail editado não voltava ao padrão
- **Reproduzir:** Configurações › Modelos de e-mail → editar o assunto e salvar → não havia como recuperar o texto original.
- **Correção:** "Voltar ao padrão" no editor. Preenche o assunto e o corpo originais e só vale depois de Salvar.
- **Teste:** `email-padrao-e-chave`. **Prints:** `depois-email-modelo-*`.

### M-2. Chave do Resend não podia ser removida
- **Reproduzir:** Configurações › E-mail → apagar o campo da chave e salvar → a chave antiga continuava em uso.
- **Correção:** "Remover chave", com confirmação. Sem chave, nenhum e-mail automático sai até uma nova ser salva.
- **Teste:** `email-padrao-e-chave`. **Prints:** `depois-email-chave-*`.

## Importação

### I-1. A planilha entrava pela metade
- **Reproduzir:** planilha com uma linha errada → Confirmar importação → as outras entravam. A planilha grande entrava
  em partes, e uma falha no meio deixava parte gravada.
- **Correção:** com uma linha em erro, a confirmação fica fechada e o servidor recusa. A gravação é uma transação só: a
  falha em qualquer linha desfaz tudo e informa qual foi. Vale também para o custo de pessoal e para a contagem de
  estoque por planilha.
- **Para corrigir:** "Planilha com os erros" traz todas as linhas, com o motivo ao lado das erradas.
- **Teste:** `importacao-arquivo-ruim-pg` (inclusive falha provocada no meio e erro só na linha 5.001).

### I-2. O que cada arquivo ruim passou a responder

| Arquivo | Antes | Agora |
|---|---|---|
| Colunas trocadas | Só a coluna do documento acusava | As duas acusam, e a tela oferece corrigir a ligação das colunas |
| Data americana (12/25/2026) | "não é uma data" | "está em mês/dia/ano. Escreva 25/12/2026." |
| 03/04/2027 na mesma coluna | Entrava como 3 de abril, calada | "pode estar com dia e mês trocados" |
| Valor 1250.50 | Entrava certo | Igual |
| 1.250 ao lado de 980.50 | Entrava como 1.250,00, calado | "pode ser lido de dois jeitos. Escreva com os centavos" |
| CNPJ repetido, com e sem pontuação | "Repete a linha 2", sem dizer o que fazer | "Repete a linha 2 (mesmo CNPJ/CPF). Apague uma das duas ou corrija a chave." |
| CNPJ sem o zero da frente (Excel) | Recusado | Recuperado quando o dígito verificador confere |
| CNPJ em notação científica (1,14448E+13) | "não é um CNPJ" | Diz que o Excel cortou o número e como formatar a coluna |
| Linhas vazias | Ignoradas | Ignoradas; o número da linha é o da planilha aberta no Excel |
| Título, filtro ou capa antes do cabeçalho | "Faltam colunas" | Acha o cabeçalho (até a linha 20) e a aba certa |
| Total no rodapé | Erro | Fica de fora, sem impedir a importação |

### I-3. Planilha de 5 mil linhas
Tempo na máquina de teste, com o PostgreSQL local, da subida do arquivo ao resultado:

| Planilha | Tempo |
|---|---|
| 5.000 clientes | 20 s |
| 5.000 receitas em aberto | 21 s |
| 5.000 despesas pagas | 59 s |
| 5.000 receitas já recebidas | 83 s |

O limite da gravação é de 270 s. Passou disso, nada entra e o aviso pede para dividir a planilha.

### I-4. Conta Azul, Field e Omie
- **Conta Azul:** relatório de contas a receber com título, período, total e acentos no formato do Windows.
- **Field:** clientes com a capa na primeira aba.
- **Omie:** título acima do cabeçalho, asterisco no obrigatório, data com hora e "Valor da Conta".
- As planilhas de teste imitam o formato de cada sistema. Nenhum arquivo exportado de verdade foi usado.

## Limites conhecidos
- Os títulos do Omie são aproximados: a ajuda oficial não abriu nesta sessão. Coluna não reconhecida se liga à mão na tela.
- Se todas as datas forem americanas e nenhuma tiver dia maior que 12, não há como perceber a troca.
- Se a gravação falhar no meio, a numeração CR- ou CP- fica com um salto.
- Outra importação da mesma empresa espera a primeira terminar.
- As fotos dos equipamentos seguem em lotes: não passam pela planilha.
