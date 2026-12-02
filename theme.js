// Hub de cores: o app usa sempre 2 cores (primária e secundária). Salvo neste aparelho.
(function () {
  const KEY = "cavernaTheme";
  const DEFAULT = { c0: "#09090d", c3: "#f1eef7", c1: "#a875f5", c2: "#7c3aed" };
  const BGS = [
    { name: "Preto", c0: "#09090d" },
    { name: "Grafite", c0: "#17191e" },
    { name: "Azul-noite", c0: "#0a1224" },
    { name: "Verde-escuro", c0: "#08140f" },
    { name: "Vinho", c0: "#1a0a10" },
  ];
  const PRESETS = [
    { name: "Roxo (padrão)", c1: "#a875f5", c2: "#7c3aed" },
    { name: "Ciano & Violeta", c1: "#55d6e8", c2: "#7c3aed" },
    { name: "Esmeralda & Ciano", c1: "#34d399", c2: "#22d3ee" },
    { name: "Âmbar & Vermelho", c1: "#f5b942", c2: "#e5484d" },
    { name: "Rosa & Roxo", c1: "#f472b6", c2: "#9333ea" },
    { name: "Azul & Verde", c1: "#60a5fa", c2: "#34d399" },
  ];
  const FONTS = [
    { name: "Branco", c3: "#f1eef7" },
    { name: "Marfim", c3: "#f3ecd9" },
    { name: "Menta", c3: "#dff5ea" },
    { name: "Azul-gelo", c3: "#dcebfa" },
    { name: "Rosé", c3: "#f8e3ec" },
  ];
  const HEX = /^#[0-9a-f]{6}$/i;

  function load() {
    try {
      const t = JSON.parse(localStorage.getItem(KEY) || "null");
      if (t && HEX.test(t.c1) && HEX.test(t.c2)) return { c0: HEX.test(t.c0) ? t.c0 : DEFAULT.c0, c3: HEX.test(t.c3) ? t.c3 : DEFAULT.c3, c1: t.c1, c2: t.c2 };
    } catch (e) {}
    return { ...DEFAULT };
  }
  function apply(t) {
    const r = document.documentElement.style;
    r.setProperty("--c0", t.c0);
    r.setProperty("--c3", t.c3);
    r.setProperty("--c1", t.c1);
    r.setProperty("--c2", t.c2);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t.c0);
  }
  function save(t) {
    try {
      localStorage.setItem(KEY, JSON.stringify(t));
    } catch (e) {}
  }

  let theme = load();
  apply(theme);

  function init() {
    const box = document.getElementById("themeHub");
    if (!box) return;
    const p1 = document.getElementById("themeC1");
    const p2 = document.getElementById("themeC2");
    const p0 = document.getElementById("themeC0");
    const bgList = document.getElementById("themeBgs");
    const p3 = document.getElementById("themeC3");
    const fontList = document.getElementById("themeFonts");
    const list = document.getElementById("themePresets");
    const status = document.getElementById("themeStatus");
    let pending = { ...theme };
    function sync() {
      p3.value = pending.c3;
      fontList.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.c3 === pending.c3));
      p0.value = pending.c0;
      bgList.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.c0 === pending.c0));
      p1.value = pending.c1;
      p2.value = pending.c2;
      list.querySelectorAll("button").forEach((b) =>
        b.classList.toggle("active", b.dataset.c1 === pending.c1 && b.dataset.c2 === pending.c2),
      );
      const dirty = pending.c0 !== theme.c0 || pending.c3 !== theme.c3 || pending.c1 !== theme.c1 || pending.c2 !== theme.c2;
      document.getElementById("themeApply").disabled = !dirty;
      box.style.setProperty("--prev1", pending.c1);
      box.style.setProperty("--prev2", pending.c2);
      status.textContent = dirty ? "Pré-visualização: clique em Aplicar para usar no app." : "";
    }
    function choose(t) {
      pending = t;
      sync();
    }
    PRESETS.forEach((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "theme-preset";
      b.dataset.c1 = p.c1;
      b.dataset.c2 = p.c2;
      b.innerHTML = '<span class="theme-dots"><i></i><i></i></span><span></span>';
      b.querySelectorAll("i")[0].style.background = p.c1;
      b.querySelectorAll("i")[1].style.background = p.c2;
      b.lastChild.textContent = p.name;
      b.addEventListener("click", () => choose({ c0: pending.c0, c1: p.c1, c2: p.c2 }));
      list.appendChild(b);
    });
    BGS.forEach((g) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "theme-preset";
      b.dataset.c0 = g.c0;
      b.innerHTML = '<span class="theme-dots"><i></i></span><span></span>';
      b.querySelector("i").style.background = g.c0;
      b.lastChild.textContent = g.name;
      b.addEventListener("click", () => choose({ ...pending, c0: g.c0 }));
      bgList.appendChild(b);
    });
    FONTS.forEach((f) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "theme-preset";
      b.dataset.c3 = f.c3;
      b.innerHTML = '<span class="theme-dots"><i></i></span><span></span>';
      b.querySelector("i").style.background = f.c3;
      b.lastChild.textContent = f.name;
      b.addEventListener("click", () => choose({ ...pending, c3: f.c3 }));
      fontList.appendChild(b);
    });
    p3.addEventListener("input", () => choose({ ...pending, c3: p3.value }));
    p0.addEventListener("input", () => choose({ ...pending, c0: p0.value }));
    p1.addEventListener("input", () => choose({ ...pending, c1: p1.value }));
    p2.addEventListener("input", () => choose({ ...pending, c2: p2.value }));
    document.getElementById("themeApply").addEventListener("click", () => {
      theme = { ...pending };
      apply(theme);
      save(theme);
      sync();
      status.textContent = "Cores aplicadas!";
    });
    document.getElementById("themeReset").addEventListener("click", () => {
      pending = { ...DEFAULT };
      theme = { ...DEFAULT };
      apply(theme);
      save(theme);
      sync();
      status.textContent = "Cores padrão restauradas.";
    });
    sync();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
