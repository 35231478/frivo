# Razão social copiada do nome fantasia

**Defeito:** no cadastro de empresa sem razão social, o sistema grava o nome fantasia nas duas colunas. Na edição, essa cópia aparecia
como razão social. Trocar o nome fantasia deixava a cópia com o nome antigo, e é ela que sai na nota.

**Correção:** sem CNPJ e com os dois nomes iguais, a razão social aparece vazia, com o aviso de que a nota sai com o nome fantasia. Ao
salvar, os dois mudam juntos. Com CNPJ, a igualdade pode ser a razão social de verdade, e nada muda.

Cadastros que já ficaram com nomes diferentes não são alterados: não há como saber qual foi copiado.

Teste: `cadastro-uma-pagina-ui`. Sem SQL.
