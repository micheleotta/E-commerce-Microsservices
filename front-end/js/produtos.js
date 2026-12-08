var produtos = {};
var carrinho = null;

class Carrinho {
    constructor() {
        this.produtoQtd = {};
        this.backdrop = document.getElementById("backdrop");
        this.carrinhoSidebar = document.getElementById('carrinho');
        this.carrinhoContainer = document.getElementById('cart-container');
        this.carrinhoBtn = document.getElementById('cart-btn');
        this.total = document.getElementById('total-price');
    }

    abrir() {
        this.backdrop.style.display = 'block';
        this.carrinhoSidebar.classList.add('open');
    }

    fechar() {
        this.backdrop.style.display = 'none';
        this.carrinhoSidebar.classList.remove('open');
    }

    calcularTotal() {
        let total = 0;
        Object.entries(this.produtoQtd).forEach(([id, quantidade]) => {
            const produto = produtos[id];
            if (produto)
                total += produto.preco * quantidade;
        });
        return total;
    }

    addProduto(produtoId) {
        if (produtos[produtoId]) {
            this.produtoQtd[produtoId] = (this.produtoQtd[produtoId] || 0) + 1;
            this.atualizarCarrinho();
            mostrarFeedbackCarrinho("Produto adicionado ao carrinho!");
        } else {
            console.error(`Produto com ID ${produtoId} não encontrado.`);
        }

        console.log(`Produto com ID ${produtoId} adicionado ao carrinho.`);
    }

    removeProduto(produtoId) {
        this.produtoQtd[produtoId] = (this.produtoQtd[produtoId] || 0) - 1;
        if (this.produtoQtd[produtoId] <= 0)
            delete this.produtoQtd[produtoId];
        this.atualizarCarrinho();
        mostrarFeedbackCarrinho("Produto removido do carrinho!");
        console.log(`Produto com ID ${produtoId} removido do carrinho.`);
    }

    limpar() {
        this.produtoQtd = {};
        this.atualizarCarrinho();
    }

    atualizarCarrinho() {
        var qtd = 0;

        this.carrinhoContainer.innerHTML = '';
        Object.entries(carrinho.produtoQtd).map(([id, quantidade]) => {
            const produto = produtos[id];
            if (produto) {
                this.carrinhoContainer.innerHTML += `
                    <div class="produto-card">
                        <div class="produto-info">
                            <h3>${produto.nome}</h3>
                            <p>R$${produto.preco.toFixed(2)}</p>
                        </div>
                        <div class="produto-footer">
                            <button onclick="removeProduto(${produto.idProduto})" class="btn-icon btn-remove">
                                <span class="material-symbols-outlined">remove</span>
                            </button>
                            <span>${quantidade}</span>
                            <button onclick="addProduto(${produto.idProduto})" class="btn-icon btn-add">
                                <span class="material-symbols-outlined">add</span>
                            </button>
                        </div>
                    </div>
                `;

                qtd += quantidade;
            }
        });

        this.total.innerHTML = `R$${this.calcularTotal().toFixed(2)}`;
        this.carrinhoBtn.setAttribute('data-count', qtd);
    }
}

function removeProduto(produtoId) {
    carrinho.removeProduto(produtoId);
}

function addProduto(produtoId) {
    carrinho.addProduto(produtoId);
}

function setupSSE(pedido_id) {
    var btn = document.getElementById("pedido-btn");
    document.getElementById("sem-pedidos").style.display = "none";

    var url = `http://localhost:8000/graphql`;
    var headers = new Headers({
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream'
    });

    fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({
            query: `
                subscription {
                    pedidoStatus(pedidoId: ${pedido_id}) {
                        status
                        message
                        link
                    }
                }
            `
        })
    })
    .then(async response => {
        if (!response.ok)
            throw new Error(`Erro na requisição SSE: ${response.statusText}`);

        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");

        while (true) {
            await reader.read().then(({ done, value }) => {
                if (done) {
                    console.log("Conexão SSE encerrada.");
                    return;
                }

                const chunk = decoder.decode(value, { stream: true });
                const linhas = chunk.split("\n\n");

                linhas.filter(ev => ev.startsWith("event: next\r\ndata: ")).forEach(evento => {
                    const res = JSON.parse(evento.replace(/^event:\s*next\r?\ndata:\s*/, ""));
                    const data = res?.data?.pedidoStatus;
                    console.log(data);

                    if (!data.status)
                        return;

                    var container = document.getElementById("pedido-container");

                    if (data.link)
                        container.insertAdjacentHTML('afterbegin', `
                            <a href="${data.link}" target="_blank" class="pedido-content">
                                <span class="material-symbols-outlined">notification_important</span>
                                <p>${data.message}</p>
                            </a>
                        `);
                    else
                        container.insertAdjacentHTML('afterbegin', `
                            <div class="pedido-content">
                                <span class="material-symbols-outlined">notification_important</span>
                                <p>${data.message}</p>
                            </div>
                        `);

                    var qtd = parseInt(btn.getAttribute("data-count")) || 0;
                    btn.setAttribute("data-count", qtd += 1);
                });
            });
        }
    }).catch((err) => {
        console.error("Erro no SSE:", err);
    });
}

