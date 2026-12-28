#!/usr/bin/env python3
"""Gera as 4 paginas por assunto da Casa Pellegrini (27/12/2026).
Uso: python3 gen.py <pasta-do-site>
Fatos e precos vem do cardapio/FAQ ja publicados (PDF 20261209c). Ao sincronizar o cardapio, rodar de novo."""
import json, sys, html, pathlib

SITE = pathlib.Path(sys.argv[1])
BASE = "https://casapellegrini.com.br"
MAPS = "https://maps.google.com/maps?daddr=Casa+Pellegrini+-+Rua+Treze+de+Maio,+184+-+Centro,+Petr%C3%B3polis"
WPP = "https://wa.me/552422316110?text=Ol%C3%A1!%20Quero%20reservar%20uma%20mesa%20na%20Casa%20Pellegrini."
HOJE = "2026-12-27"
DIAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]
PIN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>'

VIZINHAS = {
    "almoco-executivo": ("Almoço executivo", "Todos os dias, 11h às 17h", "#FF9E21", "#1B1F3C"),
    "feijoada": ("Feijoada", "Sexta, sábado e domingo", "#BD1823", "#fff"),
    "happy-hour": ("Happy hour", "Todos os dias, até as 20h", "#EBA51D", "#1B1F3C"),
    "futebol": ("Futebol", "8 TVs, duas de 86 polegadas", "#1e7436", "#fff"),
}

def e(s): return html.escape(s, quote=True)

def linha(nome, preco): return f'<li>{e(nome)}<i></i><span>{e(preco)}</span></li>'

