/* NEXUM LAB — calorias automáticas: TMB (Mifflin-St Jeor) -> gasto diário -> meta pelo objetivo -> macros.
   Dados: data.nutritionProfile = { sex, age, height, weight, activity, goal } e escreve a meta em data.nutritionGoals.
   Estimativa educativa; não substitui nutricionista ou médico. Carrega depois de app.js. */

/* ---------- funções puras (tests/calorias.test.mjs) ---------- */
function clActivities() {
  return [
    ["sedentario", "Sedentário (quase não se exercita)", 1.2],
    ["leve", "Leve (1–3 treinos por semana)", 1.375],
    ["moderado", "Moderado (3–5 treinos por semana)", 1.55],
    ["intenso", "Intenso (6–7 treinos por semana)", 1.725],
    ["muito", "Muito intenso (treino pesado ou trabalho braçal)", 1.9],
  ];
}
function clGoals() {
  return [
    ["perder", "Perder peso", -0.15],
    ["manter", "Manter o peso", 0],
    ["ganhar", "Ganhar massa", 0.1],
  ];
}
function clNum(v) {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}
function clValid(p) {
  const x = p || {};
  const age = clNum(x.age),
    h = clNum(x.height),
    w = clNum(x.weight);
  if (x.sex !== "m" && x.sex !== "f") return "Escolha o sexo.";
  if (!(age >= 14 && age <= 100)) return "Informe a idade (14 a 100 anos).";
  if (!(h >= 120 && h <= 230)) return "Informe a altura em cm (120 a 230).";
  if (!(w >= 30 && w <= 300)) return "Informe o peso em kg (30 a 300).";
  if (!clActivities().some((a) => a[0] === x.activity)) return "Escolha o nível de atividade.";
  if (!clGoals().some((g) => g[0] === x.goal)) return "Escolha o objetivo.";
  return "";
}
// Taxa metabólica basal (kcal/dia), Mifflin-St Jeor.
function clBmr(p) {
  const base = 10 * clNum(p.weight) + 6.25 * clNum(p.height) - 5 * clNum(p.age);
  return Math.round(base + (p.sex === "m" ? 5 : -161));
}
function clPlan(p) {
  if (clValid(p)) return null;
  const bmr = clBmr(p);
  const tdee = Math.round(bmr * clActivities().find((a) => a[0] === p.activity)[2]);
  const adj = clGoals().find((g) => g[0] === p.goal)[2];
  const kcal = Math.max(bmr, Math.round((tdee * (1 + adj)) / 10) * 10);
  const w = clNum(p.weight);
  const protein = Math.round(w * (p.goal === "ganhar" ? 2 : 1.8));
  const fat = Math.round(w * 0.9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { bmr, tdee, kcal, protein, fat, carbs, adj };
}
// Último peso registrado em Corpo (data.body), ou "".
function clLastWeight(body) {
  const rows = (Array.isArray(body) ? body : [])
    .map((r) => ({ d: r.date || "", w: clNum(r.bodyWeight ?? r.weight) }))
    .filter((r) => r.w > 0)
    .sort((a, b) => a.d.localeCompare(b.d));
  return rows.length ? String(rows[rows.length - 1].w) : "";
}

/* ---------- tela ---------- */
function clProfile() {
  if (!data.nutritionProfile || typeof data.nutritionProfile !== "object") data.nutritionProfile = {};
  return data.nutritionProfile;
}
function clRead() {
  const g = (id) => document.getElementById(id);
  const p = clProfile();
  if (g("clSex")) p.sex = g("clSex").value;
  if (g("clAge")) p.age = g("clAge").value;
  if (g("clHeight")) p.height = g("clHeight").value;
  if (g("clWeight")) p.weight = g("clWeight").value;
  if (g("clActivity")) p.activity = g("clActivity").value;
  if (g("clGoal")) p.goal = g("clGoal").value;
  return p;
}
function clRender() {
  const box = document.getElementById("clCard");
  if (!box) return;
  const p = clProfile();
  const plan = clPlan(p);
  const editing = box.dataset.edit === "1" || !plan;
  const opt = (list, cur, ph) =>
    `<option value="">${ph}</option>` +
    list.map((x) => `<option value="${x[0]}"${x[0] === cur ? " selected" : ""}>${esc(x[1])}</option>`).join("");
  if (!editing) {
    const goal = clGoals().find((g) => g[0] === p.goal);
    box.innerHTML =
      `<div class="row"><div><span class="physical-kicker">CALORIAS AUTOMÁTICAS</span><h3>Sua meta: ${plan.kcal} kcal por dia</h3>` +
      `<p class="meta">${esc(goal[1])} · TMB ${plan.bmr} kcal · gasto diário ${plan.tdee} kcal</p></div>` +
      `<button type="button" class="small" data-on-click="clEdit()">Refazer cálculo</button></div>` +
      `<div class="cl-macros"><span><b>${plan.protein} g</b> proteína</span><span><b>${plan.carbs} g</b> carboidratos</span><span><b>${plan.fat} g</b> gorduras</span></div>` +
      `<p class="meta">Estimativa educativa. Nutricionista ou médico ajustam melhor para o seu caso.</p>`;
    return;
  }
  const w = p.weight || clLastWeight(data.body);
  box.innerHTML =
    `<span class="physical-kicker">CALORIAS AUTOMÁTICAS</span><h3>Calcule sua meta diária</h3>` +
    `<p class="sub">Responda uma vez e o app define calorias e macros para o seu objetivo.</p>` +
    `<div class="grid"><div class="card span3"><label for="clSex">Sexo</label><select id="clSex"><option value="">Selecione</option><option value="m"${p.sex === "m" ? " selected" : ""}>Masculino</option><option value="f"${p.sex === "f" ? " selected" : ""}>Feminino</option></select></div>` +
    `<div class="card span3"><label for="clAge">Idade</label><input id="clAge" type="number" inputmode="numeric" min="14" max="100" value="${esc(p.age || "")}"></div>` +
    `<div class="card span3"><label for="clHeight">Altura (cm)</label><input id="clHeight" type="number" inputmode="numeric" min="120" max="230" value="${esc(p.height || "")}"></div>` +
    `<div class="card span3"><label for="clWeight">Peso (kg)</label><input id="clWeight" type="number" inputmode="decimal" step="0.1" value="${esc(w)}"></div>` +
    `<div class="card span6"><label for="clActivity">Nível de atividade</label><select id="clActivity">${opt(clActivities(), p.activity, "Selecione")}</select></div>` +
    `<div class="card span6"><label for="clGoal">Objetivo</label><select id="clGoal">${opt(clGoals(), p.goal, "Selecione")}</select></div></div>` +
    `<button type="button" class="primary" data-on-click="clSave()">Calcular e salvar meta</button>` +
    `${plan ? '<button type="button" class="small" data-on-click="clCancel()" style="margin-left:8px">Cancelar</button>' : ""}` +
    `<p class="meta">Fórmula de Mifflin-St Jeor. Estimativa educativa; não substitui nutricionista ou médico.</p>`;
}
function clApply(p) {
  const plan = clPlan(p);
  if (!plan) return null;
  data.nutritionGoals = { kcal: plan.kcal, protein: plan.protein, carbs: plan.carbs, fat: plan.fat };
  return plan;
}
window.clEdit = () => {
  const b = document.getElementById("clCard");
  if (b) b.dataset.edit = "1";
  clRender();
};
window.clCancel = () => {
  const b = document.getElementById("clCard");
  if (b) b.dataset.edit = "0";
  clRender();
};
window.clSave = () => {
  const p = clRead();
  const err = clValid(p);
  if (err) return toast(err);
  clApply(p);
  const b = document.getElementById("clCard");
  if (b) b.dataset.edit = "0";
  save();
  clRender();
  if (typeof nutritionRenderDiary === "function") nutritionRenderDiary();
  toast("Meta calculada: " + data.nutritionGoals.kcal + " kcal por dia.", "ok");
};
// Linha na tela Hoje: consumido / meta (só aparece se houver meta calculada e algo registrado).
function clTodayRender() {
  const box = document.getElementById("clToday");
  if (!box) return;
  const g = data.nutritionGoals;
  const logs = (data.nutritionLog && data.nutritionLog[today()]) || [];
  if (!clPlan(data.nutritionProfile) || !g || !g.kcal || !logs.length) {
    box.innerHTML = "";
    return;
  }
  const eaten = Math.round(logs.reduce((a, x) => a + (Number(x.kcal) || 0), 0));
  const pct = Math.min(100, Math.round((eaten / g.kcal) * 100));
  box.innerHTML = `<div class="card cl-today"><div class="row"><b>🥗 Calorias de hoje</b><span class="meta">${eaten} / ${g.kcal} kcal</span></div><div class="water-track"><i style="width:${pct}%;background:linear-gradient(90deg,var(--c1),var(--c2))"></i></div></div>`;
}