function fazerPedido() {
    if (Object.keys(carrinho.produtoQtd).length === 0) {
        alert('O carrinho está vazio. Adicione produtos antes de fazer o pedido.');
        return;
    }

    var url = `http://localhost:8000/graphql`;
    var headers = new Headers({'Content-Type': 'application/json'});

    var data = {
        produtos: Object.entries(carrinho.produtoQtd).map(([id, quantidade]) => {
            return {
                idProduto: produtos[id].idProduto,
                nome: produtos[id].nome,
                quantidade: quantidade,
                preco: produtos[id].preco
            };
        })
    };

    fetch(url, { method: 'POST', headers: headers, body: JSON.stringify({
        query: `
            mutation CriarPedido($produtos: [PedidoInput!]!) {
                criarPedido(produtos: $produtos) {
                    pedidoId
                    status
                    message
                }
            }
        `,
        variables: { produtos: data.produtos }
    })})
        .then(response => response.json())
        .then(res => {
            console.log(res);
            const pedido = res?.data?.criarPedido;
            carrinho.limpar();
            setupSSE(pedido.pedidoId);
        })
        .catch(error => {
            console.error('Erro ao fazer pedido:', error);
        });
}

function displayProdutos(produtos) {
    if (!Array.isArray(produtos)) {
        console.error('O parâmetro "produtos" deve ser um array.');
        return;
    }
    
    var produtosContainer = document.getElementById('product-list');
    produtosContainer.innerHTML = '<h2 class="col-12">Produtos</h2>';
    
    produtos.forEach(function(produto) {
        produtosContainer.innerHTML += `
            <div class="produto col-md-4">
                <div class="produto-card">
                    <div class="produto-info">
                        <h3>${produto.nome}</h3>
                        <p>R$${produto.preco.toFixed(2)}</p>
                    </div>
                    <div class="produto-footer">
                        <button onclick="removeProduto(${produto.idProduto})" class="btn-icon btn-remove">
                            <span class="material-symbols-outlined">remove</span>
                        </button>
                        <button onclick="addProduto(${produto.idProduto})" class="btn-icon btn-add">
                            <span class="material-symbols-outlined">add</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
    });
}

function getProdutos() {
    var url = `http://localhost:8000/graphql`;
    var headers = new Headers({'Content-Type': 'application/json'});

    fetch(url, { method: 'POST', headers: headers, body: JSON.stringify({
        query: `
            query ListarProdutos {
                produtos {
                    idProduto
                    nome
                    preco
                }
            }
        `
    })})
        .then(response => response.json())
        .then(res => {
            console.log(res);
            var list = res?.data?.produtos || [];
            displayProdutos(list);

            list.forEach(function(produto) {
                produtos[produto.idProduto] = produto;
            });
        })
        .catch(error => {
            console.error('Erro ao buscar produtos:', error);
        });
}

document.addEventListener('DOMContentLoaded', function() {
    carrinho = new Carrinho();
    getProdutos();
});

let feedbackTimeout;

function mostrarFeedbackCarrinho(mensagem) {
    const feedback = document.getElementById("cart-feedback");
    const botaoCarrinho = document.getElementById("cart-btn");

    if (!feedback || !botaoCarrinho) return;

    feedback.textContent = mensagem;
    feedback.classList.add("show");

    clearTimeout(feedbackTimeout);
    feedbackTimeout = setTimeout(() => {
        feedback.classList.remove("show");
    }, 2000);

    // Reinicia a animação do carrinho
    botaoCarrinho.classList.remove("cart-bounce");
    void botaoCarrinho.offsetWidth;
    botaoCarrinho.classList.add("cart-bounce");
}