PAGINAS = {
 "almoco-executivo": dict(
    tema="t-almoco", h1="Almoço executivo",
    title="Almoço executivo em Petrópolis | Casa Pellegrini",
    desc="Almoço executivo no Centro Histórico de Petrópolis, todos os dias das 11h às 17h. Pratos a partir de R$ 34,90, com arroz, feijão e farofinha da casa.",
    resposta="No Centro Histórico de Petrópolis, todos os dias das 11h às 17h. Prato feito na hora, com arroz e feijão caseiros e farofinha da casa, a partir de R$ 34,90.",
    dias=[1]*7, quando="Todos os dias, das 11h às 17h",
    foto=("frango-parmegiana.webp", "Frango à Parmegiana do almoço executivo da Casa Pellegrini, com queijo derretido"),
    og="og-cardapio.jpg",
    comanda=('<div class="cab"><b>Almoço</b><span>11h às 17h</span></div><ul>'
      + linha("Frango Grelhado Acebolado", "34,90") + linha("Frango à Milanesa", "38,90")
      + linha("Frango à Parmegiana", "49,90") + linha("Alcatra Grelhada Acebolada", "49,90")
      + linha("Alcatra à Milanesa", "51,90") + linha("Alcatra à Parmegiana", "63,90")
      + linha("Disco Vegano", "37,90") + linha("Frango Infantil Grelhado", "26,90")
      + '</ul><h3>Para completar</h3><ul>' + linha("Mini salada", "9,90") + linha("Frango em tiras (180 g)", "17,90")
      + '</ul><p class="pe">Preços em reais. Todos os pratos vêm com fritas, arroz e feijão caseiros e farofinha da casa.</p>'),
    h2="Comida de casa, no meio do passeio",
    texto=["Prato montado na hora: arroz e feijão caseiros bem temperados, farofinha da casa e fritas. O campeão do almoço é o Frango à Parmegiana, com mussarela e parmesão derretidos e molho de tomate feito na casa.",
           "A casa fica a poucos minutos a pé do Museu Imperial, do Palácio de Cristal e da Catedral. Dá para almoçar entre um passeio e outro ou no intervalo do trabalho, porque o almoço vai até as 17h.",
           'De sexta a domingo também tem <a href="/feijoada">feijoada completa</a>. Os outros pratos, sanduíches e porções estão no <a href="/cardapio">cardápio</a>.'],
    faq=[("Que horas é o almoço executivo da Casa Pellegrini?", "Todos os dias, das 11h às 17h, na Rua Treze de Maio, 184, no Centro Histórico de Petrópolis."),
         ("Quanto custa o almoço executivo?", "Os pratos vão de R$ 34,90 (Frango Grelhado Acebolado) a R$ 63,90 (Alcatra à Parmegiana). O Frango à Parmegiana, campeão do almoço, sai por R$ 49,90. Todos acompanham arroz e feijão caseiros e farofinha da casa."),
         ("A Casa Pellegrini aceita vale-refeição no almoço?", "Sim. Aceitamos vale-refeição, vale-alimentação, cartões de crédito e débito, Pix e dinheiro."),
         ("Tem opção vegana no almoço?", "Tem: o Disco Vegano com fritas, por R$ 37,90.")],
 ),
 "feijoada": dict(
    tema="t-feijoada", h1="Feijoada",
    title="Feijoada em Petrópolis: sexta, sábado e domingo | Casa Pellegrini",
    desc="Feijoada completa no Centro Histórico de Petrópolis às sextas, sábados e domingos: carne seca, lombo, paio, linguiça, torresmo, couve e laranja. R$ 56,90.",
    resposta="Completa, no Centro Histórico de Petrópolis, às sextas, sábados e domingos. Carne seca, lombo, paio, linguiça e torresmo, com couve e laranja. R$ 56,90, serve uma pessoa.",
    dias=[0,0,0,0,1,1,1], quando="Sextas, sábados e domingos",
    foto=None, og="casa-pellegrini-bar.jpg",
    comanda=('<div class="cab"><b>Feijoada</b><span>sex · sáb · dom</span></div><ul>'
      + linha("Feijoada completa (1 pessoa)", "56,90") + '</ul><h3>O que vem</h3><ul>'
      + "".join(f'<li class="sem">{x}</li>' for x in ["Carne seca", "Lombo", "Paio", "Linguiça", "Torresmo", "Couve", "Laranja"])
      + '</ul><p class="pe">Preço em reais.</p>'),
    h2="Só no fim de semana",
    texto=["A feijoada sai às sextas, sábados e domingos. Vem completa: carne seca, lombo, paio, linguiça e torresmo, com couve e laranja para acompanhar. O prato serve uma pessoa.",
           "Depois dela, a mesa continua: cerveja de 600 ml e chopp gelados, e os jogos passando nas TVs.",
           'Nos outros dias, o <a href="/almoco-executivo">almoço executivo</a> sai das 11h às 17h.'],
    faq=[("Que dias tem feijoada na Casa Pellegrini?", "Às sextas, sábados e domingos, na Rua Treze de Maio, 184, no Centro Histórico de Petrópolis."),
         ("Quanto custa a feijoada e o que vem nela?", "R$ 56,90 e serve uma pessoa. Vem completa, com carne seca, lombo, paio, linguiça, torresmo, couve e laranja."),
         ("Precisa reservar para comer a feijoada?", "Não é obrigatório. Para grupos e fins de semana, recomendamos reservar com antecedência pelo WhatsApp (24) 2231-6110.")],
 ),
 "happy-hour": dict(
    tema="t-happy", h1="Happy hour",
    title="Happy hour em Petrópolis, todos os dias | Casa Pellegrini",
    desc="Happy hour todos os dias até as 20h no Centro Histórico de Petrópolis: cerveja 600 ml e chopp gelados, drinks e petiscos. Casa aberta até meia-noite.",
    resposta="Todos os dias, até as 20h, no Centro Histórico de Petrópolis. Cerveja de 600 ml e chopp gelados, drinks e petiscos para dividir. Depois a casa segue aberta até meia-noite.",
    dias=[1]*7, quando="Happy hour todos os dias até as 20h. Casa aberta até meia-noite.",
    foto=("cerveja-original.webp", "Garrafa de cerveja Original 600 ml e copo de chopp na mesa da Casa Pellegrini"),
    og="casa-pellegrini-bar.jpg",
    comanda=('<div class="cab"><b>Geladas</b><span>preços em reais</span></div><h3>Cerveja 600 ml</h3><ul>'
      + linha("Amstel", "14,90") + linha("Original", "16,90") + linha("Spaten", "16,90") + linha("Heineken", "19,90")
      + linha("Stella Pure Gold (sem glúten)", "21,90")
      + '</ul><h3>Chopp, 300 ml e 473 ml</h3><ul>'
      + linha("Brahma", "11,90 · 17,90") + linha("De Vinho", "11,90 · 17,90")
      + linha("Brewpoint Lager", "11,90 · 17,90") + linha("Brewpoint IPA", "16,90 · 26,90")
      + '</ul><p class="pe">Drinks e porções com preço no <a href="/cardapio">cardápio</a>.</p>'),
    h2="A mesa já tá esperando",
    texto=["Saiu do trabalho, desceu do museu ou acabou o jogo: tem cerveja de 600 ml trincando e chopp direto da torneira. Nos drinks, Caipirinha, Mojito, Aperol Spritz, Moscow Mule, Gin Tônica e os autorais da casa.",
           "Para beliscar, dadinhos de tapioca, batata frita com cheddar, anéis de cebola e aipim frito, com os molhos da casa.",
           'As mesas externas e a área coberta aceitam cachorro. E em dia de jogo tem <a href="/futebol">futebol nas 8 TVs</a>.'],
    faq=[("Que dias e até que horas tem happy hour na Casa Pellegrini?", "O happy hour é todos os dias, até as 20h. Depois disso a casa continua aberta até meia-noite."),
         ("Quanto custam o chopp e a cerveja?", "O Chopp Brahma custa R$ 11,90 (300 ml) e R$ 17,90 (473 ml). A cerveja de 600 ml começa em R$ 14,90 (Amstel); Original e Spaten saem por R$ 16,90 e Heineken por R$ 19,90."),
         ("Dá para ver o jogo no happy hour?", "Dá. São 8 TVs, duas delas de 86 polegadas, com os jogos do Brasileirão, da Libertadores e do Campeonato Carioca."),
         ("Posso levar meu cachorro?", "Pode. Aceitamos cães bem-comportados nas mesas externas e na área coberta.")],
 ),
 "futebol": dict(
    tema="t-futebol", h1="Futebol no Pellegrini",
    title="Onde assistir futebol em Petrópolis | Futebol no Pellegrini",
    desc="8 TVs, duas de 86 polegadas, e todos os jogos do Brasileirão, Libertadores e Carioca no Centro Histórico de Petrópolis. Com cerveja e chopp gelados.",
    resposta="Onde assistir aos jogos em Petrópolis: 8 TVs, duas de 86 polegadas, no Centro Histórico. Todos os jogos do Brasileirão, da Libertadores e do Carioca, com cerveja e chopp gelados.",
    dias=None, quando=None, foto=None, og="casa-pellegrini-bar.jpg",
    comanda=('<div class="cab"><b>Passa aqui</b><span>8 TVs</span></div><ul class="placar">'
      + "".join(f'<li>{n}<em>{t}</em></li>' for n, t in [("Brasileirão", "todos os jogos"), ("Libertadores", "todos os jogos"), ("Carioca", "todos os jogos"),
            ("Copa do Brasil", ""), ("Champions League", ""), ("Seleção brasileira", ""), ("UFC", ""), ("Boxe", "")])
      + '</ul>'),
    h2="Jogo bom é jogo junto",
    texto=["São 8 TVs espalhadas pelo bar e restaurante, duas delas de 86 polegadas. Passam todos os jogos do Brasileirão, da Libertadores e do Campeonato Carioca, além de Copa do Brasil, Champions League e seleção brasileira. Também tem UFC e boxe.",
           "Na mesa, cerveja de 600 ml e chopp gelados, e porções para dividir com a galera.",
           'Vai chegar antes do apito? Tem <a href="/happy-hour">happy hour todos os dias até as 20h</a>. Para grupo, vale reservar pelo WhatsApp.'],
    faq=[("Quais jogos passam na Casa Pellegrini?", "Todos os jogos do Brasileirão, da Libertadores e do Campeonato Carioca, além de Copa do Brasil, Champions League e jogos da seleção brasileira. Também transmitimos UFC e boxe."),
         ("Quantas TVs a Casa Pellegrini tem?", "São 8 TVs espalhadas pelo bar e restaurante, duas delas de 86 polegadas."),
         ("Precisa reservar mesa em dia de jogo?", "Para grupos e fins de semana, recomendamos reservar com antecedência pelo WhatsApp (24) 2231-6110.")],
 ),
}

