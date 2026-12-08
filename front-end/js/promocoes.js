var categorias = [];
let subscriptionPromocoesAtiva = false;

function setCategorias(categorias) {
    var container = document.getElementById('categoria');
    container.innerHTML = '';

    categorias.forEach(categoria => {
        container.innerHTML += `<option value="${categoria.nome}">${categoria.nome}</option>`
    });
}

function getCategorias() {
    var url = `http://localhost:8000/graphql`;
    var headers = new Headers({'Content-Type': 'application/json'});

    fetch(url, { method: 'POST', headers: headers, body: JSON.stringify({
        query: `
            query ListarCategorias {
                categorias {
                    nome
                }
            }
        `
    })})
        .then(response => response.json())
        .then(res => {
            console.log(res);
            categorias = res?.data?.categorias || [];
            setCategorias(categorias);
        })
        .catch(error => {
            console.error('Erro ao buscar categorias:', error);
        });
}

function informarInteresse() {
    var categoria = document.getElementById("categoria").value;
    var email = document.getElementById("email").value;

    var url = `http://localhost:8000/graphql`;
    var headers = new Headers({'Content-Type': 'application/json'});

    fetch(url, { method: 'POST', headers: headers, body: JSON.stringify({
        query: `
            mutation RegistrarInteresse($categoria: String!, $email: String!) {
                registrarInteresse(categoria: $categoria, email: $email)
            }
        `,
        variables: { categoria: categoria, email: email }
    })})
        .then(response => response.json())
        .then(res => {
            console.log(res);
            if(!subscriptionPromocoesAtiva){
                setupPromocoesSSE(email);
                subscriptionPromocoesAtiva = true;
            }
            
            mostrarToast(res?.data.registrarInteresse);
        })
        .catch(error => {
            console.error('Erro ao informar interesse:', error);
        });
}

function removerInteresse() {
    var categoria = document.getElementById("categoria").value;
    var email = document.getElementById("email").value;

    var url = `http://localhost:8000/graphql`;
    var headers = new Headers({'Content-Type': 'application/json'});

    fetch(url, { method: 'POST', headers: headers, body: JSON.stringify({
        query: `
            mutation CancelarInteresse($categoria: String!, $email: String!) {
                cancelarInteresse(categoria: $categoria, email: $email)
            }
        `,
        variables: { categoria: categoria, email: email }
    })})
        .then(response => response.json())
        .then(res => {
            console.log(res);
            mostrarToast(res?.data.cancelarInteresse);
        })
        .catch(error => {
            console.error('Erro ao remover interesse:', error);
        });
}

function abrirPromo() {
    var dialog = document.getElementById("promo-dialog");
    var email = localStorage.getItem("email");
    
    if (email)
        document.getElementById("email").value = email;

    dialog.showModal();
}

document.addEventListener('DOMContentLoaded', function() {
    getCategorias();
});