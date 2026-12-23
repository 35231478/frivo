# Modelos de e-mail e de WhatsApp em texto comum (23/12/2026)

Configurações › Modelos de e-mail deixou de mostrar código. A tela segue a do Conta Azul: a lista, o editor em texto, a
gaveta das variáveis e a pré-visualização.

## E-mail

- **Lista**: modelo, tipo, última edição (quem nunca foi editado diz "Sem edição"), situação e Editar.
- **Editor**: Remetente, Assunto e Corpo do e-mail com contador (1000 caracteres). O que já passa disso não é cortado.
- **Remetente**: o e-mail da empresa (padrão) ou um e-mail fixo do modelo. O fixo só vale no domínio do remetente da
  empresa, porque o provedor recusa os outros. Se o domínio da empresa mudar depois, o envio volta para o da empresa.
- **Variáveis**: a gaveta mostra só as do modelo aberto, com um exemplo e a origem. Clicar insere no cursor.
- **Voltar ao padrão**: põe o texto de fábrica no editor. Só vale ao salvar.
- **Enviar um teste para mim**: vai só para o e-mail de quem está logado, com o que está na tela. Não salva e não entra
  no histórico de envios.

### Texto por fora, HTML por dentro

O banco continua guardando HTML e o envio não mudou. `lib/email-texto.ts` converte na abertura e no salvamento:

- o parágrafo que ninguém mexeu volta idêntico, com negrito e estilo;
- o parágrafo editado herda o estilo do original;
- o que a pessoa escreve entra como texto: `<b>` digitado aparece escrito, não vira marcação.

### Quem personalizou em HTML

| O modelo tem | O que acontece |
|---|---|
| parágrafos, quebras de linha e negrito | abre em texto e nada se perde |
| link, imagem, tabela, lista ou código | fica como está, continua saindo assim, e a tela avisa o que o texto não mostra |

No segundo caso, "Passar para texto comum" pede confirmação e diz o que sai. O corpo antigo fica em
`email_templates.corpo_anterior` e volta em "Recuperar o texto anterior".

## WhatsApp

- Modelo aprovado pela Meta só pode ser visto. O servidor recusa mudança no texto, no nome, no idioma e na categoria.
- Continuam: Novo (cadastrar a cópia aprovada), Ativo e Excluir.
- As mensagens que a empresa escreve (envio do relatório e retornos) usam a mesma gaveta de variáveis e o contador. A
  resposta fora do expediente, sem variáveis, ganhou só o contador.

## SQL

`prisma/sql/2027-07-04_modelos_email_texto.sql`: duas colunas novas em `email_templates`, opcionais. Aplicar antes do merge.
