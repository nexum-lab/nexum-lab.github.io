/* Alimentos: catálogo embutido de comida brasileira do dia a dia (lanches de rede, salgados, pratos, doces, bebidas e
   industrializados), «Meus alimentos» (cadastros salvos no aparelho) e busca de produtos pelo nome no Open Food Facts.
   Os valores do catálogo são APROXIMADOS (tabelas públicas e médias) e aparecem com o selo «aprox.».
   Cada linha: [nome, categoria, gramas da porção, kcal, proteína g, carboidrato g, gordura g] da porção inteira. */
const FD_CATALOG = [
  ["McDonald's · Mc Quarteirão com Queijo", "Lanches de rede", 200, 530, 30, 37, 30],
  ["McDonald's · Big Mac", "Lanches de rede", 215, 550, 26, 45, 30],
  ["McDonald's · McNífico Bacon", "Lanches de rede", 280, 740, 38, 48, 43],
  ["McDonald's · Cheeseburger", "Lanches de rede", 120, 300, 15, 31, 13],
  ["McDonald's · Hambúrguer", "Lanches de rede", 105, 250, 13, 30, 9],
  ["McDonald's · McChicken", "Lanches de rede", 180, 410, 19, 45, 17],
  ["McDonald's · McFritas pequena", "Lanches de rede", 74, 230, 3, 29, 11],
  ["McDonald's · McFritas média", "Lanches de rede", 110, 340, 4, 43, 17],
  ["McDonald's · McFritas grande", "Lanches de rede", 150, 460, 6, 58, 23],
  ["McDonald's · McNuggets 4 unidades", "Lanches de rede", 65, 190, 11, 11, 11],
  ["McDonald's · McNuggets 10 unidades", "Lanches de rede", 160, 470, 28, 28, 28],
  ["McDonald's · McFlurry médio", "Lanches de rede", 200, 340, 7, 52, 12],
  ["Burger King · Whopper", "Lanches de rede", 270, 660, 28, 49, 39],
  ["Burger King · Whopper Duplo", "Lanches de rede", 380, 900, 50, 50, 55],
  ["Burger King · Cheeseburger", "Lanches de rede", 130, 310, 16, 31, 13],
  ["Burger King · Batata frita média", "Lanches de rede", 110, 360, 4, 44, 19],
  ["Burger King · Onion Rings média", "Lanches de rede", 90, 330, 4, 40, 17],
  ["Bob's · Big Bob", "Lanches de rede", 260, 600, 28, 42, 34],
  ["Subway · 15 cm Frango Teriyaki", "Lanches de rede", 230, 330, 24, 47, 5],
  ["Subway · 15 cm Peito de Peru", "Lanches de rede", 210, 280, 18, 45, 4],
  ["Subway · 15 cm Atum", "Lanches de rede", 250, 420, 20, 44, 18],
  ["Subway · Cookie", "Lanches de rede", 45, 210, 2, 30, 10],
  ["Habib's · Esfiha de carne", "Salgados e lanches", 80, 200, 8, 25, 8],
  ["Habib's · Esfiha de queijo", "Salgados e lanches", 80, 210, 8, 24, 9],
  ["Coxinha de frango", "Salgados e lanches", 120, 300, 11, 32, 14],
  ["Pastel de carne (frito)", "Salgados e lanches", 100, 290, 9, 28, 16],
  ["Pastel de queijo (frito)", "Salgados e lanches", 100, 300, 10, 27, 17],
  ["Pastel de frango (frito)", "Salgados e lanches", 100, 280, 10, 28, 15],
  ["Empada de frango", "Salgados e lanches", 80, 230, 5, 22, 13],
  ["Pão de queijo", "Salgados e lanches", 40, 135, 3, 14, 7],
  ["Kibe frito", "Salgados e lanches", 90, 240, 10, 20, 13],
  ["Risole de carne", "Salgados e lanches", 80, 210, 7, 22, 10],
  ["Enroladinho de salsicha", "Salgados e lanches", 80, 240, 7, 22, 14],
  ["Esfiha aberta de carne (padaria)", "Salgados e lanches", 90, 230, 9, 28, 9],
  ["Hot dog completo", "Salgados e lanches", 180, 400, 14, 38, 20],
  ["X-Burger", "Salgados e lanches", 200, 480, 22, 38, 26],
  ["X-Salada", "Salgados e lanches", 250, 520, 24, 42, 28],
  ["X-Bacon", "Salgados e lanches", 260, 620, 29, 40, 37],
  ["Misto-quente", "Salgados e lanches", 120, 340, 15, 30, 17],
  ["Pão na chapa com manteiga", "Salgados e lanches", 60, 170, 5, 26, 5],
  ["Tapioca com queijo", "Salgados e lanches", 90, 230, 8, 30, 8],
  ["Pão de alho", "Salgados e lanches", 60, 190, 4, 20, 10],
  ["Pizza · fatia de mussarela", "Pizza", 110, 290, 12, 33, 12],
  ["Pizza · fatia de calabresa", "Pizza", 120, 310, 12, 33, 14],
  ["Pizza · fatia de portuguesa", "Pizza", 130, 300, 13, 32, 13],
  ["Pizza · fatia de margherita", "Pizza", 120, 280, 12, 32, 11],
  ["Pizza · fatia de frango com catupiry", "Pizza", 130, 320, 14, 33, 14],
  ["Pizza · fatia de quatro queijos", "Pizza", 120, 330, 15, 31, 16],
  ["Marmita · prato feito (arroz, feijão, bife e salada)", "Pratos", 450, 680, 35, 85, 20],
  ["Feijoada (porção com caldo)", "Pratos", 300, 520, 28, 30, 30],
  ["Strogonoff de frango com arroz", "Pratos", 400, 640, 32, 70, 24],
  ["Lasanha à bolonhesa (porção)", "Pratos", 300, 510, 26, 45, 26],
  ["Macarrão à bolonhesa (prato)", "Pratos", 350, 560, 24, 75, 17],
  ["Baião de dois (porção)", "Pratos", 200, 320, 13, 45, 9],
  ["Picanha grelhada", "Pratos", 100, 290, 27, 0, 20],
  ["Linguiça toscana assada", "Pratos", 100, 300, 16, 1, 26],
  ["Farofa pronta (porção)", "Pratos", 50, 200, 2, 34, 6],
  ["Vinagrete", "Pratos", 50, 25, 0, 4, 1],
  ["Purê de batata (porção)", "Pratos", 100, 100, 2, 15, 4],
  ["Omelete de 2 ovos com queijo", "Pratos", 130, 240, 15, 2, 19],
  ["Sushi · 1 peça (niguiri ou uramaki)", "Japonesa", 30, 50, 2, 9, 1],
  ["Sushi · combinado de 8 peças", "Japonesa", 240, 390, 16, 65, 7],
  ["Temaki de salmão", "Japonesa", 140, 290, 14, 42, 7],
  ["Sashimi de salmão (5 fatias)", "Japonesa", 100, 200, 20, 0, 13],
  ["Yakisoba (prato)", "Japonesa", 350, 520, 22, 70, 16],
  ["Açaí na tigela 300 ml (com banana e granola)", "Açaí", 300, 450, 6, 75, 14],
  ["Açaí na tigela 500 ml (com banana e granola)", "Açaí", 500, 750, 10, 125, 23],
  ["Açaí puro 300 ml", "Açaí", 300, 330, 4, 42, 17],
  ["Brigadeiro", "Doces e sobremesas", 20, 90, 1, 13, 4],
  ["Beijinho", "Doces e sobremesas", 20, 85, 1, 12, 4],
  ["Bolo de cenoura com cobertura (fatia)", "Doces e sobremesas", 100, 360, 5, 48, 17],
  ["Bolo de chocolate (fatia)", "Doces e sobremesas", 100, 390, 5, 52, 18],
  ["Bolo simples (fatia)", "Doces e sobremesas", 80, 260, 5, 38, 10],
  ["Brownie", "Doces e sobremesas", 60, 270, 3, 31, 15],
  ["Pudim de leite (fatia)", "Doces e sobremesas", 120, 210, 6, 34, 6],
  ["Sorvete de creme (bola)", "Doces e sobremesas", 60, 120, 2, 14, 6],
  ["Picolé de fruta", "Doces e sobremesas", 60, 70, 0, 17, 0],
  ["Picolé cremoso", "Doces e sobremesas", 70, 130, 2, 18, 6],
  ["Churros recheado", "Doces e sobremesas", 80, 280, 4, 40, 12],
  ["Paçoca (unidade)", "Doces e sobremesas", 22, 110, 3, 12, 6],
  ["Doce de leite (colher de sopa)", "Doces e sobremesas", 20, 65, 1, 11, 2],
  ["Goiabada (fatia)", "Doces e sobremesas", 30, 80, 0, 20, 0],
  ["Nutella (colher de sopa)", "Doces e sobremesas", 15, 80, 1, 9, 5],
  ["Chocolate ao leite (barra pequena)", "Doces e sobremesas", 25, 135, 2, 14, 8],
  ["KitKat (4 dedos)", "Doces e sobremesas", 41, 215, 3, 26, 11],
  ["Sonho de Valsa", "Doces e sobremesas", 21, 110, 1, 12, 6],
  ["Coca-Cola (lata 350 ml)", "Bebidas", 350, 150, 0, 37, 0],
  ["Coca-Cola (garrafa 500 ml)", "Bebidas", 500, 210, 0, 52, 0],
  ["Coca-Cola Zero (lata 350 ml)", "Bebidas", 350, 1, 0, 0, 0],
  ["Guaraná Antarctica (lata 350 ml)", "Bebidas", 350, 145, 0, 36, 0],
  ["Suco de laranja natural (250 ml)", "Bebidas", 250, 110, 2, 25, 1],
  ["Suco de uva integral (200 ml)", "Bebidas", 200, 130, 1, 32, 0],
  ["Água de coco (200 ml)", "Bebidas", 200, 45, 0, 11, 0],
  ["Energético (lata 250 ml)", "Bebidas", 250, 112, 0, 28, 0],
  ["Isotônico (500 ml)", "Bebidas", 500, 120, 0, 30, 0],
  ["Cerveja (lata 350 ml)", "Bebidas", 350, 150, 1, 11, 0],
  ["Vinho tinto (taça 150 ml)", "Bebidas", 150, 125, 0, 4, 0],
  ["Caipirinha (200 ml)", "Bebidas", 200, 220, 0, 24, 0],
  ["Cachaça (dose 50 ml)", "Bebidas", 50, 110, 0, 0, 0],
  ["Café com leite (200 ml)", "Bebidas", 200, 85, 4, 7, 4],
  ["Cappuccino (200 ml)", "Bebidas", 200, 120, 4, 17, 4],
  ["Café com açúcar (50 ml)", "Bebidas", 50, 25, 0, 6, 0],
  ["Leite integral (copo 200 ml)", "Bebidas", 200, 125, 6, 9, 7],
  ["Leite desnatado (copo 200 ml)", "Bebidas", 200, 70, 7, 10, 0],
  ["Doritos (porção)", "Industrializados", 30, 150, 2, 18, 8],
  ["Ruffles (porção)", "Industrializados", 30, 160, 2, 15, 10],
  ["Oreo (3 biscoitos)", "Industrializados", 33, 160, 2, 23, 7],
  ["Biscoito maisena (porção)", "Industrializados", 30, 125, 2, 22, 3],
  ["Biscoito cream cracker (porção)", "Industrializados", 30, 130, 3, 20, 4],
  ["Barra de cereal", "Industrializados", 22, 90, 1, 17, 2],
  ["Pão de forma (2 fatias)", "Industrializados", 50, 130, 4, 24, 2],
  ["Requeijão cremoso (colher de sopa)", "Industrializados", 30, 70, 2, 1, 6],
  ["Cream cheese (colher de sopa)", "Industrializados", 20, 45, 1, 1, 4],
  ["Whey protein (1 dose)", "Industrializados", 30, 120, 24, 3, 2],
  ["Pasta de amendoim (colher de sopa)", "Industrializados", 15, 95, 4, 3, 8],
  ["Granola (porção)", "Industrializados", 40, 170, 4, 28, 5],
  ["Aveia em flocos (porção)", "Industrializados", 30, 115, 4, 19, 3],
  ["Macarrão instantâneo (1 pacote)", "Industrializados", 85, 380, 8, 54, 14],
  ["Nuggets de frango empanado (porção)", "Industrializados", 100, 250, 13, 17, 15],
  ["Salsicha (unidade)", "Industrializados", 50, 130, 5, 2, 11],
  ["Presunto (fatia)", "Industrializados", 30, 35, 5, 1, 1],
  ["Queijo mussarela (fatia)", "Industrializados", 30, 90, 7, 1, 7],
  ["Queijo minas frescal (fatia)", "Industrializados", 30, 80, 5, 1, 6],
  ["Peito de peru (fatia)", "Industrializados", 30, 35, 6, 1, 1],
  ["Bacon frito (fatia)", "Industrializados", 15, 80, 5, 0, 7],
];
const FD_MAX_MINE = 200;
// Sem acento, sem pontuação e em minúsculas: «McDonald's» == «mcdonalds».
function fdNorm(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
// Linha do catálogo → valores por 100 g + porção.
function fdPer100(row) {
  const g = Number(row[2]) || 100,
    f = (v) => Math.round(((Number(v) || 0) * 1000) / g) / 10;
  return { name: row[0], cat: row[1], grams: g, kcal: f(row[3]), protein: f(row[4]), carbs: f(row[5]), fat: f(row[6]) };
}
// Busca por todas as palavras; quem começa com o texto vem primeiro.
function fdSearch(q, rows, limit) {
  const toks = fdNorm(q).split(" ").filter(Boolean);
  if (!toks.length) return [];
  const out = [];
  (Array.isArray(rows) ? rows : []).forEach((r, i) => {
    const n = fdNorm(r[0]);
    if (!toks.every((t) => n.includes(t))) return;
    out.push({ i, s: n.startsWith(toks[0]) ? 0 : n.split(" ").some((w) => w.startsWith(toks[0])) ? 1 : 2 });
  });
  return out
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, limit || 30)
    .map((x) => x.i);
}
// Produto do Open Food Facts → alimento por 100 g (ou null se faltar nome, código ou nutrientes).
function fdOffParse(p) {
  if (!p || typeof p !== "object") return null;
  const num = (v) => {
      const n = parseFloat(v);
      return Number.isFinite(n) && n >= 0 ? n : null;
    },
    n = p.nutriments || {},
    code = String(p.code || "").replace(/\D/g, ""),
    name = [p.product_name, p.brands && String(p.brands).split(",")[0].trim()].filter(Boolean).join(" · ");
  let kcal = num(n["energy-kcal_100g"]);
  if (kcal === null && num(n["energy_100g"]) !== null) kcal = num(n["energy_100g"]) / 4.184;
  const protein = num(n["proteins_100g"]),
    carbs = num(n["carbohydrates_100g"]),
    fat = num(n["fat_100g"]);
  if (!name || code.length < 8 || code.length > 14) return null;
  if (kcal === null && protein === null && carbs === null && fat === null) return null;
  return { code, name: name.slice(0, 120), kcal, protein, carbs, fat, serving: num(p.serving_quantity) || 0 };
}
// «Meus alimentos»: normaliza a lista salva e insere/atualiza (por id ou pelo mesmo nome).
function fdMineClean(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((f) => f && typeof f === "object" && String(f.name || "").trim() && typeof f.id === "string")
    .map((f) => ({
      id: f.id,
      name: String(f.name).trim().slice(0, 80),
      kcal: Math.max(0, Number(f.kcal) || 0),
      protein: Math.max(0, Number(f.protein) || 0),
      carbs: Math.max(0, Number(f.carbs) || 0),
      fat: Math.max(0, Number(f.fat) || 0),
      uses: Math.max(0, Math.floor(Number(f.uses) || 0)),
      used: Number(f.used) || 0,
    }))
    .slice(0, FD_MAX_MINE);
}
function fdMineUpsert(list, food, editId, newId) {
  const all = fdMineClean(list),
    key = fdNorm(food.name),
    at = all.findIndex((f) => (editId && f.id === editId) || (!editId && fdNorm(f.name) === key)),
    base = at >= 0 ? all[at] : { id: newId, uses: 0, used: 0 },
    next = fdMineClean([{ ...base, ...food, id: base.id }])[0];
  if (!next) return all;
  if (at >= 0) all[at] = next;
  else all.push(next);
  return all.slice(-FD_MAX_MINE);
}
function fdMineSorted(list) {
  return fdMineClean(list).sort((a, b) => b.uses - a.uses || b.used - a.used || a.name.localeCompare(b.name));
}

