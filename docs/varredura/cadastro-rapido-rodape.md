# Cadastro rápido: "Abrir cadastro completo" colado na borda

**Defeito:** na janela de cadastro rápido (Novo tipo, Novo local, Novo cliente e as outras), o link "Abrir cadastro completo" ficava
depois dos botões, encostado na borda de baixo.

**Causa:** o rodapé padrão das janelas supõe que os botões são o último item do conteúdo, e tira o respiro de baixo.

**Correção:** o link, a ação secundária e o conteúdo extra da edição vêm antes; os botões são o último item. Em formulário comprido, o
rodapé também fica preso embaixo, como nas outras janelas.

Teste: `padronizacao-leva1-ui`. Sem SQL.
