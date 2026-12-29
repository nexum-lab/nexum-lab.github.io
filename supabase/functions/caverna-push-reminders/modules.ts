// Módulos que a pessoa ocultou em «Personalizar o app» (payload.modules.off): os avisos deles não saem.
// Testado em tests/modspush.test.mjs. Os ids são os mesmos de modulos.js.
export function offModules(payload: any): Set<string> {
  const off = payload?.modules?.off;
  return new Set(Array.isArray(off) ? off.map(String) : []);
}