/* ---------- interface ---------- */
let fdLastQ = "",
  fdEditing = "",
  fdOffList = [];
function fdMine() {
  data.myFoods = fdMineClean(data.myFoods);
  return data.myFoods;
}
function fdMineRowHtml(f) {
  return (
    `<div class="meal-row"><div><strong>${esc(f.name)}</strong><div class="meal-meta">${Math.round(f.kcal)} kcal/100g · P ${f.protein.toFixed(1)} · C ${f.carbs.toFixed(1)} · G ${f.fat.toFixed(1)}</div></div>` +
    `<button class="small" type="button" data-on-click="fdPickMine('${esc(f.id)}')">Adicionar</button>` +
    `<button class="small" type="button" aria-label="Editar ${esc(f.name)}" data-on-click="fdEditMine('${esc(f.id)}')">✎</button>` +
    `<button class="small danger" type="button" aria-label="Remover ${esc(f.name)}" data-on-click="fdRemoveMine('${esc(f.id)}')">✕</button></div>`
  );
}
// Resultados locais (Meus alimentos + catálogo) para a busca; sem texto, mostra os mais usados.
function fdLocalHtml(q) {
  fdLastQ = String(q || "").trim();
  const mine = fdMineSorted(fdMine()),
    toks = fdNorm(fdLastQ);
  if (!toks) {
    return mine.length
      ? `<h4 style="margin:10px 0 6px">⭐ Meus alimentos</h4>` + mine.slice(0, 8).map(fdMineRowHtml).join("")
      : "";
  }
  const mm = mine.filter((f) => toks.split(" ").every((t) => fdNorm(f.name).includes(t))).slice(0, 8),
    cat = fdSearch(fdLastQ, FD_CATALOG, 25);
  return (
    (mm.length ? `<h4 style="margin:10px 0 6px">⭐ Meus alimentos</h4>` + mm.map(fdMineRowHtml).join("") : "") +
    (cat.length
      ? `<h4 style="margin:10px 0 6px">🍔 Catálogo brasileiro</h4>` +
        cat
          .map((i) => {
            const f = fdPer100(FD_CATALOG[i]);
            return `<div class="meal-row"><div><strong>${esc(f.name)}</strong><div class="meal-meta">${esc(f.cat)} · porção ≈ ${f.grams} g · ${Math.round((f.kcal * f.grams) / 100)} kcal <span class="pill">aprox.</span></div></div><button class="small" type="button" data-on-click="fdPickCat(${i})">Selecionar</button></div>`;
          })
          .join("")
      : "")
  );
}
function fdOffButtonHtml(q) {
  return q
    ? `<div class="actions" style="margin-top:10px"><button type="button" class="small" data-on-click="fdOffSearch()">🔎 Buscar «${esc(String(q).slice(0, 40))}» em produtos industrializados</button></div>`
    : "";
}
window.fdPickCat = (i) => {
  const row = FD_CATALOG[Number(i)];
  if (!row) return;
  const f = fdPer100(row);
  nutritionAskPortion(
    f.name,
    f.kcal,
    (g, meal) =>
      nutritionAddEntry(
        {
          name: f.name,
          grams: g,
          kcal: (f.kcal * g) / 100,
          protein: (f.protein * g) / 100,
          carbs: (f.carbs * g) / 100,
          fat: (f.fat * g) / 100,
          source: "Catálogo (aprox.)",
        },
        meal,
      ),
    f.grams,
  );
};
window.fdPickMine = (id) => {
  const f = fdMine().find((x) => x.id === id);
  if (!f) return;
  nutritionAskPortion(f.name, f.kcal, (g, meal) => {
    f.uses += 1;
    f.used = Date.now();
    nutritionAddEntry(
      {
        name: f.name,
        grams: g,
        kcal: (f.kcal * g) / 100,
        protein: (f.protein * g) / 100,
        carbs: (f.carbs * g) / 100,
        fat: (f.fat * g) / 100,
        source: "Personalizado",
      },
      meal,
    );
  });
};
window.fdRemoveMine = async (id) => {
  if (
    !(await askConfirm("Remover dos seus alimentos salvos? Os registros do diário continuam.", {
      ok: "Remover",
      danger: true,
    }))
  )
    return;
  data.myFoods = fdMine().filter((f) => f.id !== id);
  save();
  const box = $("nutritionFoodResults");
  if (box) box.innerHTML = fdLocalHtml(fdLastQ);
};
window.fdEditMine = (id) => {
  const f = fdMine().find((x) => x.id === id);
  if (!f) return;
  fdEditing = id;
  $("nutritionCustomForm").classList.remove("hidden");
  $("customFoodName").value = f.name;
  $("customFoodKcal").value = f.kcal;
  $("customFoodProtein").value = f.protein;
  $("customFoodCarbs").value = f.carbs;
  $("customFoodFat").value = f.fat;
  if ($("customFoodSave")) $("customFoodSave").checked = true;
  $("customFoodName").focus();
};
// Chamado pelo cadastro personalizado: guarda em «Meus alimentos» se a caixa estiver marcada.
function fdSaveCustom(food) {
  const wants = !$("customFoodSave") || $("customFoodSave").checked;
  if (!wants && !fdEditing) return;
  data.myFoods = fdMineUpsert(fdMine(), food, fdEditing, crypto.randomUUID());
  fdEditing = "";
  save();
}
window.fdOffSearch = async () => {
  const q = fdLastQ,
    box = $("nutritionOffResults");
  if (!q || !box) return;
  box.innerHTML = '<p class="meta">Buscando produtos industrializados…</p>';
  try {
    const r = await fetch(
      "https://world.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=20" +
        "&tagtype_0=countries&tag_contains_0=contains&tag_0=brazil&fields=code,product_name,brands,serving_quantity,nutriments" +
        "&search_terms=" +
        encodeURIComponent(q),
    );
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    fdOffList = (Array.isArray(j.products) ? j.products : []).map(fdOffParse).filter(Boolean).slice(0, 12);
    box.innerHTML = fdOffList.length
      ? `<h4 style="margin:10px 0 6px">🛒 Produtos industrializados</h4>` +
        fdOffList
          .map(
            (p, i) =>
              `<div class="meal-row"><div><strong>${esc(p.name)}</strong><div class="meal-meta">${Math.round(p.kcal ?? 0)} kcal/100g · Open Food Facts</div></div><button class="small" type="button" data-on-click="fdPickOff(${i})">Selecionar</button></div>`,
          )
          .join("")
      : '<p class="meta">Nenhum produto encontrado. Tente outro nome, leia o código de barras ou cadastre à mão.</p>';
  } catch (e) {
    box.innerHTML =
      '<p class="meta">Não foi possível buscar produtos agora (a busca depende da internet). Tente de novo ou use o código de barras.</p>';
  }
};
window.fdPickOff = (i) => {
  const p = fdOffList[Number(i)];
  if (!p) return;
  const { code, ...food } = p;
  nutritionAskScanned(code, food);
};