MOLDE = """<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-PQ9GBFSJ');</script>
<!-- End Google Tag Manager -->
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>@TITLE@</title>
<meta name="description" content="@DESC@">
<link rel="canonical" href="@URL@">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Casa Pellegrini">
<meta property="og:title" content="@TITLE@">
<meta property="og:description" content="@DESC@">
<meta property="og:url" content="@URL@">
<meta property="og:image" content="@BASE@/@OG@">
<meta property="og:locale" content="pt_BR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="@TITLE@">
<meta name="twitter:description" content="@DESC@">
<meta name="twitter:image" content="@BASE@/@OG@">
<meta name="theme-color" content="#1B1F3C">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/bebas-neue.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assunto.css">
<script type="application/ld+json">
@LD_BREAD@
</script>
<script type="application/ld+json">
@LD_PAGE@
</script>
<script type="application/ld+json">
@LD_FAQ@
</script>
</head>
<body class="@TEMA@">
<!-- Google Tag Manager (noscript) -->
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-PQ9GBFSJ"
height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<!-- End Google Tag Manager (noscript) -->

<header class="topo">
  <div class="wrap">
    <a class="logo" href="/" aria-label="Casa Pellegrini, página inicial"><picture><source srcset="/logo-sm.webp" type="image/webp"><img src="/logo-sm.png" alt="Casa Pellegrini" width="400" height="156"></picture></a>
    <nav aria-label="Principal">
      <a class="txt" href="/cardapio" onclick="dataLayer.push({event:'view_menu'})">Cardápio</a>
      <a class="bt bt-v" href="@MAPS@" target="_blank" rel="noopener" onclick="dataLayer.push({event:'get_directions'})">@PIN@ Como chegar</a>
    </nav>
  </div>
</header>

<main>
  <section class="campo">
    <div class="wrap@SEMFOTO@">
      <div>
        <p class="migalha"><a href="/">Casa Pellegrini</a> / @H1@</p>
        <h1 class="d">@H1@</h1>
        <p class="resposta">@RESPOSTA@</p>
@DIAS@
        <div class="acoes">
          <a class="bt bt-l" href="@WPP@" target="_blank" rel="noopener" onclick="dataLayer.push({event:'reservar_whatsapp'})">Reservar pelo WhatsApp</a>
        </div>
      </div>
@FOTO@
    </div>
  </section>

  <section class="miolo">
    <div class="wrap">
      <div class="comanda">
@COMANDA@
      </div>
      <div class="texto">
        <h2 class="d">@H2@</h2>
@TEXTO@
      </div>
    </div>
  </section>

  <section class="onde">
    <div class="wrap">
      <div class="cx">
        <dl>
          <div><dt>Onde</dt><dd>Rua Treze de Maio, 184<br>Centro Histórico, Petrópolis-RJ</dd></div>
          <div><dt>Aberto</dt><dd>Seg a sáb, 10h45 à meia-noite<br>Dom e feriados, 7h45 à meia-noite</dd></div>
          <div><dt>Telefone e WhatsApp</dt><dd><a href="tel:+552422316110" onclick="dataLayer.push({event:'ligar_telefone'})">(24) 2231-6110</a></dd></div>
        </dl>
        <a class="bt bt-v" href="@MAPS@" target="_blank" rel="noopener" onclick="dataLayer.push({event:'get_directions'})">@PIN@ Como chegar</a>
      </div>
    </div>
  </section>

  <section class="faq">
    <div class="wrap">
      <h2 class="d">Perguntas frequentes</h2>
@FAQ@
    </div>
  </section>

  <section class="mais">
    <div class="wrap">
      <h2 class="d">Também no Pellegrini</h2>
      <ul>
@MAIS@
      </ul>
    </div>
  </section>
</main>

<footer class="rodape">
  <picture><source srcset="/logo-sm.webp" type="image/webp"><img src="/logo-sm.png" alt="Casa Pellegrini" width="400" height="156" loading="lazy"></picture>
  <p>Bar e restaurante no Centro Histórico de Petrópolis</p>
  <nav aria-label="Rodapé">
    <a href="/">Início</a><a href="/cardapio">Cardápio</a><a href="/almoco-executivo">Almoço executivo</a><a href="/feijoada">Feijoada</a><a href="/happy-hour">Happy hour</a><a href="/futebol">Futebol</a><a href="/clube-pellegrini">Clube Pellegrini</a><a href="/historia">História</a>
  </nav>
  <p>© 2026 Casa Pellegrini. Todos os direitos reservados.</p>
</footer>

<div class="barra">
  <a class="bt bt-v" href="@MAPS@" target="_blank" rel="noopener" onclick="dataLayer.push({event:'get_directions'})">@PIN@ Como chegar</a>
  <a class="bt bt-l" href="/cardapio" onclick="dataLayer.push({event:'view_menu'})">Cardápio</a>
</div>
</body>
</html>
"""

def gera(slug, p):
    url = f"{BASE}/{slug}"
    assert len(p["desc"]) <= 155, (slug, len(p["desc"]))
    assert len(p["title"]) <= 65, (slug, len(p["title"]))
    bread = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Início", "item": BASE + "/"},
        {"@type": "ListItem", "position": 2, "name": p["h1"], "item": url}]}
    page = {"@context": "https://schema.org", "@type": "WebPage", "@id": url + "#webpage", "url": url,
            "name": p["title"], "description": p["desc"], "inLanguage": "pt-BR", "dateModified": HOJE,
            "isPartOf": {"@id": BASE + "/#website"}, "about": {"@id": BASE + "/#restaurant"},
            "primaryImageOfPage": f"{BASE}/{p['og']}"}
    faq = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in p["faq"]]}
    dias = ""
    if p["dias"]:
        dias = ('        <ul class="dias" aria-label="' + e(p["quando"]) + '">'
                + "".join(f'<li{" class=\"on\"" if on else ""} aria-hidden="true">{d}</li>' for d, on in zip(DIAS, p["dias"]))
                + '</ul>\n        <p class="quando">' + e(p["quando"]) + '</p>')
    foto = ""
    if p["foto"]:
        foto = f'      <div class="foto"><img src="/{p["foto"][0]}" alt="{e(p["foto"][1])}" width="540" height="675" decoding="async"></div>'
    texto = "\n".join(f"        <p>{t}</p>" for t in p["texto"])
    faqh = "\n".join(f'      <details><summary>{e(q)}</summary><p>{e(a)}</p></details>' for q, a in p["faq"])
    mais = "\n".join(f'        <li><a href="/{s}" style="--c:{c};--t:{t}"><b>{e(n)}</b><span>{e(sub)}</span></a></li>'
                     for s, (n, sub, c, t) in VIZINHAS.items() if s != slug)
    out = MOLDE
    for k, v in {"@TITLE@": e(p["title"]), "@DESC@": e(p["desc"]), "@URL@": url, "@BASE@": BASE, "@OG@": p["og"],
                 "@LD_BREAD@": json.dumps(bread, ensure_ascii=False, indent=1), "@LD_PAGE@": json.dumps(page, ensure_ascii=False, indent=1),
                 "@LD_FAQ@": json.dumps(faq, ensure_ascii=False, indent=1), "@TEMA@": p["tema"], "@MAPS@": MAPS, "@PIN@": PIN,
                 "@H1@": e(p["h1"]), "@RESPOSTA@": e(p["resposta"]), "@DIAS@": dias, "@WPP@": WPP, "@FOTO@": foto,
                 "@SEMFOTO@": "" if p["foto"] else " sem-foto", "@COMANDA@": p["comanda"], "@H2@": e(p["h2"]),
                 "@TEXTO@": texto, "@FAQ@": faqh, "@MAIS@": mais}.items():
        out = out.replace(k, v)
    assert "@" not in out.replace("@context", "").replace("@type", "").replace("@id", "").replace("@casapellegrini", ""), slug
    assert out.rstrip().endswith("</html>")
    (SITE / f"{slug}.html").write_text(out, encoding="utf-8")
    print(slug, len(out), "desc", len(p["desc"]), "title", len(p["title"]))

for s, p in PAGINAS.items():
    gera(s, p)
